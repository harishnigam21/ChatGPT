"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ArrowDown,
  ChevronDown,
  ChevronUp,
  Paperclip,
  Search,
  X,
} from "lucide-react";
import type { Data } from "@/types/data";
import useApi from "@/hooks/useApi";
import { useAppDispatch, useAppSelector } from "../redux/store";
import {
  prependMessages,
  type Chat,
  type Message as ChatMessage,
} from "../redux/slices/Chat";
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

export default function MessageArea({
  chat,
  draft = false,
}: {
  chat: Chat | null;
  draft?: boolean;
}) {
  const pending = useAppSelector(({ chat: state }) =>
    draft || state.pendingTurn?.chatId === chat?._id ? state.pendingTurn : null,
  );
  const showMessageNavigator = useAppSelector(
    (state) => state.user.userInfo?.preferences?.showMessageNavigator !== false,
  );
  const dispatch = useAppDispatch();
  const { loading, sendRequest } = useApi<Data<Chat>>();
  const [failed, setFailed] = useState(false);
  const [showLatest, setShowLatest] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchIndex, setSearchIndex] = useState(0);
  const [searchTargetId, setSearchTargetId] = useState<string | null>(null);
  const [activeSenderId, setActiveSenderId] = useState<string | null>(null);
  const [navigatorPreviewId, setNavigatorPreviewId] = useState<string | null>(
    null,
  );
  const searchInput = useRef<HTMLInputElement>(null);
  const searchHighlightTimer = useRef<number | null>(null);
  const navigatorPreviewTimer = useRef<number | null>(null);
  const navigatorPointerId = useRef<number | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const scrollAnchor = useRef<{ element: HTMLElement; top: number } | null>(
    null,
  );
  const follow = useRef(true);
  const lastScrollTop = useRef(0);
  const activeMarkerFrame = useRef<number | null>(null);
  const pendingRequestId = pending?.requestId;
  const senderMessages = useMemo(
    () => chat?.messages.filter((message) => message.role === "user") ?? [],
    [chat?.messages],
  );
  const searchMatches = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase();
    if (!query) return [] as ChatMessage[];
    return (
      chat?.messages.filter((message) =>
        message.content.toLocaleLowerCase().includes(query),
      ) ?? []
    );
  }, [chat?.messages, searchQuery]);
  const currentSearchIndex = searchMatches.length
    ? Math.min(searchIndex, searchMatches.length - 1)
    : 0;

  function closeSearch() {
    setSearchOpen(false);
    setSearchQuery("");
    setSearchIndex(0);
  }

  function navigatorIdAtPoint(clientX: number, clientY: number) {
    const target = document.elementFromPoint(clientX, clientY);
    if (!(target instanceof HTMLElement)) return null;
    return (
      target.closest<HTMLElement>("[data-navigator-message]")?.dataset
        .navigatorMessage ?? null
    );
  }

  function previewNavigatorMessage(messageId: string | null) {
    if (
      !messageId ||
      !senderMessages.some((message) => message._id === messageId)
    )
      return;
    setNavigatorPreviewId(messageId);
    setActiveSenderId(messageId);
  }

  function startNavigatorSwipe(event: ReactPointerEvent<HTMLElement>) {
    if (event.pointerType !== "touch") return;
    event.preventDefault();
    navigatorPointerId.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    if (navigatorPreviewTimer.current !== null)
      window.clearTimeout(navigatorPreviewTimer.current);
    previewNavigatorMessage(navigatorIdAtPoint(event.clientX, event.clientY));
  }

  function moveNavigatorSwipe(event: ReactPointerEvent<HTMLElement>) {
    if (navigatorPointerId.current !== event.pointerId) return;
    event.preventDefault();
    previewNavigatorMessage(navigatorIdAtPoint(event.clientX, event.clientY));
  }

  function finishNavigatorSwipe(event: ReactPointerEvent<HTMLElement>) {
    if (navigatorPointerId.current !== event.pointerId) return;
    event.preventDefault();
    navigatorPointerId.current = null;
    const targetId = navigatorPreviewId;
    if (targetId) scrollToMessage(targetId);
    if (navigatorPreviewTimer.current !== null)
      window.clearTimeout(navigatorPreviewTimer.current);
    navigatorPreviewTimer.current = window.setTimeout(() => {
      setNavigatorPreviewId(null);
      navigatorPreviewTimer.current = null;
    }, 1400);
  }

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setSearchQuery("");
      setSearchIndex(0);
      setSearchOpen(false);
      setSearchTargetId(null);
      setActiveSenderId(null);
    });
    return () => {
      active = false;
      if (searchHighlightTimer.current !== null) {
        window.clearTimeout(searchHighlightTimer.current);
        searchHighlightTimer.current = null;
      }
      if (navigatorPreviewTimer.current !== null) {
        window.clearTimeout(navigatorPreviewTimer.current);
        navigatorPreviewTimer.current = null;
      }
    };
  }, [chat?._id]);

  useEffect(() => {
    function onShortcut(event: KeyboardEvent) {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "k" &&
        chat?.messages.length
      ) {
        event.preventDefault();
        setSearchOpen(true);
      }
      if (event.key === "Escape" && searchOpen) closeSearch();
    }
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, [chat?.messages.length, searchOpen]);

  useEffect(() => {
    if (searchOpen) requestAnimationFrame(() => searchInput.current?.focus());
  }, [searchOpen]);

  const updateActiveSender = useCallback(
    (box: HTMLDivElement) => {
      if (activeMarkerFrame.current !== null || !senderMessages.length) return;
      activeMarkerFrame.current = requestAnimationFrame(() => {
        activeMarkerFrame.current = null;
        const center = box.getBoundingClientRect().top + box.clientHeight / 2;
        let closest: { id: string; distance: number } | null = null;
        for (const message of senderMessages) {
          const element = document.getElementById(
            `chat-message-${message._id}`,
          );
          if (!element) continue;
          const rect = element.getBoundingClientRect();
          const distance = Math.abs(rect.top + rect.height / 2 - center);
          if (!closest || distance < closest.distance)
            closest = { id: message._id, distance };
        }
        if (closest) setActiveSenderId(closest.id);
      });
    },
    [senderMessages],
  );

  function alignTranscript(box: HTMLDivElement) {
    if (scrollAnchor.current) {
      const { element, top } = scrollAnchor.current;
      scrollAnchor.current = null;
      if (element.isConnected)
        box.scrollTop += element.getBoundingClientRect().top - top;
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
    if (box) {
      alignTranscript(box);
      updateActiveSender(box);
    }
  }, [chat?.messages, pending, updateActiveSender]);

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
    updateActiveSender(box);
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

  function scrollToMessage(messageId: string, fromSearch = false) {
    const box = viewport.current;
    const element = document.getElementById(`chat-message-${messageId}`);
    if (!box || !element) return;
    const boxRect = box.getBoundingClientRect();
    const messageRect = element.getBoundingClientRect();
    const offset =
      messageRect.top -
      boxRect.top -
      (box.clientHeight - messageRect.height) / 2;
    box.scrollTo({
      top: Math.max(0, box.scrollTop + offset),
      behavior: "smooth",
    });
    setActiveSenderId(messageId);
    if (fromSearch) {
      if (searchHighlightTimer.current !== null)
        window.clearTimeout(searchHighlightTimer.current);
      setSearchTargetId(messageId);
      searchHighlightTimer.current = window.setTimeout(() => {
        setSearchTargetId(null);
        searchHighlightTimer.current = null;
      }, 2600);
    }
  }

  function jumpToSearchMatch(index: number) {
    if (!searchMatches.length) return;
    const next = (index + searchMatches.length) % searchMatches.length;
    setSearchIndex(next);
    scrollToMessage(searchMatches[next]._id, true);
  }

  async function loadOlder() {
    if (!chat?.nextCursor || loading) return;
    setFailed(false);
    const response = await sendRequest(
      `api/chat/${chat._id}?before=${encodeURIComponent(chat.nextCursor)}`,
      "GET",
    );
    if (!response.success || !response.data?.data) {
      setFailed(true);
      return;
    }
    const box = viewport.current;
    if (box) {
      const bounds = box.getBoundingClientRect();
      for (const element of box.querySelectorAll<HTMLElement>(
        "[data-chat-message]",
      )) {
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
      {!searchOpen && chat?.messages.length ? (
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          aria-label="Search conversation"
          className="absolute right-3 top-3 z-20 grid size-9 place-items-center rounded-full border border-border bg-bgsec/90 text-txsec shadow-lg backdrop-blur hover:text-txpri"
        >
          <Search size={16} aria-hidden="true" />
        </button>
      ) : null}
      {searchOpen && (
        <div
          role="search"
          className="absolute right-3 top-3 z-30 flex w-[min(22rem,calc(100%-1.5rem))] items-center gap-1 rounded-xl border border-borderhl bg-bgsec/95 p-1.5 text-sm shadow-xl backdrop-blur"
        >
          <Search
            size={15}
            className="ml-1 shrink-0 text-txsec"
            aria-hidden="true"
          />
          <input
            ref={searchInput}
            value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.target.value);
              setSearchIndex(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                jumpToSearchMatch(searchIndex + (event.shiftKey ? -1 : 1));
              }
            }}
            placeholder="Search this conversation"
            aria-label="Search this conversation"
            className="min-w-0 flex-1 bg-transparent px-1.5 py-1.5 text-txpri outline-none placeholder:text-txsec"
          />
          {searchQuery.trim() && (
            <span className="shrink-0 text-xs text-txsec">
              {searchMatches.length
                ? `${currentSearchIndex + 1}/${searchMatches.length}`
                : "No matches"}
            </span>
          )}
          {searchMatches.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => jumpToSearchMatch(searchIndex - 1)}
                aria-label="Previous search result"
                className="grid size-7 place-items-center rounded-lg hover:bg-bgtri"
              >
                <ChevronUp size={15} />
              </button>
              <button
                type="button"
                onClick={() => jumpToSearchMatch(searchIndex + 1)}
                aria-label="Next search result"
                className="grid size-7 place-items-center rounded-lg hover:bg-bgtri"
              >
                <ChevronDown size={15} />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              closeSearch();
            }}
            aria-label="Close conversation search"
            className="grid size-7 place-items-center rounded-lg hover:bg-bgtri"
          >
            <X size={15} />
          </button>
        </div>
      )}
      {showMessageNavigator && senderMessages.length > 1 && (
        <nav
          aria-label="Your message navigator"
          onPointerDown={startNavigatorSwipe}
          onPointerMove={moveNavigatorSwipe}
          onPointerUp={finishNavigatorSwipe}
          onPointerCancel={finishNavigatorSwipe}
          className="absolute right-0 p-1 top-1/2 z-10 flex w-8 max-h-[75%] -translate-y-1/2 touch-none flex-col scrollbar-thin scrollbar-thumb-borderhl/60 bg-bgpri rounded-xl"
        >
          {senderMessages.map((message) => {
            const label =
              message.content.replace(/\s+/g, " ").trim().slice(0, 100) ||
              "Your message";
            const active = activeSenderId === message._id;
            const previewing = navigatorPreviewId === message._id;
            return (
              <span
                key={message._id}
                data-navigator-message={message._id}
                onClick={() => scrollToMessage(message._id)}
                className="group relative flex h-3 w-full items-center justify-end group cursor-pointer"
              >
                <span
                  className={`pointer-events-none absolute right-full top-1/2 mr-2 max-w-56 -translate-y-1/2 truncate rounded-md border border-borderhl bg-bgsec px-2 py-1 text-xs text-txpri shadow-lg transition-opacity ${previewing ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}
                >
                  {label}
                </span>
                <button
                  type="button"
                  aria-label={`Jump to: ${label}`}
                  className={`h-0.5 w-full cursor-pointer rounded-full transition-all ${active || previewing ? "bg-txpri" : "bg-txsec/60 group-hover:bg-txpri"}`}
                />
              </span>
            );
          })}
        </nav>
      )}
      <div
        ref={viewport}
        tabIndex={0}
        role="region"
        aria-label="Conversation"
        onScroll={(event) => onScroll(event.currentTarget)}
        onWheel={(event) => {
          if (event.deltaY < 0 && event.currentTarget.scrollTop > 0) {
            follow.current = false;
            setShowLatest(true);
          }
        }}
        className="app-scrollbar app-scrollbar--stable min-h-0 w-full flex-1 overflow-y-auto overscroll-y-contain focus-visible:outline-1 focus-visible:outline-inset focus-visible:outline-borderhl [overflow-anchor:none]"
      >
        <div
          ref={transcript}
          className="mx-auto flex min-h-full w-full max-w-4xl flex-col justify-end gap-5 px-4 py-5 sm:px-6"
        >
          {chat?.nextCursor && (
            <button
              type="button"
              onClick={() => void loadOlder()}
              disabled={loading}
              aria-busy={loading}
              className="h-8 self-center rounded border border-border px-3 text-sm"
            >
              {loading ? (
                <span
                  className="block h-4 w-28 rounded bg-current opacity-15 animate-pulse"
                  aria-label="Loading older messages"
                />
              ) : failed ? (
                "Retry older messages"
              ) : (
                "Load older messages"
              )}
            </button>
          )}
          {chat?.messages.map((msg) => {
            const turnId = msg.turnId ?? msg.requestId;
            const sourcePrompt =
              msg.role === "ai" && turnId
                ? chat.messages.find(
                    (candidate) =>
                      candidate.role === "user" &&
                      (candidate.turnId ?? candidate.requestId) === turnId,
                  )
                : undefined;
            return (
              <Message
                msg={msg}
                regeneratePrompt={sourcePrompt?.content}
                regenerateAttachmentIds={sourcePrompt?.attachments?.map(
                  ({ attachmentId }) => attachmentId,
                )}
                highlighted={searchTargetId === msg._id}
                key={msg._id}
              />
            );
          })}
          {pending && (
            <>
              {!pending.regenerating && (
                <div className="w-fit max-w-[90%] self-end rounded-3xl bg-pri px-5 py-3 text-sm leading-6">
                  {pending.attachmentNames?.length ? (
                    <div className="mb-2 flex max-w-full flex-wrap justify-end gap-1.5">
                      {pending.attachmentNames.map((name, index) => (
                        <span
                          key={`${name}-${index}`}
                          className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-borderhl/60 bg-bgtri/60 px-2.5 py-1.5 text-xs text-txsec"
                        >
                          <span
                            className="grid size-5 shrink-0 place-items-center rounded-md bg-bgtri"
                            aria-hidden="true"
                          >
                            <Paperclip size={11} />
                          </span>
                          <span className="max-w-56 truncate">{name}</span>
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <p className="whitespace-pre-wrap wrap-break-word">
                    {pending.prompt}
                  </p>
                </div>
              )}
              {pending.reply ? (
                <StreamingReply reply={pending.reply} phase={pending.phase} />
              ) : (
                <ReplySkeleton label={phaseLabel[pending.phase]} />
              )}
            </>
          )}
        </div>
      </div>
      {showLatest && (
        <button
          type="button"
          onClick={jumpToLatest}
          className="absolute bottom-5 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-borderhl bg-bgsec px-3 py-2 text-xs text-txpri shadow-lg hover:bg-bgtri"
        >
          <ArrowDown size={14} aria-hidden="true" />
          Jump to latest
        </button>
      )}
    </div>
  );
}
