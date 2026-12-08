import { setLoginStatus } from "./User";
import { createSlice, PayloadAction } from "@reduxjs/toolkit";
const initialState: {
  chatLoading: boolean;
  recentChatLoading: boolean;
} = {
  chatLoading: false,
  recentChatLoading: false,
};
const LoadingState = createSlice({
  name: "loadings",
  initialState,
  reducers: {
    setChatLoading: (state, action: PayloadAction<boolean>) => {
      state.chatLoading = action.payload;
    },
    setRecentChatLoading: (state, action: PayloadAction<boolean>) => {
      state.recentChatLoading = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(setLoginStatus, (state, action) =>
      action.payload === "authenticated" ? state : initialState,
    );
  },
});

export const { setChatLoading, setRecentChatLoading } =
  LoadingState.actions;
export default LoadingState.reducer;
