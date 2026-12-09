"use client";
import { ArrowUp, Square } from "lucide-react";
import { useLayoutEffect, useRef, useState, useTransition } from "react";
import { useAppDispatch, useAppSelector, useAppStore } from "../redux/store";
import useApi from "@/hooks/useApi";
import toast from "react-hot-toast";
import { Data } from "@/types/data";
import {
  addTurn,
  addReplyDelta,
  addRecentChat,
  Chat,
  Message,
  setPendingTurn,
  setSelectChat,
  setTurnPhase,
} from "../redux/slices/Chat";
import { loginSwitch } from "../redux/slices/Popup";
import { usePathname, useRouter } from "next/navigation";
import MessageArea from "./MessageArea";

type SendAttempt = {
  requestId: string;
  chatId: string | null;
  prompt: string;
  origin: string;
  userId: string;
  createdChat?: Chat;
};

function routeChatId(pathname: string) {
  return pathname.slice(1).replace(/^c(?:=|%3D)/i, "").toLowerCase();
}

function ChatArea({ children }: { children: React.ReactNode }) {
  const [input, setInput] = useState("");
  const [failed, setFailed] = useState<SendAttempt | null>(null);
  const activeRequest = useRef<AbortController | null>(null);
  const { loginStatus, userInfo } = useAppSelector((store) => store.user);
  const pending = useAppSelector((store) => store.chat.pendingTurn);
  const selectedChat = useAppSelector((store) => store.chat.selectedChat);
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const router = useRouter();
  const pathname = usePathname();
  const { sendRequest } = useApi();
  const [retryingSession, retrySession] = useTransition();
  const [openingChat, openChat] = useTransition();
  const signedOut = loginStatus === "unauthenticated" || loginStatus === "expired";
  const retryable = failed?.userId === userInfo?._id && failed !== null &&
    (failed.origin === pathname || routeChatId(pathname) === failed.chatId);
  const sendDisable = !input.trim() || pending !== null || openingChat;
  const showingDraft = pathname === "/" && Boolean(pending?.origin === "/" || openingChat);
  const canStop = pending && (showingDraft || routeChatId(pathname) === pending.chatId);

  async function handleSendMessage(retry?: SendAttempt) {
    if (loginStatus !== "authenticated" || !userInfo) {
      if (signedOut) dispatch(loginSwitch(true));
      return;
    }
    if (openingChat || store.getState().chat.pendingTurn) return;

    const prompt = retry?.prompt ?? input.trim();
    if (!prompt || prompt.length > 32_000) {
      toast.error("Enter a message of up to 32,000 characters.");
      return;
    }

    const attempt: SendAttempt = retry ? { ...retry } : {
      requestId: crypto.randomUUID(),
      chatId: routeChatId(pathname) || null,
      prompt,
      origin: pathname,
      userId: userInfo._id,
    };
    const isCurrent = () =>
      store.getState().user.userInfo?._id === attempt.userId &&
      store.getState().chat.pendingTurn?.requestId === attempt.requestId;
    const belongsToCurrentView = () => {
      const path = window.location.pathname;
      return path === attempt.origin || routeChatId(path) === attempt.chatId;
    };
    const setPending = () => dispatch(setPendingTurn({
      chatId: attempt.chatId ?? "",
      requestId: attempt.requestId,
      prompt,
      phase: attempt.chatId ? "processing" : "creating",
      origin: attempt.origin,
    }));

    setPending();
    const controller = new AbortController();
    activeRequest.current = controller;
    setFailed(null);
    setInput((draft) => draft.trim() === prompt ? "" : draft);

    try {
      if (!attempt.chatId) {
        const result = await sendRequest("api/chat/new", "POST", {
          message: prompt,
          requestId: attempt.requestId,
        }, undefined, true, true, AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]));
        const newChat = (result.data as Data<Chat> | null)?.data;
        if (!result.success || !newChat) {
          throw new Error(result.error || "Could not create the chat.");
        }
        if (!isCurrent()) return;

        attempt.chatId = newChat._id;
        attempt.createdChat = newChat;
        dispatch(addRecentChat({
          _id: newChat._id,
          title: newChat.title,
          pinned: newChat.pinned,
          createdAt: newChat.createdAt,
        }));
        setPending();
      }
      const result = await sendRequest("api/agent/chat", "POST", {
        chatId: attempt.chatId,
        requestId: attempt.requestId,
        prompt,
      }, { Accept: "application/x-ndjson" }, true, true,
      AbortSignal.any([controller.signal, AbortSignal.timeout(95_000)]),
      (delta) => dispatch(addReplyDelta({ requestId: attempt.requestId, delta })),
      (phase) => dispatch(setTurnPhase({ requestId: attempt.requestId, phase })));
      const messages = (result.data as Data<Message[]> | null)?.data;
      if (!result.success || !messages?.length) {
        throw new Error(result.error || "Could not send the message.");
      }
      if (isCurrent()) {
        dispatch(addTurn({ chatId: attempt.chatId, messages }));
        if (attempt.origin === "/" && window.location.pathname === "/") {
          if (attempt.createdChat) dispatch(setSelectChat({ ...attempt.createdChat, messages }));
          openChat(() => router.push(`/${attempt.chatId}`));
        }
      }
    } catch (error) {
      const currentUser = store.getState().user.userInfo;
      if (currentUser && currentUser._id !== attempt.userId) return;
      setFailed({ ...attempt });
      if (belongsToCurrentView()) {
        setInput((draft) => draft || prompt);
        if (!controller.signal.aborted) toast.error(error instanceof Error ? error.message : "Could not send the message.");
      }
    } finally {
      if (isCurrent()) dispatch(setPendingTurn(null));
      if (activeRequest.current === controller) activeRequest.current = null;
    }
  }

  const sendDraft = () => void handleSendMessage(
    retryable && input.trim() === failed.prompt ? failed : undefined,
  );

  return (
    <section className="flex min-w-0 flex-1 flex-col overflow-hidden">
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
      {loginStatus === "unavailable" && (
        retryingSession ? (
          <div role="status" aria-label="Checking your session" className="flex min-h-14 items-center justify-between gap-3 p-3 motion-safe:animate-pulse">
            <div aria-hidden="true" className="h-3 w-64 max-w-3/4 rounded-md bg-white/10" />
            <div aria-hidden="true" className="h-7 w-14 rounded-lg bg-white/10" />
          </div>
        ) : (
          <div role="status" className="flex min-h-14 items-center justify-between gap-3 p-3 text-sm">
            <p>Unable to check your session. Please try again.</p>
            <button
              type="button"
              onClick={() => retrySession(() => router.refresh())}
              className="rounded-lg border border-border px-3 py-1"
            >
              Retry
            </button>
          </div>
        )
      )}
      <article className={`flex min-h-0 w-full flex-1 flex-col items-center gap-3 pb-4 sm:pb-6 ${pathname === "/" && !showingDraft ? "justify-center" : "justify-end"}`}>
        {showingDraft ? <MessageArea chat={openingChat ? selectedChat : null} draft /> : children}
        {retryable && (
          <button
            type="button"
            onClick={() => void handleSendMessage(failed)}
            disabled={pending !== null}
            className="rounded-lg border border-border px-3 py-1 text-sm disabled:opacity-50"
          >
            Retry message
          </button>
        )}
        {/* input area */}
        <div className="w-full max-w-3xl shrink-0 px-4 sm:px-6">
          <div className="flex w-full flex-col rounded-3xl border border-border bg-bgsec p-2 shadow-lg focus-within:border-borderhl">
            <div className="flex items-end gap-2">
              <TextArea input={input} setInput={setInput} handleSendMessage={sendDraft} />
              <div className="flex flex-nowrap self-end">
                {canStop ? <button type="button" aria-label="Stop generating" title="Stop generating"
                  onClick={() => activeRequest.current?.abort()}
                  className="grid size-9 place-items-center rounded-full border border-borderhl hover:bg-bgpri">
                  <Square size={14} fill="currentColor" aria-hidden="true" />
                </button> : <button
                  type="button"
                  aria-label="Send message"
                  disabled={sendDisable || loginStatus === "unavailable" || loginStatus === "loading"}
                  className="grid size-9 place-items-center rounded-full bg-pri text-white hover:brightness-110 disabled:opacity-40"
                  onClick={sendDraft}
                >
                  <ArrowUp size={20} strokeWidth={3} />
                </button>}
              </div>
            </div>
          </div>
        </div>
      </article>
    </section>
  );
}

export default ChatArea;

const TextArea = ({
  input,
  setInput,
  handleSendMessage,
}: {
  input: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  handleSendMessage: () => void;
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [input]);
  return (
    <textarea
      ref={textareaRef}
      value={input}
      name="message"
      aria-label="Message"
      className="max-h-48 min-h-9 w-full grow resize-none px-2 py-2 text-sm outline-none scrollbar-thin"
      rows={1}
      onChange={(event) => setInput(event.target.value)}
      placeholder={`Ask anything`}
      onKeyDown={(e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          handleSendMessage();
        }
      }}
    />
  );
};
