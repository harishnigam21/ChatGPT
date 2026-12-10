import { setLoginStatus } from "./User";
import { createSlice, PayloadAction } from "@reduxjs/toolkit";
export interface Message {
  _id: string;
  chatId: string;
  role: "ai" | "user";
  content: string;
  images: string[];
  sources?: ChatSource[];
  attachments?: ChatAttachment[];
  usage?: ChatUsage;
  requestId?: string;
  turnId?: string;
  variant?: number;
  variantIndex?: number;
  variantCount?: number;
  replacedRequestId?: string;
}
export interface ChatUsage {
  provider: string;
  model: string;
  durationMs: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}
export interface ChatAttachment {
  attachmentId: string;
  kind: "document" | "image";
  name: string;
  mimeType: string;
  size: number;
  pageCount?: number;
  width?: number;
  height?: number;
}
export interface ChatSource {
  title: string;
  url: string;
  snippet?: string;
  publishedDate?: string;
}
export interface Chat {
  _id: string;
  title: string;
  pinned: boolean;
  messages: Message[];
  nextCursor?: string | null;
  createdAt: Date;
}
export interface RecentChat {
  _id: string;
  title: string;
  pinned: boolean;
  createdAt: Date;
}
export type TurnPhase = "creating" | "processing" | "thinking" | "generating-image" | "saving";
export type PendingTurn = {
  chatId: string;
  requestId: string;
  prompt: string;
  origin: string;
  phase: TurnPhase;
  regenerating?: boolean;
  attachmentNames?: string[];
  reply?: string;
};
interface ChatState {
  selectedChat: Chat | null;
  openingChatId: string | null;
  recentChatsList: RecentChat[];
  pinChatsList: RecentChat[];
  historyHydrated: boolean;
  pendingTurn: PendingTurn | null;
  recentMessagesByChat: Record<string, Message[]>;
}
const initialState: ChatState = {
  selectedChat: null,
  openingChatId: null,
  recentChatsList: [],
  pinChatsList: [],
  historyHydrated: false,
  pendingTurn: null,
  recentMessagesByChat: {},
};

const chatSlice = createSlice({
  name: "chat",
  initialState,
  reducers: {
    startNewChat: (state) => {
      state.selectedChat = null;
      state.openingChatId = null;
    },
    setOpeningChat: (state, action: PayloadAction<string>) => {
      state.openingChatId = action.payload;
    },
    finishOpeningChat: (state, action: PayloadAction<string>) => {
      if (state.openingChatId === action.payload) state.openingChatId = null;
    },
    setSelectChat: (state, action: PayloadAction<Chat>) => {
      const chat = action.payload;
      const serverIds = new Set(chat.messages.map(({ _id }) => _id));
      const newerMessages = state.recentMessagesByChat[chat._id]?.filter(({ _id }) => !serverIds.has(_id));
      if (newerMessages?.length) {
        state.selectedChat = { ...chat, messages: [...chat.messages, ...newerMessages] };
        state.recentMessagesByChat[chat._id] = newerMessages;
      } else {
        state.selectedChat = chat;
        delete state.recentMessagesByChat[chat._id];
      }
    },
    setRecentChat: (state, action: PayloadAction<RecentChat[]>) => {
      state.recentChatsList = action.payload;
      state.historyHydrated = true;
    },
    addRecentChat: (state, action: PayloadAction<RecentChat>) => {
      if (!state.recentChatsList.some(({ _id }) => _id === action.payload._id) &&
          !state.pinChatsList.some(({ _id }) => _id === action.payload._id)) {
        state.recentChatsList.unshift(action.payload);
      }
    },
    setPinChat: (state, action: PayloadAction<RecentChat[]>) => {
      state.pinChatsList = action.payload;
    },
    addPinChat: (state, action: PayloadAction<RecentChat>) => {
      const id = action.payload._id;
      state.recentChatsList = state.recentChatsList.filter((item) => item._id !== id);
      state.pinChatsList = [action.payload, ...state.pinChatsList.filter((item) => item._id !== id)];
    },
    setUnpinChat: (state, action: PayloadAction<RecentChat>) => {
      const item = action.payload;
      state.pinChatsList = state.pinChatsList.filter((inthere) => inthere._id !== item._id);
      // Remove an existing copy first so repeated local/remote events stay idempotent.
      state.recentChatsList = state.recentChatsList.filter((inthere) => inthere._id !== item._id);

      function findInsertIndex(
        chats: RecentChat[],
        newChat: RecentChat,
      ): number {
        const target = new Date(newChat.createdAt).getTime();
        let left = 0;
        let right = chats.length;
        while (left < right) {
          const mid = Math.floor((left + right) / 2);
          const midTime = new Date(chats[mid].createdAt).getTime();
          if (midTime >= target) {
            left = mid + 1;
          } else {
            right = mid;
          }
        }
        return left;
      }

      const index = findInsertIndex(state.recentChatsList, item);
      state.recentChatsList = [
        ...state.recentChatsList.slice(0, index),
        item,
        ...state.recentChatsList.slice(index),
      ];
    },
    setPendingTurn: (state, action: PayloadAction<ChatState["pendingTurn"]>) => {
      state.pendingTurn = action.payload;
    },
    addReplyDelta: (state, action: PayloadAction<{ requestId: string; delta: string }>) => {
      const turn = state.pendingTurn;
      if (turn?.requestId === action.payload.requestId) turn.reply = (turn.reply ?? "") + action.payload.delta;
    },
    setTurnPhase: (state, action: PayloadAction<{ requestId: string; phase: TurnPhase }>) => {
      const turn = state.pendingTurn;
      if (turn?.requestId === action.payload.requestId) turn.phase = action.payload.phase;
    },
    prependMessages: (state, action: PayloadAction<Pick<Chat, "_id" | "messages" | "nextCursor">>) => {
      const chat = state.selectedChat;
      if (chat?._id !== action.payload._id) return;
      const ids = new Set(chat.messages.map(({ _id }) => _id));
      chat.messages.unshift(...action.payload.messages.filter(({ _id }) => !ids.has(_id)));
      chat.nextCursor = action.payload.nextCursor;
    },
    renameChat: (state, action: PayloadAction<Pick<RecentChat, "_id" | "title">>) => {
      const { _id, title } = action.payload;
      if (state.selectedChat?._id === _id) state.selectedChat.title = title;
      for (const item of [...state.recentChatsList, ...state.pinChatsList]) {
        if (item._id === _id) item.title = title;
      }
    },
    addTurn: (state, action: PayloadAction<{ chatId: string; messages: Message[] }>) => {
      const { chatId, messages } = action.payload;
      const relevant = messages.filter((message) => message.chatId === chatId);
      const mergeMessages = (existing: Message[]) => {
        const merged = [...existing];
        for (const message of relevant) {
          const replacementIndex = message.role === "ai"
            ? merged.findIndex((item) => item.role === "ai" && (
                (message.turnId && item.turnId === message.turnId) ||
                (message.replacedRequestId && item.requestId === message.replacedRequestId)
              ))
            : -1;
          if (replacementIndex >= 0) {
            merged[replacementIndex] = message;
            for (let index = merged.length - 1; index >= 0; index -= 1) {
              if (index === replacementIndex) continue;
              const duplicate = merged[index];
              if (duplicate.role === "ai" && (
                (message.turnId && duplicate.turnId === message.turnId) ||
                (message.replacedRequestId && duplicate.requestId === message.replacedRequestId)
              )) merged.splice(index, 1);
            }
          } else if (!merged.some(({ _id }) => _id === message._id)) {
            merged.push(message);
          }
        }
        return merged;
      };
      state.recentMessagesByChat[chatId] = mergeMessages(state.recentMessagesByChat[chatId] ?? []);
      if (state.selectedChat?._id === chatId) {
        state.selectedChat.messages = mergeMessages(state.selectedChat.messages);
      }
    },
    replaceTurnVariant: (state, action: PayloadAction<{ chatId: string; turnId: string; message: Message }>) => {
      const { chatId, turnId, message } = action.payload;
      const replace = (messages: Message[]) => {
        const index = messages.findIndex((item) => item.role === "ai" && item.turnId === turnId);
        if (index >= 0) messages[index] = message;
      };
      replace(state.recentMessagesByChat[chatId] ?? []);
      if (state.selectedChat?._id === chatId) replace(state.selectedChat.messages);
    },
    deleteChat: (state, action: PayloadAction<string>) => {
      const id = action.payload;
      if (state.openingChatId === id) state.openingChatId = null;
      delete state.recentMessagesByChat[id];
      if (state.selectedChat?._id == id) {
        state.selectedChat = null;
      }
      state.recentChatsList = state.recentChatsList.filter(
        (item) => item._id !== id,
      );
      state.pinChatsList = state.pinChatsList.filter((item) => item._id !== id);
    },
  },
  extraReducers: (builder) => {
    builder.addCase(setLoginStatus, (state, action) =>
      action.payload === "authenticated" ? state : initialState,
    );
  },
});
export const {
  startNewChat,
  setOpeningChat,
  finishOpeningChat,
  setSelectChat,
  setRecentChat,
  addRecentChat,
  setPendingTurn,
  addReplyDelta,
  setTurnPhase,
  prependMessages,
  renameChat,
  addTurn,
  replaceTurnVariant,
  setPinChat,
  addPinChat,
  setUnpinChat,
  deleteChat,
} = chatSlice.actions;
export default chatSlice.reducer;
