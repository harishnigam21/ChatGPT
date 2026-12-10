"use client";

import { Provider } from "react-redux";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { makeStore, type AppStore } from "./store";
import { setLoginStatus, setUser, type LoginStatus, type User } from "./slices/User";
import { loginSwitch } from "./slices/Popup";
import { setPinChat, setRecentChat, type RecentChat } from "./slices/Chat";
import { useAppSelector } from "./store";
import ChatRealtime from "../realtime/ChatRealtime";

export const signOutEventKey = "session-signed-out";

function ThemeSync() {
  const theme = useAppSelector((state) => state.user.userInfo?.preferences?.theme ?? "system");

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const resolved = theme === "system" ? (media.matches ? "dark" : "light") : theme;
      root.dataset.theme = resolved;
      root.style.colorScheme = resolved;
    };
    apply();
    if (theme === "system") media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);

  return null;
}

export type SessionSnapshot = {
  status: LoginStatus;
  user: User | null;
  history: { recent: RecentChat[]; pinned: RecentChat[] } | null;
};

function applySnapshot(store: AppStore, { status, user, history }: SessionSnapshot) {
  const currentUser = store.getState().user.userInfo;
  if (user && currentUser && currentUser._id !== user._id) {
    store.dispatch(setLoginStatus("loading"));
  }
  store.dispatch(setLoginStatus(status));
  store.dispatch(loginSwitch(status === "unauthenticated" || status === "expired"));
  if (status === "authenticated" && user) {
    store.dispatch(setUser(user));
    if (history) {
      store.dispatch(setRecentChat(history.recent));
      store.dispatch(setPinChat(history.pinned));
    }
  }
}

export function ReduxProvider({
  children,
  snapshot,
}: {
  children: ReactNode;
  snapshot: SessionSnapshot;
}) {
  const appliedSnapshot = useRef(snapshot);
  const [store] = useState(() => {
    const instance = makeStore();
    applySnapshot(instance, snapshot);
    return instance;
  });

  useEffect(() => {
    if (appliedSnapshot.current !== snapshot) {
      applySnapshot(store, snapshot);
      appliedSnapshot.current = snapshot;
    }
  }, [snapshot, store]);

  useEffect(() => {
    function handleStorage(event: StorageEvent) {
      if (event.key === signOutEventKey && event.newValue) {
        window.location.replace("/");
      }
    }

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  return <Provider store={store}><ThemeSync /><ChatRealtime />{children}</Provider>;
}
