"use client";

import Link from "next/link";
import { BarChart3, LogOut, PanelLeftClose, PanelLeftOpen, PenSquare, Settings2 } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import toast from "react-hot-toast";
import LogoDark from "../assets/svg/LogoDark";
import { loginSwitch } from "../redux/slices/Popup";
import { useAppDispatch, useAppSelector } from "../redux/store";
import { signOutEventKey } from "../redux/provider";
import { startNewChat } from "../redux/slices/Chat";
import UserAvatar from "./UserAvatar";
import UsageBilling from "./UsageBilling";
import UserSettings from "./UserSettings";

export default function SideBar({ children }: { children: ReactNode }) {
  const [signingOut, setSigningOut] = useState(false);
  const [desktopExpanded, setDesktopExpanded] = useState(true);
  const [mobilePath, setMobilePath] = useState<string | null>(null);
  const [usageOpen, setUsageOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const mobileToggle = useRef<HTMLButtonElement>(null);
  const { userInfo, loginStatus } = useAppSelector((store) => store.user);
  const pathname = usePathname();
  const message = useSearchParams().get("message");
  const currentView = message ? pathname + "?message=" + message : pathname;
  const dispatch = useAppDispatch();

  const mobileOpen = mobilePath === currentView;

  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [mobileOpen]);

  function closeDrawer() {
    setMobilePath(null);
    requestAnimationFrame(() => mobileToggle.current?.focus());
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

  const contentVisible = mobileOpen || desktopExpanded;

  return (
    <aside className={`relative h-full w-0 shrink-0 ${desktopExpanded ? "min-[580px]:w-65" : "min-[580px]:w-12"}`}
      onKeyDown={(event) => { if (event.key === "Escape" && mobileOpen) closeDrawer(); }}>
      <button ref={mobileToggle} type="button" aria-controls="chat-sidebar" aria-expanded={mobileOpen}
        aria-label={mobileOpen ? "Close sidebar" : "Open sidebar"} onClick={() => setMobilePath(mobileOpen ? null : currentView)}
        className={`fixed left-3 top-3 z-30 grid size-10 place-items-center rounded-xl border border-border bg-bgsec/90 text-txpri shadow-lg backdrop-blur min-[580px]:hidden ${mobileOpen ? "hidden" : ""}`}>
        <span className="size-6"><LogoDark /></span>
      </button>
      {mobileOpen && <button type="button" aria-label="Dismiss sidebar" onClick={closeDrawer}
        className="fixed inset-0 z-40 bg-black/55 backdrop-blur-[1px] min-[580px]:hidden" />}
      <nav id="chat-sidebar" aria-label="Chat sidebar"
        className={`h-full flex-col overflow-hidden border-r border-border bg-bgpri p-1 ${mobileOpen
          ? "fixed inset-y-0 left-0 z-50 flex w-72 max-w-[86vw] shadow-2xl min-[580px]:static min-[580px]:w-full min-[580px]:max-w-none min-[580px]:shadow-none"
          : "hidden min-[580px]:flex w-full"}`}>
        <div className="mb-2 flex shrink-0 items-center justify-between p-2">
          <div className={`size-6 shrink-0 ${contentVisible ? "block" : "hidden"}`}><LogoDark /></div>
          <button type="button" aria-controls="chat-sidebar" aria-expanded={desktopExpanded}
            aria-label={desktopExpanded ? "Collapse sidebar" : "Expand sidebar"}
            onClick={() => setDesktopExpanded(!desktopExpanded)} className="hidden rounded hover:bg-bgsec min-[580px]:block">
            {desktopExpanded ? <PanelLeftClose size={22} /> : <span className="block size-6"><LogoDark /></span>}
          </button>
          <button type="button" aria-controls="chat-sidebar" aria-expanded={mobileOpen}
            aria-label={mobileOpen ? "Close sidebar" : "Open sidebar"}
            onClick={() => setMobilePath(mobileOpen ? null : currentView)} className="rounded hover:bg-bgsec min-[580px]:hidden">
            {mobileOpen ? <PanelLeftClose size={22} /> : <PanelLeftOpen size={22} />}
          </button>
        </div>
        <Link href="/" aria-label="New chat" onClick={() => { dispatch(startNewChat()); setMobilePath(null); }}
          className="flex shrink-0 items-center gap-2 rounded-lg p-2 hover:bg-bgsec">
          <PenSquare size={18} className="shrink-0" /><span className={`text-sm ${contentVisible ? "inline" : "hidden"}`}>New chat</span>
        </Link>
        <div className={`app-scrollbar app-scrollbar--stable min-h-0 flex-1 overflow-y-auto overscroll-y-contain ${contentVisible ? "block" : "hidden"}`}>{loginStatus === "authenticated" && children}</div>
        <div className="mt-auto border-t border-border p-1 py-3">
          {userInfo && loginStatus === "authenticated" ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <UserAvatar user={userInfo} className="size-6 shrink-0 text-xs" />
                <span className={`truncate text-sm ${contentVisible ? "inline" : "hidden"}`}>{userInfo.firstName} {userInfo.lastName}</span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button type="button" aria-label="Open usage and billing" title="Usage and billing"
                  onClick={() => { setUsageOpen(true); setMobilePath(null); }} className="grid size-7 place-items-center rounded-lg hover:bg-bgsec focus-visible:outline-2 focus-visible:outline-borderhl">
                  <BarChart3 size={16} aria-hidden="true" />
                </button>
                <button type="button" aria-label="Open user settings" title="User settings"
                  onClick={() => { setSettingsOpen(true); setMobilePath(null); }} className="grid size-7 place-items-center rounded-lg hover:bg-bgsec focus-visible:outline-2 focus-visible:outline-borderhl">
                  <Settings2 size={16} aria-hidden="true" />
                </button>
                <button type="button" aria-label={signingOut ? "Signing out" : "Sign out"} aria-busy={signingOut} disabled={signingOut}
                  onClick={() => void handleSignOut()} className="grid size-7 place-items-center rounded-lg hover:bg-bgsec focus-visible:outline-2 focus-visible:outline-borderhl">
                  <LogOut size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : (loginStatus === "unauthenticated" || loginStatus === "expired") && (
            <button type="button" className={`w-full rounded-lg p-2 text-sm hover:bg-bgsec ${contentVisible ? "block" : "hidden"}`}
              onClick={() => { setMobilePath(null); dispatch(loginSwitch(true)); }}>Log in</button>
          )}
        </div>
      </nav>
      <UsageBilling open={usageOpen} onClose={() => setUsageOpen(false)} />
      <UserSettings open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </aside>
  );
}
