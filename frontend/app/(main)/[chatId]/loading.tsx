"use client";

import ChatSkeleton from "@/app/components/ChatSkeleton";
import MessageArea from "@/app/components/MessageArea";
import { useAppSelector } from "@/app/redux/store";
import { usePathname } from "next/navigation";

export default function Loading() {
  const pathname = usePathname();
  const chat = useAppSelector((state) => state.chat.selectedChat);
  if (chat && pathname.replace(/^\/c(?:=|%3d)/i, "/") === `/${chat._id}`) {
    return <MessageArea chat={chat} />;
  }
  return <div role="status" aria-label="Loading conversation" className="flex w-full min-h-0 flex-1 justify-center"><ChatSkeleton /></div>;
}
