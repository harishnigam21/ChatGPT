"use client";
import {
  AtSign,
  FolderClosed,
  HelpingHand,
  Hexagon,
  Images,
  LibraryBig,
  PanelLeftClose,
  PanelLeftOpen,
  PenSquare,
  Search,
  Settings,
  LogOut,
  Telescope,
} from "lucide-react";
import { VscLayoutSidebarLeftOff } from "react-icons/vsc";

import LogoDark from "../assets/svg/LogoDark";
import { useEffect, useState } from "react";
import { useAppDispatch, useAppSelector } from "../redux/store";
import { loginSwitch } from "../redux/slices/Popup";
import { startNewChat } from "../redux/slices/Chat";
import { useRouter } from "next/navigation";
import { signOut } from "firebase/auth";
import toast from "react-hot-toast";
import { auth } from "@/utils/firebase";
import { signOutEventKey } from "../redux/provider";
import Recent from "./Recent";
import Pinned from "./Pinned";
import HorizontalBar from "./HorizontalBar";

export default function SideBar() {
  const [signingOut, setSigningOut] = useState(false);
  const [barStatus, setBarStatus] = useState<boolean>(true);
  const { userInfo, loginStatus } = useAppSelector((store) => store.user);
  const { recentChatLoading } = useAppSelector((store) => store.loadings);
  const { screenSize } = useAppSelector((store) => store.layout);
  const [logoHover, setLogoHover] = useState<boolean>(false);
  const dispatch = useAppDispatch();
  const router = useRouter();
  useEffect(() => {
    if (screenSize.width < 580) {
      setBarStatus(false);
    } else {
      setBarStatus(true);
    }
  }, [screenSize]);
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
      await signOut(auth);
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
      className="flex items-center gap-2 rounded-lg p-2 text-sm hover:bg-bgsec disabled:opacity-50"
    >
      <LogOut size={18} aria-hidden="true" />
      {barStatus && (signingOut ? "Signing out…" : "Sign out")}
    </button>
  );

  return (
    <section
      className={`flex flex-col ${barStatus ? "w-65" : "min-w-fit"} max-h-full ${screenSize.width < 580 && barStatus && "fixed left-0 top-0 h-full "} overflow-hidden bg-bgpri scrollbar-thin scrollbar-thumb-borderhl border-r border-border transition-all py-1 px-1`}
    >
      {/*1st part - logo and side toggle */}
      <div className="flex flex-nowrap items-center justify-between p-2 mb-2">
        <div
          onMouseOver={() => setLogoHover(true)}
          onMouseOut={() => setLogoHover(false)}
          className={`grow flex ${!barStatus && "justify-center"}`}
        >
          {logoHover && !barStatus ? (
            <div
              className="size-6 cursor-w-resize flex items-center justify-center hover:bg-bgsec active:bg-bgsec transition-all rounded-md"
              onClick={() => setBarStatus(true)}
            >
              <VscLayoutSidebarLeftOff size={18} className="scale-x-115" />
            </div>
          ) : (
            <div className="size-6 cursor-pointer self-start">
              <LogoDark />
            </div>
          )}
        </div>
        {barStatus && (
          <div className="cursor-w-resize" onClick={() => setBarStatus(false)}>
            <VscLayoutSidebarLeftOff size={18} className="scale-x-115" />
          </div>
        )}
      </div>
      <div
        onClick={() => {
          dispatch(startNewChat());
          router.push("/");
        }}
        id={`sidebar/new_chat`}
        className={`flex rounded-lg items-center ${!barStatus && "justify-center"} p-2 pl-3 gap-2 cursor-pointer hover:bg-bgsec/90 active:bg-bgsec/90`}
      >
        <PenSquare size={18} strokeWidth={1.5} />
        {barStatus && <p className="font-thin text-sm">New Chat</p>}
      </div>
      {/* 2nd part - new chat and other features */}
      <div className="flex h-full flex-col justify-between">
        <div className="flex h-30 grow flex-col overflow-y-auto scrollbar-thin">
          <div className={`p-1 ${barStatus && "pl-1"} flex flex-col gap-0.5`}>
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
                    className={`flex rounded-lg items-center ${!barStatus && "justify-center"} p-2 gap-2 cursor-pointer hover:bg-bgsec/90 active:bg-bgsec/90`}
                  >
                    <item.icon size={18} strokeWidth={1.5} />
                    {barStatus && (
                      <p className="font-thin text-sm">{item.label}</p>
                    )}
                  </div>
                );
              }
            })}
          </div>
          {loginStatus == "authenticated" && barStatus && (
            <div className="relative flex flex-col overflow-hidden">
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
          {loginStatus !== "authenticated" && (
            <div
              className={`p-1 ${barStatus && "pl-3"} flex flex-col gap-0.5 border-t border-border`}
            >
              {[
                { label: "See plans and pricing", icon: Hexagon },
                { label: "Settings", icon: Settings },
                { label: "Help", icon: HelpingHand },
              ].map((item, i) => (
                <div
                  key={`sidebar/vert/2/${i}`}
                  className={`flex rounded-lg items-center ${!barStatus && "justify-center"} p-2 gap-2 cursor-pointer hover:bg-bgsec/90 active:bg-bgsec/90`}
                >
                  <item.icon size={18} strokeWidth={1.5} />
                  {barStatus && (
                    <p className="font-thin text-sm">{item.label}</p>
                  )}
                </div>
              ))}
            </div>
          )}
          {/* toggle portion between login user and non login user
                login button for non login user
                There name and pic if user logged in
        */}
          {/* if not loginned */}
          {barStatus ? (
            <div>
              {loginStatus == "authenticated" && userInfo ? (
                <div className="p-2 flex justify-between items-center gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 aspect-square text-[10px] font-thin rounded-full flex items-center justify-center bg-orange-500 overflow-hidden">
                      {userInfo.pic ? (
                        <img
                          src={userInfo.pic}
                          alt="user pic"
                          className="object-cover w-full h-full"
                        />
                      ) : (
                        <b>
                          {userInfo?.firstName[0]}
                          {userInfo?.lastName[0]}
                        </b>
                      )}
                    </div>
                    <div className="flex flex-col justify-between">
                      <small className="break-all line-clamp-1">
                        {userInfo?.firstName} {userInfo?.lastName}
                      </small>
                      {/* TODO: later sync with your plan */}
                      <small className="text-txpri/80">Free</small>
                    </div>
                  </div>
                  {signOutButton}
                </div>
              ) : (
                <div className="p-4 flex flex-col gap-2 border-t border-border">
                  <p className="text-sm font-medium">
                    Get responses tailored to you
                  </p>
                  <p className="text-sm font-thin text-txpri/80">
                    Log in to get answers based on saved chats, plus create
                    images and upload files.
                  </p>
                  <button
                    className="py-3 px-4 rounded-full bg-bgsec border border-borderhl text-sm font-medium cursor-pointer"
                    onClick={() => dispatch(loginSwitch(true))}
                  >
                    Log in
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div>
              {loginStatus === "authenticated" && signOutButton}
              {loginStatus == "authenticated" && userInfo && (
                <div className="w-6 h-6 aspect-square text-[10px] font-thin rounded-full flex items-center justify-center bg-orange-500 overflow-hidden">
                  {userInfo.pic ? (
                    <img
                      src={userInfo.pic}
                      alt="user pic"
                      className="object-cover w-full h-full"
                    />
                  ) : (
                    <b>
                      {userInfo?.firstName[0]}
                      {userInfo?.lastName[0]}
                    </b>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
