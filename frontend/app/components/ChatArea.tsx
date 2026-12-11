"use client";
import {
  ArrowUp,
  Brain,
  CircleAlert,
  FileText,
  Globe2,
  ImagePlus,
  Paperclip,
  Square,
  Upload,
  X,
  Zap,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { useAppDispatch, useAppSelector, useAppStore } from "../redux/store";
import useApi from "@/hooks/useApi";
import { composerDraftKey, updateDraft, useComposerDraft } from "@/hooks/useComposerDraft";
import toast, { Toaster } from "react-hot-toast";
import { Data } from "@/types/data";
import {
  addTurn,
  addReplyDelta,
  addRecentChat,
  Chat,
  Message,
  setPendingTurn,
  setSelectChat,
  setOpeningChat,
  setTurnPhase,
  startNewChat,
} from "../redux/slices/Chat";
import { loginSwitch } from "../redux/slices/Popup";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import MessageArea from "./MessageArea";
import { publishChatSync } from "../realtime/chatSync";

type AgentMode = "auto" | "chat" | "search" | "coding";
type ModelPreference = "fast" | "detailed";

type SendAttempt = {
  requestId: string;
  chatId: string | null;
  prompt: string;
  origin: string;
  userId: string;
  mode: AgentMode;
  modelPreference: ModelPreference;
  regenerateOf?: string;
  attachmentIds?: string[];
  files?: File[];
  attachmentNames?: string[];
  createdChat?: Chat;
};

type AttachmentDraft = { file: File };
type UploadedAttachment = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  pageCount?: number;
};
type AttachmentPicker = "all" | "documents" | "photos";
const maxAttachments = 3;
const maxAttachmentBytes = 5 * 1024 * 1024;
const acceptedExtensions =
  /\.(pdf|txt|md|markdown|csv|json|log|jpe?g|png|webp)$/i;
const attachmentAccepts: Record<AttachmentPicker, string> = {
  all: ".pdf,.txt,.md,.markdown,.csv,.json,.log,.jpg,.jpeg,.png,.webp,text/plain,text/markdown,text/csv,application/json,application/pdf,image/jpeg,image/png,image/webp",
  documents:
    ".pdf,.txt,.md,.markdown,.csv,.json,.log,text/plain,text/markdown,text/csv,application/json,application/pdf",
  photos: ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp",
};

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const cooldownKey = "chat-ai-retry-until";

function remainingSeconds(until: number) {
  return Math.max(0, Math.ceil((until - Date.now()) / 1000));
}

function savedCooldown() {
  try {
    const until = Number(localStorage.getItem(cooldownKey));
    return Number.isFinite(until) ? until : 0;
  } catch {
    return 0;
  }
}

function routeChatId(pathname: string) {
  return pathname
    .slice(1)
    .replace(/^c(?:=|%3D)/i, "")
    .toLowerCase();
}

function ChatArea({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<AgentMode>("auto");
  const [modelPreference, setModelPreference] =
    useState<ModelPreference>("fast");
  const [attachments, setAttachments] = useState<AttachmentDraft[]>([]);
  const [attachmentMenuOpen, setAttachmentMenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [attachmentPicker, setAttachmentPicker] =
    useState<AttachmentPicker>("all");
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [retryIn, setRetryIn] = useState(0);
  const cooldown = useRef(0);
  const [failure, setFailure] = useState<{
    attempt: SendAttempt;
    message: string;
    code?: string;
    retryable: boolean;
    stopped: boolean;
  } | null>(null);
  const failed = failure?.attempt ?? null;
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const attachmentMenuRef = useRef<HTMLDivElement>(null);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const activeRequest = useRef<AbortController | null>(null);
  const sendMessageRef = useRef<(attempt?: SendAttempt) => void>(
    () => undefined,
  );
  const { loginStatus, userInfo } = useAppSelector((store) => store.user);
  const pending = useAppSelector((store) => store.chat.pendingTurn);
  const selectedChat = useAppSelector((store) => store.chat.selectedChat);
  const openingChatId = useAppSelector((store) => store.chat.openingChatId);
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const router = useRouter();
  const pathname = usePathname();
  const messageTargets = useSearchParams().getAll("message");
  const viewingMessage = Boolean(routeChatId(pathname)) && messageTargets.length === 1 && /^[0-9a-f]{24}$/i.test(messageTargets[0]);
  const [input, setInput] = useComposerDraft(
    userInfo ? composerDraftKey(userInfo._id, routeChatId(pathname)) : null,
  );
  const { sendRequest } = useApi();
  const [retryingSession, retrySession] = useTransition();
  const [openingChat, openChat] = useTransition();
  const signedOut =
    loginStatus === "unauthenticated" || loginStatus === "expired";
  const showFailure =
    failed?.userId === userInfo?._id &&
    failed !== null &&
    (failed.origin === pathname || routeChatId(pathname) === failed.chatId);
  const inputTooLong = failure?.code === "ai_input_too_long";
  const sendDisable =
    (!input.trim() && !attachments.length) ||
    pending !== null ||
    openingChat ||
    retryIn > 0;
  const openingTranscript =
    selectedChat &&
    selectedChat._id === openingChatId &&
    (pathname === "/" || routeChatId(pathname) === openingChatId)
      ? selectedChat
      : null;
  const showingDraft = pathname === "/" && pending?.origin === "/";
  const showLocalTranscript = !viewingMessage && (showingDraft || openingTranscript !== null);
  const canStop =
    pending && (showingDraft || routeChatId(pathname) === pending.chatId);
  const countingDown = retryIn > 0;

  useEffect(() => {
    function syncCooldown() {
      cooldown.current = Math.max(cooldown.current, savedCooldown());
      setRetryIn(remainingSeconds(cooldown.current));
    }

    const initial = window.setTimeout(syncCooldown, 0);
    window.addEventListener("storage", syncCooldown);
    return () => {
      window.clearTimeout(initial);
      window.removeEventListener("storage", syncCooldown);
    };
  }, []);

  useEffect(() => {
    if (!countingDown) return;
    const tick = window.setInterval(
      () => setRetryIn(remainingSeconds(cooldown.current)),
      1000,
    );
    return () => window.clearInterval(tick);
  }, [countingDown]);

  useEffect(() => {
    if (!attachmentMenuOpen && !modelMenuOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!attachmentMenuRef.current?.contains(event.target as Node))
        setAttachmentMenuOpen(false);
      if (!modelMenuRef.current?.contains(event.target as Node))
        setModelMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setAttachmentMenuOpen(false);
        setModelMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [attachmentMenuOpen, modelMenuOpen]);

  useEffect(() => {
    function onEditMessage(event: Event) {
      const content = (event as CustomEvent<unknown>).detail;
      if (typeof content !== "string") return;
      setInput(content);
      setFailure(null);
      requestAnimationFrame(() => composerRef.current?.focus());
    }
    window.addEventListener("chat-edit", onEditMessage);
    return () => window.removeEventListener("chat-edit", onEditMessage);
  }, [setInput]);

  const delayRetry = useCallback((seconds: number) => {
    cooldown.current = Math.max(
      cooldown.current,
      savedCooldown(),
      Date.now() + seconds * 1000,
    );
    setRetryIn(remainingSeconds(cooldown.current));
    try {
      localStorage.setItem(cooldownKey, String(cooldown.current));
    } catch {
      // This tab still observes the cooldown when browser storage is unavailable.
    }
  }, []);

  const handleSendMessage = useCallback(
    async (retry?: SendAttempt) => {
      if (loginStatus !== "authenticated" || !userInfo) {
        if (signedOut) dispatch(loginSwitch(true));
        return;
      }
      if (openingChat || store.getState().chat.pendingTurn) return;
      cooldown.current = Math.max(cooldown.current, savedCooldown());
      if (remainingSeconds(cooldown.current) > 0) {
        setRetryIn(remainingSeconds(cooldown.current));
        return;
      }

      const selectedFiles = retry
        ? (retry.files ?? [])
        : attachments.map(({ file }) => file);
      const prompt =
        retry?.prompt ??
        (input.trim() ||
          (selectedFiles.length ? "Please analyze the attached file(s)." : ""));
      if (!prompt || prompt.length > 32_000) {
        toast.error("Enter a message of up to 32,000 characters.");
        return;
      }

      const attempt: SendAttempt = retry
        ? { ...retry }
        : {
            requestId: crypto.randomUUID(),
            chatId: routeChatId(pathname) || null,
            prompt,
            origin: pathname,
            userId: userInfo._id,
            mode,
            modelPreference,
            files: selectedFiles.length ? selectedFiles : undefined,
            attachmentNames: selectedFiles.map((file) => file.name),
          };
      const isCurrent = () =>
        store.getState().user.userInfo?._id === attempt.userId &&
        store.getState().chat.pendingTurn?.requestId === attempt.requestId;
      const belongsToCurrentView = () => {
        const path = window.location.pathname;
        return path === attempt.origin || routeChatId(path) === attempt.chatId;
      };
      const setPending = () =>
        dispatch(
          setPendingTurn({
            chatId: attempt.chatId ?? "",
            requestId: attempt.requestId,
            prompt,
            phase: attempt.chatId ? "processing" : "creating",
            origin: attempt.origin,
            regenerating: Boolean(attempt.regenerateOf),
            attachmentNames: attempt.attachmentNames,
          }),
        );

      setPending();
      const controller = new AbortController();
      activeRequest.current = controller;
      setFailure(null);

      let canRetry = true;
      let failureCode: string | undefined;
      try {
        if (!attempt.chatId) {
          const result = await sendRequest(
            "api/chat/new",
            "POST",
            {
              message: prompt,
              requestId: attempt.requestId,
            },
            undefined,
            true,
            true,
            AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]),
          );
          const newChat = (result.data as Data<Chat> | null)?.data;
          if (!result.success || !newChat) {
            canRetry = result.retryable !== false;
            failureCode = result.code;
            throw new Error(result.error || "Could not create the chat.");
          }
          if (!isCurrent()) return;

          attempt.chatId = newChat._id;
          attempt.createdChat = newChat;
          dispatch(
            addRecentChat({
              _id: newChat._id,
              title: newChat.title,
              pinned: newChat.pinned,
              createdAt: newChat.createdAt,
            }),
          );
          publishChatSync({
            type: "chat-created",
            userId: attempt.userId,
            chat: {
              _id: newChat._id,
              title: newChat.title,
              pinned: newChat.pinned,
              createdAt: newChat.createdAt,
            },
          });
          setPending();
        }
        const attachmentIds = [...(attempt.attachmentIds ?? [])];
        const filesToUpload = attempt.files ?? [];
        for (let index = 0; index < filesToUpload.length; index += 1) {
          const file = filesToUpload[index];
          if (attachmentIds.length >= maxAttachments) break;
          const form = new FormData();
          form.append("file", file, file.name);
          const upload = await sendRequest(
            `api/chat/${attempt.chatId}/attachments`,
            "POST",
            form,
            undefined,
            true,
            true,
            AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
          );
          const uploaded = (upload.data as Data<UploadedAttachment> | null)
            ?.data;
          if (!upload.success || !uploaded?.id)
            throw new Error(upload.error || `Could not upload ${file.name}.`);
          attachmentIds.push(uploaded.id);
          attempt.files = filesToUpload.slice(index + 1);
        }
        if (!attempt.files?.length) attempt.files = undefined;
        attempt.attachmentIds = attachmentIds;
        let queuedDelta = "";
        let replyFrame: number | null = null;
        function flushReplyDelta() {
          replyFrame = null;
          const delta = queuedDelta;
          queuedDelta = "";
          if (delta && !controller.signal.aborted) {
            dispatch(addReplyDelta({ requestId: attempt.requestId, delta }));
          }
        }
        const result = await sendRequest(
          "api/agent/chat",
          "POST",
          {
            chatId: attempt.chatId,
            requestId: attempt.requestId,
            prompt,
            mode: attempt.mode,
            model: attempt.modelPreference,
            ...(attempt.regenerateOf
              ? { regenerateOf: attempt.regenerateOf }
              : {}),
            ...(attachmentIds.length ? { attachmentIds } : {}),
          },
          { Accept: "application/x-ndjson" },
          true,
          true,
          AbortSignal.any([controller.signal, AbortSignal.timeout(95_000)]),
          (delta) => {
            queuedDelta += delta;
            replyFrame ??= requestAnimationFrame(flushReplyDelta);
          },
          (phase) =>
            dispatch(setTurnPhase({ requestId: attempt.requestId, phase })),
        ).finally(() => {
          if (replyFrame !== null) cancelAnimationFrame(replyFrame);
          flushReplyDelta();
        });
        const messages = (result.data as Data<Message[]> | null)?.data;
        if (!result.success || !messages?.length) {
          canRetry = result.retryable !== false;
          failureCode = result.code;
          if (result.code === "ai_rate_limit")
            delayRetry(result.retryAfterSeconds ?? 15);
          throw new Error(result.error || "Could not send the message.");
        }
        if (isCurrent()) {
          if (!attempt.regenerateOf) {
            updateDraft(composerDraftKey(attempt.userId, routeChatId(attempt.origin)),
              (draft) => (draft.trim() === prompt ? "" : draft),
            );
          }
          dispatch(addTurn({ chatId: attempt.chatId, messages }));
          setAttachments([]);
          setAttachmentError(null);
          publishChatSync({
            type: "turn",
            userId: attempt.userId,
            chatId: attempt.chatId,
            messages,
          });
          if (attempt.origin === "/" && window.location.pathname === "/") {
            if (attempt.createdChat) {
              dispatch(setSelectChat({ ...attempt.createdChat, messages }));
              dispatch(setOpeningChat(attempt.createdChat._id));
            }
            openChat(() =>
              router.push(`/${attempt.chatId}`, { scroll: false }),
            );
          }
        }
      } catch (error) {
        const currentUser = store.getState().user.userInfo;
        if (currentUser && currentUser._id !== attempt.userId) return;
        setFailure({
          attempt: { ...attempt },
          message:
            error instanceof Error
              ? error.message
              : "Could not send the message.",
          code: failureCode,
          retryable: canRetry,
          stopped: controller.signal.aborted,
        });
        if (belongsToCurrentView() && !attempt.regenerateOf) {
          updateDraft(composerDraftKey(attempt.userId, routeChatId(attempt.origin)),
            (draft) => draft || prompt,
          );
        }
      } finally {
        if (isCurrent()) dispatch(setPendingTurn(null));
        if (activeRequest.current === controller) activeRequest.current = null;
      }
    },
    [
      attachments,
      dispatch,
      delayRetry,
      input,
      loginStatus,
      mode,
      modelPreference,
      openingChat,
      openChat,
      pathname,
      router,
      sendRequest,
      signedOut,
      store,
      userInfo,
    ],
  );

  useEffect(() => {
    sendMessageRef.current = (attempt) => {
      void handleSendMessage(attempt);
    };
  }, [handleSendMessage]);

  useEffect(() => {
    function onRegenerateMessage(event: Event) {
      const detail = (event as CustomEvent<unknown>).detail;
      if (!detail || typeof detail !== "object") return;
      const value = detail as Record<string, unknown>;
      if (
        typeof value.chatId !== "string" ||
        typeof value.requestId !== "string" ||
        typeof value.prompt !== "string" ||
        !userInfo
      )
        return;
      if (
        routeChatId(window.location.pathname) !== value.chatId ||
        store.getState().chat.pendingTurn
      )
        return;
      sendMessageRef.current({
        requestId: crypto.randomUUID(),
        chatId: value.chatId,
        prompt: value.prompt,
        origin: window.location.pathname,
        userId: userInfo._id,
        mode,
        modelPreference,
        regenerateOf: value.requestId,
        attachmentIds: Array.isArray(value.attachmentIds)
          ? value.attachmentIds.filter(
              (id): id is string => typeof id === "string",
            )
          : undefined,
      });
    }
    window.addEventListener("chat-regenerate", onRegenerateMessage);
    return () =>
      window.removeEventListener("chat-regenerate", onRegenerateMessage);
  }, [mode, modelPreference, store, userInfo]);

  const sendDraft = () =>
    void handleSendMessage(
      showFailure && input.trim() === failed.prompt ? failed : undefined,
    );

  function chooseAttachments(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!files.length) return;
    let firstError: string | null = null;
    const valid = files.filter((file) => {
      if (file.size > maxAttachmentBytes) {
        firstError ??= `${file.name} is larger than 5 MB.`;
        return false;
      }
      if (
        !acceptedExtensions.test(file.name) &&
        file.type !== "application/pdf" &&
        !file.type.startsWith("text/") &&
        file.type !== "application/json" &&
        !["image/jpeg", "image/png", "image/webp"].includes(file.type)
      ) {
        firstError ??= `${file.name} is not a supported file.`;
        return false;
      }
      return true;
    });
    if (attachments.length + valid.length > maxAttachments)
      firstError ??= `You can attach up to ${maxAttachments} files per message.`;
    setAttachmentError(firstError);
    if (firstError) toast.error(firstError);
    setAttachments((current) =>
      [...current, ...valid.map((file) => ({ file }))].slice(0, maxAttachments),
    );
  }

  function openAttachmentPicker(kind: AttachmentPicker) {
    if (pending !== null || openingChat || attachments.length >= maxAttachments)
      return;
    setAttachmentMenuOpen(false);
    setAttachmentPicker(kind);
    const input = attachmentInputRef.current;
    if (input) {
      // Set the DOM value before opening the picker so the click remains part
      // of the user's gesture on mobile browsers.
      input.accept = attachmentAccepts[kind];
      input.click();
    }
  }

  function updateComposerInput(value: React.SetStateAction<string>) {
    setAttachmentError(null);
    setInput(value);
  }

  function continueInNewChat(attempt: SendAttempt) {
    updateDraft(composerDraftKey(attempt.userId, ""),
      (draft) => (draft.trim() ? draft : attempt.prompt),
    );
    setFailure(null);
    dispatch(startNewChat());
    router.push("/");
    composerRef.current?.focus();
  }

  return (
    <section className="flex min-w-0 flex-1 flex-col overflow-hidden">
      <Toaster
        position="top-center"
        toastOptions={{
          duration: 4000,
          style: {
            background: "#212121",
            color: "#fff",
            border: "1px solid #4d4d4d",
          },
        }}
      />
      {/* !login header */}
      {signedOut && (
        <article className="flex w-full overflow-hidden justify-between p-0.5">
          <div className="flex items-center px-3 py-2.5">
            <h3 className="font-bold">
              {process.env.NEXT_PUBLIC_PROJECT_NAME}
            </h3>
          </div>
          <div className="flex gap-2 items-center whitespace-nowrap">
            <button
              className="bg-white text-black rounded-full py-2 px-3 font-medium cursor-pointer text-sm"
              onClick={() => dispatch(loginSwitch(true))}
            >
              Log in
            </button>
            <button
              onClick={() => dispatch(loginSwitch(true))}
              className="bg-bgsec text-txpri rounded-full py-2 px-3 font-medium border border-borderhl cursor-pointer text-sm hidden sm:block"
            >
              Sign up for free
            </button>
          </div>
        </article>
      )}
      {loginStatus === "unavailable" &&
        (retryingSession ? (
          <div
            role="status"
            aria-label="Checking your session"
            className="flex min-h-14 items-center justify-between gap-3 p-3 animate-pulse"
          >
            <div
              aria-hidden="true"
              className="h-3 w-64 max-w-3/4 rounded-md bg-current opacity-10"
            />
            <div
              aria-hidden="true"
              className="h-7 w-14 rounded-lg bg-current opacity-10"
            />
          </div>
        ) : (
          <div
            role="status"
            className="flex min-h-14 items-center justify-between gap-3 p-3 text-sm"
          >
            <p>Unable to check your session. Please try again.</p>
            <button
              type="button"
              onClick={() => retrySession(() => router.refresh())}
              className="rounded-lg border border-border px-3 py-1"
            >
              Retry
            </button>
          </div>
        ))}
      <article
        className={`flex min-h-0 w-full flex-1 flex-col items-center pb-4 sm:pb-6 ${pathname === "/" && !showLocalTranscript ? "justify-center" : "justify-end"}`}
      >
        {showLocalTranscript && <MessageArea chat={openingTranscript} draft />}
        <div className={showLocalTranscript ? "hidden" : "contents"}>
          {children}
        </div>
        {!viewingMessage && showFailure && failure && (
          <div className="w-full max-w-3xl shrink-0 px-4 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-borderhl bg-bgsec/75 px-3 py-2.5">
              <div
                role={failure.stopped ? "status" : "alert"}
                className="flex min-w-0 gap-2 text-sm text-txsec"
              >
                <CircleAlert
                  size={16}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <div>
                  {inputTooLong && (
                    <p className="mb-1 font-medium text-txpri">
                      {pathname === "/"
                        ? "Your message is too long"
                        : "This chat is too long for the AI to process"}
                    </p>
                  )}
                  <p>
                    {inputTooLong
                      ? pathname === "/"
                        ? "Your draft is still here. Shorten it or split it into smaller messages."
                        : "Your draft is still here. Edit it or carry it into a new chat. This conversation stays in your history."
                      : failure.stopped
                        ? "Reply stopped. Your draft is still here."
                        : failure.message}
                  </p>
                </div>
              </div>
              {inputTooLong && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => composerRef.current?.focus()}
                    className="rounded-lg border border-borderhl px-3 py-1 text-sm hover:bg-bgtri"
                  >
                    Edit message
                  </button>
                  {pathname !== "/" && (
                    <button
                      type="button"
                      onClick={() => continueInNewChat(failed)}
                      className="rounded-lg bg-pri px-3 py-1 text-sm text-white"
                    >
                      Start new chat
                    </button>
                  )}
                </div>
              )}
              {failure.retryable && (
                <button
                  type="button"
                  onClick={() => void handleSendMessage(failed)}
                  disabled={pending !== null || retryIn > 0}
                  className="rounded-lg border border-borderhl px-3 py-1 text-sm hover:bg-bgtri disabled:opacity-50"
                >
                  {retryIn > 0 ? `Retry in ${retryIn}s` : "Retry message"}
                </button>
              )}
            </div>
          </div>
        )}
        {/* input area */}
        {!viewingMessage && <div className="w-full flex justify-center backdrop-blur-xs z-20">
          <div className="w-full max-w-200 shrink-0 px-4 sm:px-6">
            {retryIn > 0 && (!showFailure || !failure?.retryable) && (
              <p className="mb-2 px-2 text-xs text-txsec">
                AI request limit reached. You can send again in {retryIn}s.
              </p>
            )}
            <div className="flex w-full flex-col rounded-3xl border border-border bg-bgsec p-2 shadow-lg focus-within:border-borderhl">
              {attachmentError && (
                <p
                  role="alert"
                  className="mb-2 rounded-lg border border-red-400/40 bg-red-400/10 px-3 py-2 text-xs text-red-200"
                >
                  {attachmentError}
                </p>
              )}
              {attachments.length > 0 && (
                <div
                  className="flex flex-wrap gap-2 px-1 pb-2"
                  aria-label="Selected attachments"
                >
                  {attachments.map(({ file }, index) => (
                    <span
                      key={`${file.name}-${file.lastModified}-${index}`}
                      className="inline-flex max-w-full items-center gap-2 rounded-xl border border-border bg-bgpri/70 px-2 py-1.5 text-xs text-txsec"
                    >
                      <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-bgsec text-txpri">
                        {file.type.startsWith("image/") ? (
                          <ImagePlus size={13} aria-hidden="true" />
                        ) : (
                          <FileText size={13} aria-hidden="true" />
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className="block max-w-48 truncate text-txpri">
                          {file.name}
                        </span>
                        <span className="text-[10px]">
                          {formatFileSize(file.size)}
                        </span>
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove ${file.name}`}
                        onClick={() => {
                          setAttachmentError(null);
                          setAttachments((current) =>
                            current.filter(
                              (_, itemIndex) => itemIndex !== index,
                            ),
                          );
                        }}
                        className="rounded p-0.5 hover:bg-bgpri hover:text-txpri"
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="flex items-end gap-2">
                <TextArea
                  input={input}
                  setInput={updateComposerInput}
                  handleSendMessage={sendDraft}
                  textareaRef={composerRef}
                  placeholder={
                    mode === "search" ? "Search the web" : "Ask anything"
                  }
                />
                <div className="flex flex-nowrap self-end">
                  {canStop ? (
                    <button
                      type="button"
                      aria-label="Stop generating"
                      title="Stop generating"
                      onClick={() => activeRequest.current?.abort()}
                      className="grid size-9 place-items-center rounded-full border border-borderhl hover:bg-bgpri"
                    >
                      <Square
                        size={14}
                        fill="currentColor"
                        aria-hidden="true"
                        className="animate-pulse"
                      />
                    </button>
                  ) : (
                    <button
                      type="button"
                      aria-label="Send message"
                      disabled={
                        sendDisable ||
                        loginStatus === "unavailable" ||
                        loginStatus === "loading"
                      }
                      className="grid size-9 place-items-center rounded-full bg-pri text-white hover:brightness-110 disabled:opacity-40"
                      onClick={sendDraft}
                    >
                      <ArrowUp size={20} strokeWidth={3} />
                    </button>
                  )}
                </div>
              </div>
              <div className="mt-1 flex items-center px-1">
                <input
                  ref={attachmentInputRef}
                  type="file"
                  hidden
                  multiple
                  accept={attachmentAccepts[attachmentPicker]}
                  onChange={chooseAttachments}
                />
                <div ref={attachmentMenuRef} className="relative mr-1">
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={attachmentMenuOpen}
                    aria-label="Add attachment"
                    title="Add attachment"
                    disabled={
                      pending !== null ||
                      openingChat ||
                      attachments.length >= maxAttachments
                    }
                    onClick={() => setAttachmentMenuOpen((open) => !open)}
                    className={`relative grid size-8 place-items-center rounded-full text-txsec hover:bg-bgpri hover:text-txpri disabled:opacity-40 ${attachmentMenuOpen || attachments.length ? "bg-bgpri text-txpri" : ""}`}
                  >
                    <Paperclip size={16} aria-hidden="true" />
                    {attachments.length > 0 && (
                      <span className="absolute -right-0.5 -top-0.5 grid size-4 place-items-center rounded-full bg-pri text-[9px] text-white">
                        {attachments.length}
                      </span>
                    )}
                  </button>
                  {attachmentMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Attachment types"
                      className="absolute bottom-full left-0 z-30 mb-2 w-64 max-w-[calc(100vw-2rem)] rounded-2xl border border-borderhl bg-bgsec p-1.5 shadow-2xl"
                    >
                      <p className="px-3 pb-1.5 pt-2 text-[11px] font-medium uppercase tracking-wide text-txsec">
                        Add to chat
                      </p>
                      <AttachmentOption
                        icon={<ImagePlus size={17} />}
                        label="Photos"
                        description="JPG, PNG or WebP"
                        onClick={() => openAttachmentPicker("photos")}
                      />
                      <AttachmentOption
                        icon={<FileText size={17} />}
                        label="Documents"
                        description="PDF, TXT, Markdown or CSV"
                        onClick={() => openAttachmentPicker("documents")}
                      />
                      <AttachmentOption
                        icon={<Upload size={17} />}
                        label="Files"
                        description="Choose any supported file"
                        onClick={() => openAttachmentPicker("all")}
                      />
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  aria-pressed={mode === "search"}
                  aria-label={
                    mode === "search"
                      ? "Disable web search"
                      : "Enable web search"
                  }
                  onClick={() =>
                    setMode((current) =>
                      current === "search" ? "auto" : "search",
                    )
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                    mode === "search"
                      ? "border-borderhl bg-bgpri text-txpri"
                      : "border-transparent text-txsec hover:border-border hover:bg-bgpri hover:text-txpri"
                  }`}
                >
                  <Globe2 size={14} aria-hidden="true" />
                  {mode === "search" ? "Web search on" : "Search web"}
                </button>
                <div ref={modelMenuRef} className="relative ml-auto">
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={modelMenuOpen}
                    aria-label={`Model: ${modelPreference === "detailed" ? "Detailed" : "Fast"}`}
                    onClick={() => {
                      setAttachmentMenuOpen(false);
                      setModelMenuOpen((open) => !open);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
                      modelMenuOpen
                        ? "border-borderhl bg-bgpri text-txpri"
                        : "border-transparent text-txsec hover:border-border hover:bg-bgpri hover:text-txpri"
                    }`}
                  >
                    {modelPreference === "detailed" ? (
                      <Brain size={14} aria-hidden="true" />
                    ) : (
                      <Zap size={14} aria-hidden="true" />
                    )}
                    <span className="hidden min-[430px]:inline">
                      {modelPreference === "detailed" ? "Detailed" : "Fast"}
                    </span>
                  </button>
                  {modelMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Model preference"
                      className="absolute bottom-full right-0 z-30 mb-2 w-64 max-w-[calc(100vw-2rem)] rounded-2xl border border-borderhl bg-bgsec p-1.5 shadow-2xl"
                    >
                      <p className="px-3 pb-1.5 pt-2 text-[11px] font-medium uppercase tracking-wide text-txsec">
                        Choose response style
                      </p>
                      <ModelOption
                        selected={modelPreference === "fast"}
                        icon={<Zap size={17} />}
                        label="Fast"
                        description="Quick answers"
                        onClick={() => {
                          setModelPreference("fast");
                          setModelMenuOpen(false);
                        }}
                      />
                      <ModelOption
                        selected={modelPreference === "detailed"}
                        icon={<Brain size={17} />}
                        label="Detailed"
                        description="Deeper reasoning"
                        onClick={() => {
                          setModelPreference("detailed");
                          setModelMenuOpen(false);
                        }}
                      />
                      <p className="px-3 pb-1 pt-2 text-[10px] leading-4 text-txsec">
                        Attached images use vision; image prompts use the image
                        generator.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>}
      </article>
    </section>
  );
}

export default ChatArea;

function AttachmentOption({
  icon,
  label,
  description,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-bgpri focus-visible:outline-2 focus-visible:outline-borderhl"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-bgpri text-txpri">
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-sm text-txpri">{label}</span>
        <span className="block truncate text-[11px] text-txsec">
          {description}
        </span>
      </span>
    </button>
  );
}

function ModelOption({
  selected,
  icon,
  label,
  description,
  onClick,
}: {
  selected: boolean;
  icon: React.ReactNode;
  label: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={selected}
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-bgpri focus-visible:outline-2 focus-visible:outline-borderhl ${selected ? "bg-bgpri" : ""}`}
    >
      <span
        className={`grid size-8 shrink-0 place-items-center rounded-lg ${selected ? "bg-pri text-white" : "bg-bgpri text-txpri"}`}
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-sm text-txpri">
          {label}
          {selected && (
            <span className="ml-1 text-[10px] text-txsec">Selected</span>
          )}
        </span>
        <span className="block truncate text-[11px] text-txsec">
          {description}
        </span>
      </span>
    </button>
  );
}

const TextArea = ({
  input,
  setInput,
  handleSendMessage,
  textareaRef,
  placeholder,
}: {
  input: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  handleSendMessage: () => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  placeholder: string;
}) => {
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [input, textareaRef]);
  return (
    <textarea
      ref={textareaRef}
      value={input}
      name="message"
      aria-label="Message"
      className="app-scrollbar max-h-48 min-h-9 w-full grow resize-none px-2 py-2 text-sm outline-none"
      rows={1}
      onChange={(event) => setInput(event.target.value)}
      placeholder={placeholder}
      onKeyDown={(e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          handleSendMessage();
        }
      }}
    />
  );
};
