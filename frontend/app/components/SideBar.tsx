"use client";
import {
  AtSign,
  FolderClosed,
  HelpingHand,
  Hexagon,
  Images,
  LibraryBig,
  PanelLeftOpen,
  PanelLeftClose,
  PenSquare,
  Search,
  Settings,
  LogOut,
  Telescope,
} from "lucide-react";
import LogoDark from "../assets/svg/LogoDark";
import { useState } from "react";
import { useAppDispatch, useAppSelector } from "../redux/store";
import { loginSwitch } from "../redux/slices/Popup";
import { startNewChat } from "../redux/slices/Chat";
import { useRouter } from "next/navigation";
import { signOut } from "firebase/auth";
import toast from "react-hot-toast";
import { getFirebaseAuth } from "@/utils/firebase";
import { signOutEventKey } from "../redux/provider";
import Recent from "./Recent";
import Pinned from "./Pinned";
import HorizontalBar from "./HorizontalBar";

export default function SideBar() {
  const [signingOut, setSigningOut] = useState(false);
  const [desktopExpanded, setDesktopExpanded] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { userInfo, loginStatus } = useAppSelector((store) => store.user);
  const signedOut = loginStatus === "unauthenticated" || loginStatus === "expired";
  const { recentChatLoading } = useAppSelector((store) => store.loadings);
  const dispatch = useAppDispatch();
  const router = useRouter();
  const expandedText = mobileOpen
    ? desktopExpanded ? "block" : "block min-[580px]:hidden"
    : desktopExpanded ? "hidden min-[580px]:block" : "hidden";
  const expandedPanel = mobileOpen
    ? desktopExpanded ? "flex" : "flex min-[580px]:hidden"
    : desktopExpanded ? "hidden min-[580px]:flex" : "hidden";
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
      await signOut(getFirebaseAuth());
    } catch (error) {
      console.error("Firebase sign-out failed", error);
    } finally {
      // A full navigation clears Redux, cached routes and in-flight UI state.
      try {
        localStorage.removeItem("actk");
        localStorage.setItem(signOutEventKey, crypto.randomUUID());
      } finally {
        window.location.replace("/");
      }
    }
  }

  const signOutButton = (
    <button
      type="button"
      aria-label={signingOut ? "Signing out" : "Sign out"}
      aria-busy={signingOut}
      disabled={signingOut}
      onClick={() => void handleSignOut()}
      className="flex shrink-0 items-center gap-2 rounded-lg p-1.5 text-sm hover:bg-bgsec disabled:opacity-50"
    >
      <LogOut size={18} aria-hidden="true" />
      <span className={expandedText}>{signingOut ? "Signing out…" : "Sign out"}</span>
    </button>
  );

  return (
    <aside className={`relative h-full w-12 shrink-0 ${desktopExpanded ? "min-[580px]:w-65" : ""}`}>
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close sidebar"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-30 bg-black/50 min-[580px]:hidden"
        />
      )}
      <section
        id="chat-sidebar"
        className={`flex h-full flex-col overflow-hidden border-r border-border bg-bgpri p-1 ${mobileOpen ? "absolute inset-y-0 left-0 z-40 w-65 max-w-[85vw] min-[580px]:static min-[580px]:w-full min-[580px]:max-w-none" : "w-full"}`}
      >
        {/*1st part - logo and side toggle */}
        <div className="mb-2 flex shrink-0 items-center justify-between rounded-lg p-2">
          <div className={`size-6 shrink-0 ${expandedText}`}><LogoDark /></div>
          <button
            type="button"
            aria-controls="chat-sidebar"
            aria-expanded={desktopExpanded}
            aria-label={desktopExpanded ? "Collapse sidebar" : "Expand sidebar"}
            onClick={() => setDesktopExpanded((expanded) => !expanded)}
            className="hidden rounded hover:bg-bgsec min-[580px]:block"
          >
            {desktopExpanded ? <PanelLeftClose size={22} /> : <PanelLeftOpen size={22} />}
          </button>
          <button
            type="button"
            aria-controls="chat-sidebar"
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? "Close sidebar" : "Open sidebar"}
            onClick={() => setMobileOpen((open) => !open)}
            className="rounded hover:bg-bgsec min-[580px]:hidden"
          >
            {mobileOpen ? <PanelLeftClose size={22} /> : <PanelLeftOpen size={22} />}
          </button>
        </div>
        <button
          type="button"
          aria-label="New chat"
          onClick={() => {
            dispatch(startNewChat());
            setMobileOpen(false);
            router.push("/");
          }}
          id={`sidebar/new_chat`}
          className="flex shrink-0 cursor-pointer items-center gap-2 rounded-lg p-2 hover:bg-bgsec/90"
        >
          <PenSquare size={18} strokeWidth={1.5} />
          <span className={`font-thin text-sm ${expandedText}`}>New Chat</span>
        </button>
        {/* 2nd part - new chat and other features */}
        <div className="flex h-full flex-col justify-between">
          <div className="flex h-30 grow flex-col overflow-y-auto scrollbar-thin">
            <div className="flex flex-col gap-0.5 p-1">
              {[
                {
                  label: "Library",
                  icon: LibraryBig,
                  login: true,
                  onclick: () => {},
                },
                {
                  label: "Projects",
                  icon: FolderClosed,
                  login: true,
                  onclick: () => {},
                },
                {
                  label: "Search chats",
                  icon: Search,
                  login: false,
                  onclick: () => {},
                },
                {
                  label: "Images",
                  icon: Images,
                  login: false,
                  onclick: () => {},
                },
                {
                  label: "Deep research",
                  icon: Telescope,
                  login: false,
                  onclick: () => {},
                },
                {
                  label: "Plugins",
                  icon: AtSign,
                  login: "both",
                  onclick: () => {},
                },
              ].map((item, i) => {
                const lgst = loginStatus == "authenticated";
                if (
                  item.login == "both" ||
                  item.login.toString() == lgst.toString()
                ) {
                  return (
                    <div
                      onClick={item.onclick}
                      key={`sidebar/vert/1/${i}`}
                      className={`flex rounded-lg items-center p-2 gap-2 cursor-pointer hover:bg-bgsec/90 active:bg-bgsec/90`}
                    >
                      <item.icon size={18} strokeWidth={1.5} />
                      <p className={`font-thin text-sm ${expandedText}`}>{item.label}</p>
                    </div>
                  );
                }
              })}
            </div>
            {loginStatus === "authenticated" && (
              <div className={`relative flex-col overflow-hidden ${expandedPanel}`}>
                {recentChatLoading && <HorizontalBar />}
                {/* pinned */}
                <Pinned />
                {/* Recent */}
                <Recent />
              </div>
            )}
          </div>
          {/*3rd part - pricing, setting and help navigation */}
          <div className="flex flex-col">
            {signedOut && (
              <div
                className={`p-1 flex flex-col gap-0.5 border-t border-border`}
              >
                {[
                  { label: "See plans and pricing", icon: Hexagon },
                  { label: "Settings", icon: Settings },
                  { label: "Help", icon: HelpingHand },
                ].map((item, i) => (
                  <div
                    key={`sidebar/vert/2/${i}`}
                    className={`flex rounded-lg items-center p-2 gap-2 cursor-pointer hover:bg-bgsec/90 active:bg-bgsec/90`}
                  >
                    <item.icon size={18} strokeWidth={1.5} />
                    <p className={`font-thin text-sm ${expandedText}`}>{item.label}</p>
                  </div>
                ))}
              </div>
            )}
            {loginStatus === "authenticated" && userInfo ? (
              <div className="flex flex-wrap items-center justify-between gap-2 p-1">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-orange-500 text-[10px]">
                    {userInfo.pic ? (
                      <img src={userInfo.pic} alt="" className="size-full object-cover" />
                    ) : (
                      <b>{userInfo.firstName?.[0]}{userInfo.lastName?.[0]}</b>
                    )}
                  </div>
                  <div className={`min-w-0 ${expandedText}`}>
                    <small className="block truncate">{userInfo.firstName} {userInfo.lastName}</small>
                    <small className="block text-txpri/80">Free</small>
                  </div>
                </div>
                {signOutButton}
              </div>
            ) : signedOut && (
              <div className={`flex-col gap-2 border-t border-border p-4 ${expandedPanel}`}>
                <p className="text-sm font-medium">Get responses tailored to you</p>
                <p className="text-sm font-thin text-txpri/80">
                  Log in to get answers based on saved chats, plus create images and upload files.
                </p>
                <button
                  type="button"
                  className="cursor-pointer rounded-full border border-borderhl bg-bgsec px-4 py-3 text-sm font-medium"
                  onClick={() => {
                    setMobileOpen(false);
                    dispatch(loginSwitch(true));
                  }}
                >
                  Log in
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    </aside>
  );
}
