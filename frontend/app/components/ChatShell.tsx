"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useAppDispatch, useAppSelector } from "../redux/store";
import { setSelectChat, startNewChat, type Chat } from "../redux/slices/Chat";
import MessageArea from "./MessageArea";
import ChatSkeleton from "./ChatSkeleton";

export default function ChatShell({ chat, status }: { chat: Chat | null; status: number }) {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const selected = useAppSelector((store) => store.chat.selectedChat);
  const [retrying, retry] = useTransition();

  useEffect(() => {
    dispatch(chat ? setSelectChat(chat) : startNewChat());
  }, [chat, dispatch]);

  if (chat) return <MessageArea key={chat._id} chat={selected?._id === chat._id ? selected : chat} />;
  if (retrying) return <div role="status" aria-label="Loading conversation"><ChatSkeleton /></div>;
  const message = status === 401 ? "Log in to view this conversation."
    : status === 403 ? "You don't have access to this conversation."
    : status === 404 ? "Conversation not found."
    : "Couldn't load this conversation.";
  return <div role="status" className="p-4 text-center">
    <p>{message}</p>
    {status >= 500 && <button type="button" onClick={() => retry(() => router.refresh())} className="mt-2 rounded-lg border border-border px-3 py-1">Retry</button>}
  </div>;
}
