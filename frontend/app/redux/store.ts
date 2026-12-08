import { configureStore } from "@reduxjs/toolkit";
import { enableMapSet } from "immer";
import { TypedUseSelectorHook, useDispatch, useSelector, useStore } from "react-redux";
import UserSlice from "./slices/User";
import PopupSlice from "./slices/Popup";
import chatSlice from "./slices/Chat";
import LayoutSlice from "./slices/Layout";
import LoadingState from "./slices/LoadingStates";

enableMapSet();
export const makeStore = () => configureStore({
  reducer: {
    user: UserSlice,
    popup: PopupSlice,
    chat: chatSlice,
    layout: LayoutSlice,
    loadings: LoadingState,
  },
});
export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore["getState"]>;
export type AppDispatch = AppStore["dispatch"];

export const useAppDispatch: () => AppDispatch = useDispatch;
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;
export const useAppStore = useStore.withTypes<AppStore>();
