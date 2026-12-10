import { randomUUID } from "node:crypto";
import redisConnect from "../config/connect";

export type ChatRealtimeEvent =
  | { type: "turn"; userId: string; chatId: string }
  | { type: "chat-created"; userId: string; chat: { _id: string; title: string; pinned: boolean; createdAt: Date } }
  | { type: "chat-updated"; userId: string; chat: { _id: string; title: string; pinned: boolean; createdAt: Date }; change: "rename" | "pin" }
  | { type: "chat-deleted"; userId: string; chatId: string };

export function publishChatRealtime(event: ChatRealtimeEvent) {
  const envelope = {
    ...event,
    eventId: randomUUID(),
    senderId: "chat-service",
    sentAt: Date.now(),
  };
  void redisConnect.publish("chat:realtime", JSON.stringify(envelope)).catch(() => {
    // Realtime is an enhancement; the normal request remains successful if Redis is unavailable.
  });
}
