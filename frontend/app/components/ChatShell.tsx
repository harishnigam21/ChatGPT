"use client";

import { useLayoutEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { MessageSquareOff, RotateCcw, SquarePen } from "lucide-react";
import { useAppDispatch, useAppSelector } from "../redux/store";
import { finishOpeningChat, setSelectChat, startNewChat, type Chat } from "../redux/slices/Chat";
import { loginSwitch } from "../redux/slices/Popup";
import MessageArea from "./MessageArea";
import ChatSkeleton from "./ChatSkeleton";

export default function ChatShell({ chat, status, routeId }: { chat: Chat | null; status: number; routeId: string }) {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const selected = useAppSelector((store) => store.chat.selectedChat);
  const [retrying, retry] = useTransition();

  useLayoutEffect(() => {
    dispatch(chat ? setSelectChat(chat) : startNewChat());
    dispatch(finishOpeningChat(routeId));
  }, [chat, dispatch, routeId]);

  if (chat) return <MessageArea key={chat._id} chat={selected?._id === chat._id ? selected : chat} />;
  if (retrying) return <div role="status" aria-label="Loading conversation" className="flex w-full flex-1"><ChatSkeleton /></div>;
  const title = status === 401 ? "Sign in to open this chat"
    : status === 403 ? "This conversation is unavailable"
    : status === 404 ? "Conversation not found"
    : "Couldn't load this conversation";
  const detail = status === 401 ? "Sign in with the account that owns this chat."
    : status >= 500 ? "Something went wrong while loading the conversation. Try again in a moment."
    : "The link may be incorrect or the chat may have been removed. You can open another chat from the sidebar.";

  return <div className="grid min-h-0 w-full flex-1 place-items-center px-4 py-6">
    <section aria-labelledby="chat-unavailable-title" className="w-full max-w-sm rounded-3xl border border-border bg-bgsec/45 p-6 text-center sm:p-8">
      <div className="mx-auto grid size-12 place-items-center rounded-2xl border border-borderhl bg-bgsec text-txsec">
        <MessageSquareOff size={22} aria-hidden="true" />
      </div>
      <h1 id="chat-unavailable-title" className="mt-4 text-xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm leading-6 text-txsec">{detail}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {status === 401 && <button type="button" onClick={() => dispatch(loginSwitch(true))}
          className="rounded-xl bg-pri px-4 py-2 text-sm font-medium text-white">Sign in</button>}
        {status >= 500 && <button type="button" onClick={() => retry(() => router.refresh())}
          className="inline-flex items-center gap-2 rounded-xl bg-pri px-4 py-2 text-sm font-medium text-white">
          <RotateCcw size={15} aria-hidden="true" />Retry
        </button>}
        <Link href="/" className="inline-flex items-center gap-2 rounded-xl border border-borderhl px-4 py-2 text-sm font-medium hover:bg-bgsec">
          <SquarePen size={15} aria-hidden="true" />New chat
        </Link>
      </div>
    </section>
  </div>;
}
