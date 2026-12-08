import { setLoginStatus } from "./User";
import { createSlice, PayloadAction } from "@reduxjs/toolkit";
export interface Message {
  _id: string;
  chatId: string;
  role: "ai" | "user";
  content: string;
  images: string[];
}
export interface Chat {
  _id: string;
  title: string;
  pinned: boolean;
  messages: Message[];
  createdAt: Date;
}
export interface RecentChat {
  _id: string;
  title: string;
  pinned: boolean;
  createdAt: Date;
}
interface ChatState {
  selectedChat: Chat | null;
  recentChatsList: RecentChat[];
  pinChatsList: RecentChat[];
  pendingTurn: { chatId: string; requestId: string; prompt: string } | null;
  recentMessagesByChat: Record<string, Message[]>;
}
const initialState: ChatState = {
  selectedChat: null,
  recentChatsList: [],
  pinChatsList: [],
  pendingTurn: null,
  recentMessagesByChat: {},
};

const chatSlice = createSlice({
  name: "chat",
  initialState,
  reducers: {
    startNewChat: (state) => {
      state.selectedChat = null;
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
      state.recentChatsList = state.recentChatsList.filter(
        (item) => item._id !== action.payload._id,
      );
      state.pinChatsList.push(action.payload);
    },
    setUnpinChat: (state, action: PayloadAction<RecentChat>) => {
      const item = action.payload;
      state.pinChatsList = state.pinChatsList.filter(
        (inthere) => inthere._id !== item._id,
      );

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
    addTurn: (state, action: PayloadAction<{ chatId: string; messages: Message[] }>) => {
      const { chatId, messages } = action.payload;
      const relevant = messages.filter((message) => message.chatId === chatId);
      const saved = state.recentMessagesByChat[chatId] ?? [];
      state.recentMessagesByChat[chatId] = [...saved, ...relevant.filter((message) =>
        !saved.some(({ _id }) => _id === message._id),
      )];
      if (state.selectedChat?._id === chatId) {
        const current = state.selectedChat.messages;
        current.push(...relevant.filter((message) => !current.some(({ _id }) => _id === message._id)));
      }
    },
    deleteChat: (state, action: PayloadAction<string>) => {
      const id = action.payload;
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
  setSelectChat,
  setRecentChat,
  addRecentChat,
  setPendingTurn,
  addTurn,
  setPinChat,
  addPinChat,
  setUnpinChat,
  deleteChat,
} = chatSlice.actions;
export default chatSlice.reducer;
