import { cache } from "react";
import type { Metadata } from "next";
import { serverFetch } from "@/utils/serverApi";
import type { Data } from "@/types/data";
import type { Chat } from "@/app/redux/slices/Chat";
import ChatShell from "@/app/components/ChatShell";

const loadChat = cache(async (route: string, messageId?: string) => {
  const id = route.replace(/^c=/i, "");
  if (!/^[0-9a-f]{24}$/i.test(id)) return { status: 404, data: null };
  return serverFetch<Data<Chat>>(`api/chat/${id}${messageId ? `?around=${messageId}` : ""}`, "GET");
});

type Props = {
  params: Promise<{ chatId: string }>;
  searchParams: Promise<{ message?: string | string[] }>;
};

function messageTarget(message: string | string[] | undefined) {
  return typeof message === "string" && /^[0-9a-f]{24}$/i.test(message) ? message.toLowerCase() : undefined;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const result = await loadChat((await params).chatId, messageTarget((await searchParams).message));
  return { title: result.data?.data?.title ?? `Chat | ${process.env.NEXT_PUBLIC_PROJECT_NAME}` };
}

export default async function ChatPage({ params, searchParams }: Props) {
  const { chatId } = await params;
  const { message } = await searchParams;
  const target = messageTarget(message);
  const { status, data } = await loadChat(chatId, target);
  return <ChatShell chat={data?.data ?? null} status={status} routeId={chatId.replace(/^c=/i, "").toLowerCase()} messageId={target} />;
}
