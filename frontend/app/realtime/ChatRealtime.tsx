"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { addRecentChat, addPinChat, addTurn, deleteChat, renameChat, setUnpinChat, type Message } from "../redux/slices/Chat";
import { useAppDispatch, useAppSelector } from "../redux/store";
import { connectRemoteChatSync, subscribeChatSync } from "./chatSync";

export default function ChatRealtime() {
  const dispatch = useAppDispatch();
  const pathname = usePathname();
  const router = useRouter();
  const status = useAppSelector((state) => state.user.loginStatus);
  const userId = useAppSelector((state) => state.user.userInfo?._id);

  useEffect(() => {
    if (status !== "authenticated" || !userId) return;
    const unsubscribeLocal = subscribeChatSync((event) => {
      if (event.userId !== userId) return;
      if (event.type === "turn") {
        if (event.messages) {
          dispatch(addTurn({ chatId: event.chatId, messages: event.messages }));
        } else {
          void fetch(`/api/chat/${event.chatId}`, {
            headers: { "X-Session-Request": "1" },
            credentials: "include",
          }).then(async (response) => {
            if (!response.ok) return null;
            const result = await response.json() as { data?: { messages?: unknown[] } };
            return Array.isArray(result.data?.messages) ? result.data.messages : null;
          }).then((messages) => {
            if (messages) dispatch(addTurn({ chatId: event.chatId, messages: messages as Message[] }));
          }).catch(() => undefined);
        }
      } else if (event.type === "chat-created") {
        dispatch(addRecentChat(event.chat));
      } else if (event.type === "chat-updated") {
        dispatch(renameChat(event.chat));
        if (event.change === "pin") {
          if (event.chat.pinned) dispatch(addPinChat(event.chat));
          else dispatch(setUnpinChat(event.chat));
        }
      } else {
        dispatch(deleteChat(event.chatId));
        const currentId = pathname.replace(/^\/(?:c(?:=|%3d))?/i, "").toLowerCase();
        if (currentId === event.chatId.toLowerCase()) router.replace("/");
      }
    });
    const unsubscribeRemote = connectRemoteChatSync(userId);
    return () => {
      unsubscribeLocal();
      unsubscribeRemote();
    };
  }, [dispatch, pathname, router, status, userId]);

  return null;
}
