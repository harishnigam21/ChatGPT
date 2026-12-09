"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, Paperclip } from "lucide-react";
import type { Data } from "@/types/data";
import useApi from "@/hooks/useApi";
import { useAppDispatch, useAppSelector } from "../redux/store";
import { prependMessages, type Chat } from "../redux/slices/Chat";
import Message from "./Message";
import ReplySkeleton from "./ReplySkeleton";
import StreamingReply from "./StreamingReply";

const phaseLabel = {
  creating: "Starting conversation",
  processing: "Preparing your request",
  thinking: "Generating response",
  "generating-image": "Creating your image",
  saving: "Finishing response",
};

export default function MessageArea({ chat, draft = false }: { chat: Chat | null; draft?: boolean }) {
  const pending = useAppSelector(({ chat: state }) =>
    draft || state.pendingTurn?.chatId === chat?._id ? state.pendingTurn : null);
  const dispatch = useAppDispatch();
  const { loading, sendRequest } = useApi<Data<Chat>>();
  const [failed, setFailed] = useState(false);
  const [showLatest, setShowLatest] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const scrollAnchor = useRef<{ element: HTMLElement; top: number } | null>(null);
  const follow = useRef(true);
  const lastScrollTop = useRef(0);
  const pendingRequestId = pending?.requestId;

  function alignTranscript(box: HTMLDivElement) {
    if (scrollAnchor.current) {
      const { element, top } = scrollAnchor.current;
      scrollAnchor.current = null;
      if (element.isConnected) box.scrollTop += element.getBoundingClientRect().top - top;
    } else if (follow.current) {
      box.scrollTop = box.scrollHeight;
    }
    lastScrollTop.current = box.scrollTop;
  }

  useLayoutEffect(() => {
    const box = viewport.current;
    if (!pendingRequestId || !box) return;

    // A new send takes the reader to the reply once. Incoming deltas preserve their scroll choice.
    scrollAnchor.current = null;
    follow.current = true;
    alignTranscript(box);

    const frame = requestAnimationFrame(() => {
      if (follow.current) setShowLatest(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [pendingRequestId]);

  useLayoutEffect(() => {
    const box = viewport.current;
    if (box) alignTranscript(box);
  }, [chat?.messages, pending]);

  useLayoutEffect(() => {
    const box = viewport.current;
    const content = transcript.current;
    if (!box || !content) return;
    const observer = new ResizeObserver(() => {
      if (follow.current) alignTranscript(box);
    });
    observer.observe(box);
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  function onScroll(box: HTMLDivElement) {
    const top = box.scrollTop;
    const atBottom = box.scrollHeight - top - box.clientHeight <= 2;
    if (atBottom) follow.current = true;
    else if (top < lastScrollTop.current) follow.current = false;
    lastScrollTop.current = top;
    setShowLatest(!follow.current);
  }

  function jumpToLatest() {
    const box = viewport.current;
    if (!box) return;
    follow.current = true;
    alignTranscript(box);
    setShowLatest(false);
    box.focus({ preventScroll: true });
  }

  async function loadOlder() {
    if (!chat?.nextCursor || loading) return;
    setFailed(false);
    const response = await sendRequest(`api/chat/${chat._id}?before=${encodeURIComponent(chat.nextCursor)}`, "GET");
    if (!response.success || !response.data?.data) { setFailed(true); return; }
    const box = viewport.current;
    if (box) {
      const bounds = box.getBoundingClientRect();
      for (const element of box.querySelectorAll<HTMLElement>("[data-chat-message]")) {
        const position = element.getBoundingClientRect();
        if (position.bottom > bounds.top && position.top < bounds.bottom) {
          scrollAnchor.current = { element, top: position.top };
          break;
        }
      }
    }
    dispatch(prependMessages(response.data.data));
  }

  return (
    <div className="relative flex min-h-0 w-full flex-1 flex-col">
      <div ref={viewport} tabIndex={0} role="region" aria-label="Conversation"
        onScroll={(event) => onScroll(event.currentTarget)}
        onWheel={(event) => {
          if (event.deltaY < 0 && event.currentTarget.scrollTop > 0) {
            follow.current = false;
            setShowLatest(true);
          }
        }}
        className="app-scrollbar app-scrollbar--stable min-h-0 w-full flex-1 overflow-y-auto overscroll-y-contain focus-visible:outline-1 focus-visible:outline-inset focus-visible:outline-borderhl [overflow-anchor:none]">
        <div ref={transcript} className="mx-auto flex min-h-full w-full max-w-4xl flex-col justify-end gap-5 px-4 py-5 sm:px-6">
          {chat?.nextCursor && <button type="button" onClick={() => void loadOlder()} disabled={loading}
            aria-busy={loading} className="h-8 self-center rounded border border-border px-3 text-sm">
            {loading ? <span className="block h-4 w-28 rounded bg-current opacity-15 animate-pulse" aria-label="Loading older messages" /> : failed ? "Retry older messages" : "Load older messages"}
          </button>}
          {chat?.messages.map((msg) => {
            const turnId = msg.turnId ?? msg.requestId;
            const sourcePrompt = msg.role === "ai" && turnId
              ? chat.messages.find((candidate) => candidate.role === "user" && (candidate.turnId ?? candidate.requestId) === turnId)
              : undefined;
            return <Message msg={msg} regeneratePrompt={sourcePrompt?.content}
              regenerateAttachmentIds={sourcePrompt?.attachments?.map(({ attachmentId }) => attachmentId)} key={msg._id} />;
          })}
          {pending && <>
            {!pending.regenerating && <div className="w-fit max-w-[90%] self-end rounded-3xl bg-pri px-5 py-3 text-sm leading-6">
              {pending.attachmentNames?.length ? <div className="mb-2 flex max-w-full flex-wrap justify-end gap-1.5">
                {pending.attachmentNames.map((name, index) => <span key={`${name}-${index}`} className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-white/15 bg-black/15 px-2.5 py-1.5 text-xs text-white/80">
                  <span className="grid size-5 shrink-0 place-items-center rounded-md bg-white/10" aria-hidden="true"><Paperclip size={11} /></span><span className="max-w-56 truncate">{name}</span>
                </span>)}
              </div> : null}
              <p className="whitespace-pre-wrap wrap-break-word">{pending.prompt}</p>
            </div>}
            {pending.reply
              ? <StreamingReply reply={pending.reply} phase={pending.phase} />
              : <ReplySkeleton label={phaseLabel[pending.phase]} />}
          </>}
        </div>
      </div>
      {showLatest && (
        <button type="button" onClick={jumpToLatest}
          className="absolute bottom-3 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-borderhl bg-bgsec px-3 py-2 text-xs text-txpri shadow-lg hover:bg-bgtri">
          <ArrowDown size={14} aria-hidden="true" />Jump to latest
        </button>
      )}
    </div>
  );
}
