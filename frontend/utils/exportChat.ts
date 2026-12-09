import type { Chat } from "@/app/redux/slices/Chat";

type TranscriptPage = Pick<Chat, "title" | "messages" | "nextCursor">;

export async function exportChatMarkdown(loadPage: (before?: string) => Promise<TranscriptPage>) {
  const firstPage = await loadPage();
  const pages = [firstPage.messages];
  const seen = new Set<string>();
  let cursor = firstPage.nextCursor;
  while (cursor) {
    if (seen.has(cursor)) throw new Error("Could not retrieve the complete conversation.");
    seen.add(cursor);
    const page = await loadPage(cursor);
    pages.push(page.messages);
    cursor = page.nextCursor;
  }

  const title = firstPage.title.replace(/[\r\n]+/g, " ").trim() || "Untitled chat";
  const heading = title.replace(/[\\`*_{}\[\]<>#]/g, "\\$&");
  const sections = pages.reverse().flatMap((messages) => messages.map((message) => {
    const attachments = (message.images ?? []).flatMap((image) => {
      try {
        const url = new URL(image);
        return url.protocol === "https:" || url.protocol === "http:"
          ? [`[Image attachment](<${url.href}>)`]
          : [];
      } catch {
        return [];
      }
    });
    const documents = (message.attachments ?? []).map((attachment) =>
      `[${attachment.kind === "image" ? "Image" : "Document"} attachment: ${attachment.name}]${attachment.pageCount ? ` (${attachment.pageCount} pages)` : ""}`,
    );
    const sources = (message.sources ?? []).flatMap((source) => {
      try {
        const url = new URL(source.url);
        return url.protocol === "https:" || url.protocol === "http:"
          ? [`[${source.title || url.hostname}](<${url.href}>)`]
          : [];
      } catch {
        return [];
      }
    });
    return [`## ${message.role === "ai" ? "Assistant" : "You"}`, message.content, ...attachments, ...documents,
      ...(sources.length ? ["### Sources", ...sources] : [])].join("\n\n");
  }));

  const filename = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").slice(0, 80).replace(/[. ]+$/, "");
  return {
    filename: `chat-${filename || "untitled"}.md`,
    markdown: [`# ${heading}`, ...sections].join("\n\n") + "\n",
  };
}
