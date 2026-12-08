import { cookies, headers } from "next/headers";
import { Suspense } from "react";
import { serverFetch } from "@/utils/serverApi";
import ChatArea from "../components/ChatArea";
import LoginPopup from "../components/LoginPopup";
import SideBar from "../components/SideBar";
import SidebarHistory, { type HistoryPage } from "../components/SidebarHistory";
import SessionSkeleton from "../components/SessionSkeleton";
import { ReduxProvider, type SessionSnapshot } from "../redux/provider";
import type { Data } from "@/types/data";
import type { User } from "../redux/slices/User";

async function loadSession(hasSession: boolean): Promise<SessionSnapshot> {
  if (!hasSession) {
    return { status: "unauthenticated", user: null, history: null };
  }

  const profile = await serverFetch<Data<User>>("api/auth/user", "GET");
  const user = profile.data?.data;
  if (!user) {
    const refreshFailed = (await headers()).get("x-app-refresh-unavailable") === "1";
    const expired = [401, 403].includes(profile.status) && !refreshFailed;
    return { status: expired ? "expired" : "unavailable", user: null, history: null };
  }

  return { status: "authenticated", user, history: null };
}

async function History({ result }: { result: Promise<{ data: Data<HistoryPage> | null }> }) {
  return <SidebarHistory initial={(await result).data?.data ?? null} />;
}

async function SessionLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const hasSession = Boolean(cookieStore.get("actk")?.value || cookieStore.get("jwt")?.value);
  const history = hasSession ? serverFetch<Data<HistoryPage>>("api/chat/recent", "GET") : null;
  const snapshot = await loadSession(hasSession);

  return (
    <ReduxProvider snapshot={snapshot}>
      <article className="relative w-full h-screen overflow-hidden text-txpri">
        <section className="flex flex-nowrap w-full h-full">
          <SideBar>
            {snapshot.status === "authenticated" && history && (
              <Suspense fallback={
                <div role="status" aria-label="Loading chat history" className="space-y-4 p-3 motion-safe:animate-pulse">
                  {[0, 1, 2, 3].map((row) => <div key={row} className="h-3 w-4/5 rounded bg-white/10" />)}
                </div>
              }>
                <History result={history} />
              </Suspense>
            )}
          </SideBar>
          <ChatArea>{children}</ChatArea>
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
