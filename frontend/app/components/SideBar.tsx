"use client";

import Link from "next/link";
import { LogOut, PanelLeftClose, PanelLeftOpen, PenSquare } from "lucide-react";
import { usePathname } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import toast from "react-hot-toast";
import LogoDark from "../assets/svg/LogoDark";
import { loginSwitch } from "../redux/slices/Popup";
import { useAppDispatch, useAppSelector } from "../redux/store";
import { signOutEventKey } from "../redux/provider";
import { startNewChat } from "../redux/slices/Chat";
import ImagePreview from "./ImagePreview";

export default function SideBar({ children }: { children: ReactNode }) {
  const [signingOut, setSigningOut] = useState(false);
  const [desktopExpanded, setDesktopExpanded] = useState(true);
  const [mobilePath, setMobilePath] = useState<string | null>(null);
  const mobileToggle = useRef<HTMLButtonElement>(null);
  const { userInfo, loginStatus } = useAppSelector((store) => store.user);
  const pathname = usePathname();
  const dispatch = useAppDispatch();

  const mobileOpen = mobilePath === pathname;

  function closeDrawer() {
    setMobilePath(null);
    mobileToggle.current?.focus();
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "X-Session-Request": "1" },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error("Sign-out failed");
    } catch {
      toast.error("Could not sign out. Please try again.");
      setSigningOut(false);
      return;
    }

    try {
      const [{ signOut }, { getFirebaseAuth }] = await Promise.all([
        import("firebase/auth"), import("@/utils/firebase"),
      ]);
      await signOut(getFirebaseAuth());
    } catch (error) {
      console.error("Firebase sign-out failed", error);
    } finally {
      try {
        localStorage.removeItem("actk");
        localStorage.setItem(signOutEventKey, crypto.randomUUID());
      } finally {
        window.location.replace("/");
      }
    }
  }

  const expanded = mobileOpen
    ? desktopExpanded ? "block" : "block min-[580px]:hidden"
    : desktopExpanded ? "hidden min-[580px]:block" : "hidden";

  return (
    <aside className={`relative h-full w-12 shrink-0 ${desktopExpanded ? "min-[580px]:w-65" : ""}`}
      onKeyDown={(event) => { if (event.key === "Escape" && mobileOpen) closeDrawer(); }}>
      {mobileOpen && <button type="button" aria-label="Dismiss sidebar" onClick={closeDrawer}
        className="fixed inset-0 z-30 bg-black/50 min-[580px]:hidden" />}
      <nav id="chat-sidebar" aria-label="Chat sidebar"
        className={`flex h-full flex-col overflow-hidden border-r border-border bg-bgpri p-1 ${mobileOpen ? "absolute inset-y-0 left-0 z-40 w-65 max-w-[85vw] min-[580px]:static min-[580px]:w-full min-[580px]:max-w-none" : "w-full"}`}>
        <div className="mb-2 flex shrink-0 items-center justify-between p-2">
          <div className={`size-6 shrink-0 ${expanded}`}><LogoDark /></div>
          <button type="button" aria-controls="chat-sidebar" aria-expanded={desktopExpanded}
            aria-label={desktopExpanded ? "Collapse sidebar" : "Expand sidebar"}
            onClick={() => setDesktopExpanded(!desktopExpanded)} className="hidden rounded hover:bg-bgsec min-[580px]:block">
            {desktopExpanded ? <PanelLeftClose size={22} /> : <PanelLeftOpen size={22} />}
          </button>
          <button ref={mobileToggle} type="button" aria-controls="chat-sidebar" aria-expanded={mobileOpen}
            aria-label={mobileOpen ? "Close sidebar" : "Open sidebar"}
            onClick={() => setMobilePath(mobileOpen ? null : pathname)} className="rounded hover:bg-bgsec min-[580px]:hidden">
            {mobileOpen ? <PanelLeftClose size={22} /> : <PanelLeftOpen size={22} />}
          </button>
        </div>
        <Link href="/" aria-label="New chat" onClick={() => { dispatch(startNewChat()); setMobilePath(null); }}
          className="flex shrink-0 items-center gap-2 rounded-lg p-2 hover:bg-bgsec">
          <PenSquare size={18} className="shrink-0" /><span className={`text-sm ${expanded}`}>New chat</span>
        </Link>
        <div className={`app-scrollbar app-scrollbar--stable min-h-0 flex-1 overflow-y-auto overscroll-y-contain ${expanded}`}>{loginStatus === "authenticated" && children}</div>
        <div className="mt-auto border-t border-border p-1">
          {userInfo && loginStatus === "authenticated" ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                {userInfo.pic ? <ImagePreview src={userInfo.pic} alt="" className="size-6 shrink-0 rounded-full" />
                  : <span className="grid size-6 shrink-0 place-items-center rounded-full bg-bgsec text-xs">{userInfo.firstName[0]}</span>}
                <span className={`truncate text-sm ${expanded}`}>{userInfo.firstName} {userInfo.lastName}</span>
              </div>
              <button type="button" aria-label="Sign out" aria-busy={signingOut} disabled={signingOut}
                onClick={() => void handleSignOut()} className="flex items-center gap-2 rounded p-1.5 text-sm hover:bg-bgsec">
                <LogOut size={16} /><span className={expanded}>Sign out</span>
              </button>
            </div>
          ) : (loginStatus === "unauthenticated" || loginStatus === "expired") && (
            <button type="button" className={`w-full rounded-lg p-2 text-sm hover:bg-bgsec ${expanded}`}
              onClick={() => { setMobilePath(null); dispatch(loginSwitch(true)); }}>Log in</button>
          )}
        </div>
      </nav>
    </aside>
  );
}
