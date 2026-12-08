"use client";
import { ArrowUp, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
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
} from "../redux/slices/Chat";
import { loginSwitch } from "../redux/slices/Popup";
import { usePathname, useRouter } from "next/navigation";
import Loader from "./Loader";

type SendAttempt = {
  requestId: string;
  chatId: string | null;
  prompt: string;
  origin: string;
  userId: string;
};

function routeChatId(pathname: string) {
  return pathname.slice(1).replace(/^c(?:=|%3D)/i, "").toLowerCase();
}

function ChatArea({ children }: { children: React.ReactNode }) {
  const [input, setInput] = useState("");
  const [failed, setFailed] = useState<SendAttempt | null>(null);
  const activeRequest = useRef<AbortController | null>(null);
  const [switchTextArea, setSwitchTextArea] = useState(false);
  const { loginStatus, userInfo } = useAppSelector((store) => store.user);
  const pending = useAppSelector((store) => store.chat.pendingTurn);
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const router = useRouter();
  const pathname = usePathname();
  const { sendRequest } = useApi();
  const [retryingSession, retrySession] = useTransition();
  const signedOut = loginStatus === "unauthenticated" || loginStatus === "expired";
  const retryable = failed?.userId === userInfo?._id && failed !== null &&
    (failed.origin === pathname || routeChatId(pathname) === failed.chatId);
  const sendDisable = !input.trim() || pending !== null;

  async function handleSendMessage(retry?: SendAttempt) {
    if (loginStatus !== "authenticated" || !userInfo) {
      if (signedOut) dispatch(loginSwitch(true));
      return;
    }
    if (store.getState().chat.pendingTurn) return;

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
    }));

    setPending();
    const controller = new AbortController();
    activeRequest.current = controller;
    setFailed(null);
    setInput((draft) => draft.trim() === prompt ? "" : draft);
    setSwitchTextArea(false);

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
        dispatch(addRecentChat({
          _id: newChat._id,
          title: newChat.title,
          pinned: newChat.pinned,
          createdAt: newChat.createdAt,
        }));
        setPending();
      }
      if (attempt.origin === "/" && window.location.pathname === "/") {
        router.push(`/${attempt.chatId}`);
      }

      const result = await sendRequest("api/agent/chat", "POST", {
        chatId: attempt.chatId,
        requestId: attempt.requestId,
        prompt,
      }, { Accept: "application/x-ndjson" }, true, true,
      AbortSignal.any([controller.signal, AbortSignal.timeout(95_000)]),
      (delta) => dispatch(addReplyDelta({ requestId: attempt.requestId, delta })));
      const messages = (result.data as Data<Message[]> | null)?.data;
      if (!result.success || !messages?.length) {
        throw new Error(result.error || "Could not send the message.");
      }
      if (isCurrent()) dispatch(addTurn({ chatId: attempt.chatId, messages }));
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
    <section className="flex min-w-0 flex-1 flex-col overflow-x-hidden pr-1">
      {/* !login header */}
      {signedOut && (
        <article className="flex w-full overflow-hidden justify-between p-0.5">
          <div className="flex py-2.5 px-1.5 gap-1 rounded-md hover:bg-bgsec active:bg-bgsec items-center cursor-pointer">
            <h3 className="font-bold">
              {process.env.NEXT_PUBLIC_PROJECT_NAME}
            </h3>
            <ChevronDown size={14} />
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
      <article className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-4 pb-5">
        {children}

        {pending && pathname === "/" && (
          <div role="status" aria-label="Preparing your message"><Loader size={4} /></div>
        )}
        {pending && (!pending.chatId ? pathname === "/" : routeChatId(pathname) === pending.chatId) && (
          <button type="button" onClick={() => activeRequest.current?.abort()}
            className="rounded-lg border border-border px-3 py-1 text-sm">Stop</button>
        )}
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
        <div className="px-4 w-full flex flex-col justify-center items-center">
          <div className="flex flex-col flex-nowrap bg-bgsec border border-borderhl/60 items-center min-w-50 max-w-160 w-full rounded-3xl p-1.5">
            {switchTextArea && (
              <div className="p-1 h-fit overflow-hidden w-full">
                <TextArea
                  input={input}
                  setInput={setInput}
                  setSwitchTextArea={setSwitchTextArea}
                  handleSendMessage={sendDraft}
                />
              </div>
            )}
            <div className="flex flex-nowrap justify-between items-center w-full">
              {!switchTextArea && (
                <TextArea
                  input={input}
                  setInput={setInput}
                  setSwitchTextArea={setSwitchTextArea}
                  handleSendMessage={sendDraft}
                />
              )}
              <div className="flex flex-nowrap self-end">
                <button
                  disabled={sendDisable || loginStatus === "unavailable" || loginStatus === "loading"}
                  className={`p-2 cursor-pointer ${sendDisable ? "bg-borderhl text-black" : "bg-pri text-white"} rounded-full`}
                  onClick={sendDraft}
                >
                  <ArrowUp size={20} strokeWidth={3} />
                </button>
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
  setSwitchTextArea,
  handleSendMessage,
}: {
  input: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  setSwitchTextArea: React.Dispatch<React.SetStateAction<boolean>>;
  handleSendMessage: () => void;
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (input && textareaRef.current) {
      textareaRef.current.focus();
      const length = textareaRef.current.value.length;
      textareaRef.current.setSelectionRange(length, length);
    }
  // Restore the caret only when switching between composer layouts.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
    }
  }, [input]);
  return (
    <textarea
      ref={textareaRef}
      value={input}
      name="search"
      id="search"
      className="outline-none focus:outline-none w-full grow scrollbar-thin scrollbar-thumb-borderhl resize-none max-h-60"
      rows={1}
      onChange={(e) => {
        const textarea = e.target;
        setInput(textarea.value);
        textarea.style.height = "auto";
        const isMoreThanOneRow = textarea.scrollHeight > textarea.clientHeight;
        setSwitchTextArea(isMoreThanOneRow);
      }}
      placeholder={`Ask anything`}
      onKeyDown={(e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          handleSendMessage();
        }
      }}
    />
  );
};
