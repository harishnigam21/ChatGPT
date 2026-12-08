"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { Data } from "@/types/data";
import useApi from "@/hooks/useApi";
import { useAppDispatch, useAppSelector } from "../redux/store";
import { prependMessages, type Chat } from "../redux/slices/Chat";
import Loader from "./Loader";
import Message from "./Message";

export default function MessageArea({ chat }: { chat: Chat }) {
  const pending = useAppSelector(({ chat: state }) =>
    state.pendingTurn?.chatId === chat._id ? state.pendingTurn : null);
  const dispatch = useAppDispatch();
  const { loading, sendRequest } = useApi<Data<Chat>>();
  const [failed, setFailed] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const anchoredHeight = useRef<number | null>(null);
  const follow = useRef(true);

  useLayoutEffect(() => {
    const box = viewport.current;
    if (!box) return;
    if (anchoredHeight.current !== null) {
      box.scrollTop += box.scrollHeight - anchoredHeight.current;
      anchoredHeight.current = null;
    } else if (follow.current) {
      box.scrollTop = box.scrollHeight;
    }
  }, [chat.messages, pending]);

  async function loadOlder() {
    if (!chat.nextCursor || loading) return;
    setFailed(false);
    const response = await sendRequest(`api/chat/${chat._id}?before=${encodeURIComponent(chat.nextCursor)}`, "GET");
    if (!response.success || !response.data?.data) { setFailed(true); return; }
    anchoredHeight.current = viewport.current?.scrollHeight ?? null;
    dispatch(prependMessages(response.data.data));
  }

  return (
    <div ref={viewport} onScroll={(event) => {
      const box = event.currentTarget;
      follow.current = box.scrollHeight - box.scrollTop - box.clientHeight < 100;
    }} className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto [overflow-anchor:none]">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 p-3">
        {chat.nextCursor && <button type="button" onClick={() => void loadOlder()} disabled={loading}
          aria-busy={loading} className="self-center rounded border border-border px-3 py-1 text-sm">
          {loading ? <Loader size={3} /> : failed ? "Retry older messages" : "Load older messages"}
        </button>}
        {chat.messages.map((msg) => <Message msg={msg} key={msg._id} />)}
        {pending && <>
          <p className="mt-10 max-w-full self-end whitespace-pre-wrap rounded-3xl bg-pri px-4 py-2">{pending.prompt}</p>
          {pending.reply
            ? <div className="whitespace-pre-wrap break-words p-3 text-sm">{pending.reply}</div>
            : <div role="status" aria-label="Waiting for a reply"><Loader size={4} /></div>}
        </>}
      </div>
    </div>
  );
}
