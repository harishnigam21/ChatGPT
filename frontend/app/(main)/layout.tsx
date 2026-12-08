import { cookies, headers } from "next/headers";
import { Suspense } from "react";
import { serverFetch } from "@/utils/serverApi";
import ChatArea from "../components/ChatArea";
import LoginPopup from "../components/LoginPopup";
import SideBar from "../components/SideBar";
import SessionSkeleton from "../components/SessionSkeleton";
import { ReduxProvider, type SessionSnapshot } from "../redux/provider";
import type { Data } from "@/types/data";
import type { User } from "../redux/slices/User";

async function loadSession(): Promise<SessionSnapshot> {
  const cookieStore = await cookies();
  const hasAccess = Boolean(cookieStore.get("actk")?.value);
  const hasRefresh = Boolean(cookieStore.get("jwt")?.value);
  if (!hasAccess && !hasRefresh) {
    return { status: "unauthenticated", user: null, history: null };
  }

  const profile = await serverFetch<Data<User>>("api/auth/user", "GET");
  const user = profile.data?.data;
  if (!user) {
    const refreshFailed = (await headers()).get("x-app-refresh-unavailable") === "1";
    const expired = [401, 403].includes(profile.status) && !refreshFailed;
    return { status: expired ? "expired" : "unavailable", user: null, history: null };
  }

  const history = await serverFetch<Data<NonNullable<SessionSnapshot["history"]>>>(
    "api/chat/recent",
    "GET",
  );
  if (history.status === 401) {
    return { status: "expired", user: null, history: null };
  }
  return { status: "authenticated", user, history: history.data?.data ?? null };
}

async function SessionLayout({ children }: { children: React.ReactNode }) {
  const snapshot = await loadSession();

  return (
    <ReduxProvider snapshot={snapshot}>
      <article className="relative w-full h-screen overflow-hidden text-txpri">
        <section className="flex flex-nowrap w-full h-full">
          <SideBar />
          <ChatArea children={children} />
        </section>
        <LoginPopup />
      </article>
    </ReduxProvider>
  );
}

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<SessionSkeleton />}>
      <SessionLayout>{children}</SessionLayout>
    </Suspense>
  );
}
