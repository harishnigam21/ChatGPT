import type { Message, RecentChat } from "../redux/slices/Chat";

const channelName = "chat-live-sync-v1";
const storageKey = "chat-live-sync-event";
const listeners = new Set<(event: ChatSyncEvent) => void>();
const seenEvents = new Set<string>();
let channel: BroadcastChannel | null = null;
let tabId: string | null = null;
let transportReady = false;

export type ChatSyncEvent =
  | { type: "turn"; userId: string; chatId: string; messages?: Message[] }
  | { type: "chat-created"; userId: string; chat: RecentChat }
  | { type: "chat-updated"; userId: string; chat: RecentChat; change: "rename" | "pin" }
  | { type: "chat-deleted"; userId: string; chatId: string };

type Envelope = ChatSyncEvent & {
  eventId: string;
  senderId: string;
  sentAt: number;
};

function getTabId() {
  if (!tabId) tabId = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
  return tabId;
}

function remember(eventId: string) {
  if (seenEvents.has(eventId)) return false;
  seenEvents.add(eventId);
  if (seenEvents.size > 200) seenEvents.delete(seenEvents.values().next().value as string);
  return true;
}

function isEnvelope(value: unknown): value is Envelope {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<Envelope>;
  if (typeof item.eventId !== "string" || typeof item.senderId !== "string" ||
      typeof item.sentAt !== "number" || typeof item.type !== "string" || typeof item.userId !== "string") return false;
  if (item.type === "turn") {
    const turn = item as Extract<Envelope, { type: "turn" }>;
    return typeof turn.chatId === "string" && (turn.messages === undefined || Array.isArray(turn.messages));
  }
  if (item.type === "chat-deleted") return typeof (item as Extract<Envelope, { type: "chat-deleted" }>).chatId === "string";
  if (item.type === "chat-created" || item.type === "chat-updated") {
    const chat = (item as Extract<Envelope, { type: "chat-created" | "chat-updated" }>).chat;
    return Boolean(chat && typeof chat._id === "string" && typeof chat.title === "string" && typeof chat.pinned === "boolean");
  }
  return false;
}

function receive(value: unknown) {
  if (!isEnvelope(value) || value.senderId === getTabId() || !remember(value.eventId)) return;
  for (const listener of listeners) listener(value);
}

function ensureTransport() {
  if (transportReady || typeof window === "undefined") return;
  transportReady = true;
  if ("BroadcastChannel" in window) {
    channel = new BroadcastChannel(channelName);
    channel.addEventListener("message", (event) => receive(event.data));
  }
  window.addEventListener("storage", (event) => {
    if (event.key !== storageKey || !event.newValue) return;
    try {
      receive(JSON.parse(event.newValue));
    } catch {
      // Ignore malformed cross-tab data.
    }
  });
}

export function publishChatSync(event: ChatSyncEvent) {
  if (typeof window === "undefined") return;
  ensureTransport();
  const envelope: Envelope = {
    ...event,
    eventId: `${getTabId()}-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    senderId: getTabId(),
    sentAt: Date.now(),
  };
  remember(envelope.eventId);
  try {
    channel?.postMessage(envelope);
  } catch {
    // The storage fallback below still keeps same-origin tabs in sync.
  }
  try {
    const signal = { ...envelope } as Partial<Envelope> & { chatId?: string };
    if (event.type === "turn") {
      signal.chatId = event.chatId;
      delete (signal as { messages?: Message[] }).messages;
    }
    window.localStorage.setItem(storageKey, JSON.stringify(signal));
  } catch {
    // BroadcastChannel may still be available when storage is blocked.
  }
}

export function subscribeChatSync(listener: (event: ChatSyncEvent) => void) {
  if (typeof window === "undefined") return () => {};
  ensureTransport();
  listeners.add(listener);
  return () => listeners.delete(listener);
}
