"use client";

import dynamic from "next/dynamic";
import { isValidElement, memo, useEffect, useRef, useState, type ReactNode } from "react";
import { ExternalLink, Globe2, Pencil, RotateCcw } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ChatAttachment, ChatSource, Message as ChatMessage } from "../redux/slices/Chat";
import ImagePreview from "./ImagePreview";
import CopyButton from "./CopyButton";
import ShareButton from "./ShareButton";
import { useCopyLongPress } from "@/hooks/useCopyLongPress";

const CodeBlock = dynamic(() => import("./CodeBlock"), { loading: () =>
  <div role="status" aria-label="Loading code formatting" className="my-2 h-12 rounded bg-bgsec motion-safe:animate-pulse" />,
});

function renderedMessageText(body: HTMLDivElement | null) {
  if (!body) return "";
  const copy = body.cloneNode(true) as HTMLDivElement;
  copy.querySelectorAll<HTMLElement>("[data-copy-code]").forEach((block) => {
    const pre = document.createElement("pre");
    pre.textContent = block.dataset.copyCode ?? "";
    block.replaceWith(pre);
  });
  copy.querySelectorAll("img").forEach((image) => image.replaceWith(image.alt));
  copy.setAttribute("aria-hidden", "true");
  Object.assign(copy.style, { position: "fixed", left: "-10000px", top: "0", width: "max-content", opacity: "0", pointerEvents: "none" });
  document.body.append(copy);
  try {
    return copy.innerText.trim();
  } finally {
    copy.remove();
  }
}

function CopyableCode({ language, code }: { language?: string; code: string }) {
  const { revealed, handlers } = useCopyLongPress();
  return (
    <div data-copy-code={code} data-copy-target data-copy-revealed={revealed} {...handlers}
      className="copy-target max-w-full overflow-hidden rounded-xl border border-border bg-bgsec">
      <div className="copy-tools flex items-center justify-between gap-2 border-b border-border px-3 py-1">
        <span className="min-w-0 truncate text-xs text-txsec">{language ?? "Code"}</span>
        <CopyButton text={code} label="Copy code" />
      </div>
      {language
        ? <CodeBlock language={language} code={code} />
        : <pre className="app-scrollbar overflow-x-auto p-3"><code>{code}</code></pre>}
    </div>
  );
}

function sourceHost(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function SourceList({ sources }: { sources: ChatSource[] }) {
  if (!sources.length) return null;
  return (
    <section aria-label="Sources" className="mt-4 border-t border-border/70 pt-3">
      <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-txsec">
        <Globe2 size={13} aria-hidden="true" />Sources
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {sources.map((source, index) => (
          <a key={`${source.url}-${source.title}-${index}`} href={source.url} target="_blank" rel="noopener noreferrer"
            className="group min-w-0 rounded-xl border border-border bg-bgsec/45 px-3 py-2.5 transition-colors hover:border-borderhl hover:bg-bgsec">
            <div className="flex items-start gap-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-txpri">{source.title}</span>
                <span className="mt-0.5 block truncate text-xs text-txsec">{sourceHost(source.url)}</span>
              </span>
              <ExternalLink size={14} className="mt-0.5 shrink-0 text-txsec transition-colors group-hover:text-txpri" aria-hidden="true" />
            </div>
            {source.snippet && <span className="mt-2 block max-h-10 overflow-hidden text-xs leading-5 text-txsec">{source.snippet}</span>}
          </a>
        ))}
      </div>
    </section>
  );
}

function AttachmentList({ chatId, attachments }: { chatId: string; attachments: ChatAttachment[] }) {
  if (!attachments.length) return null;
  return <div className="mb-3 flex flex-wrap gap-2" aria-label="Attachments">
    {attachments.map((attachment) => attachment.kind === "image"
      ? <AttachmentImage key={attachment.attachmentId} chatId={chatId} attachment={attachment} />
      : <span key={attachment.attachmentId}
        className="inline-flex max-w-full items-center gap-2 rounded-xl border border-border bg-bgsec/60 px-3 py-2 text-xs text-txsec">
        <span className="grid size-6 shrink-0 place-items-center rounded-md bg-bgpri text-txpri"><PaperclipIcon mimeType={attachment.mimeType} /></span>
        <span className="min-w-0"><span className="block max-w-56 truncate text-txpri">{attachment.name}</span>
          <span>{attachment.pageCount ? `${attachment.pageCount} pages` : "Document"}</span></span>
      </span>)}
  </div>;
}

function AttachmentImage({ chatId, attachment }: { chatId: string; attachment: ChatAttachment }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!chatId) return;
    const controller = new AbortController();
    void fetch(`/api/chat/${chatId}/attachments/${attachment.attachmentId}/url`, {
      headers: { "X-Session-Request": "1" }, credentials: "include", signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) return;
      const result = await response.json() as { data?: { url?: string } };
      if (typeof result.data?.url === "string") setUrl(result.data.url);
    }).catch(() => undefined);
    return () => controller.abort();
  }, [attachment.attachmentId, chatId]);
  return <span className="flex w-44 flex-col gap-1 rounded-xl border border-border bg-bgsec/60 p-1.5">
    {url ? <ImagePreview src={url} alt={attachment.name} className="aspect-video rounded-lg" />
      : <span aria-label="Loading image attachment" role="status" className="aspect-video rounded-lg bg-white/10 motion-safe:animate-pulse" />}
    <span className="truncate px-1 text-xs text-txsec">{attachment.name}</span>
  </span>;
}

function PaperclipIcon({ mimeType }: { mimeType: string }) {
  return <span aria-hidden="true" className="text-[9px] font-semibold">{mimeType === "application/pdf" ? "PDF" : "TXT"}</span>;
}

export default memo(function Message({ msg, regeneratePrompt, regenerateAttachmentIds = [] }: { msg: ChatMessage; regeneratePrompt?: string; regenerateAttachmentIds?: string[] }) {
  const [preview, setPreview] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const { revealed, handlers } = useCopyLongPress();
  const images = msg.images ?? [];
  const sources = msg.sources ?? [];
  const assistant = msg.role === "ai";
  const copyText = () => renderedMessageText(body.current);
  function editMessage() {
    window.dispatchEvent(new CustomEvent("chat-edit", { detail: msg.content }));
  }
  function regenerateMessage() {
    if (msg.role !== "ai" || !msg.requestId || !regeneratePrompt) return;
    window.dispatchEvent(new CustomEvent("chat-regenerate", {
      detail: { chatId: msg.chatId, requestId: msg.requestId, prompt: regeneratePrompt, attachmentIds: regenerateAttachmentIds },
    }));
  }
  return (
    <div data-chat-message data-copy-target data-copy-revealed={revealed} {...handlers}
      className={`copy-target wrap-break-word ${assistant ? "max-w-full self-start" : "max-w-[90%] self-end"}`}>
      <div className={assistant
        ? "rounded-2xl px-3 py-3 leading-6 transition-colors hover:bg-bgsec/40 active:bg-bgsec/40 sm:px-5"
        : "w-fit max-w-full rounded-3xl bg-pri px-5 py-3 leading-6"}>
        {!assistant && <AttachmentList chatId={msg.chatId} attachments={msg.attachments ?? []} />}
        {images.length > 0 && <div className="mb-3 flex flex-wrap gap-2">
          {images.map((src, index) => <button key={`${src}-${index}`} type="button" aria-label={`Open attachment ${index + 1}`}
            onClick={() => { setPreview(src); dialog.current?.showModal(); }}>
            <ImagePreview src={src} alt="" className="size-28 rounded-lg" />
          </button>)}
        </div>}
        <div ref={body} className="space-y-3">
          <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
            pre({ children }) {
              if (!isValidElement<{ className?: string; children?: ReactNode }>(children) ||
                  typeof children.props.children !== "string") {
                return <pre className="app-scrollbar max-w-full overflow-x-auto">{children}</pre>;
              }
              const language = /(?:^|\s)language-([^\s]+)/.exec(children.props.className ?? "")?.[1];
              const code = children.props.children.replace(/\n$/, "");
              return <CopyableCode language={language} code={code} />;
            },
            code({ children }) {
              return <code className="rounded bg-bgsec p-1">{children}</code>;
            },
            a: ({ children, href }) => <a href={href} target="_blank" rel="noopener noreferrer" className="underline">{children}</a>,
            ul: ({ children }) => <ul className="ml-5 list-disc">{children}</ul>,
            ol: ({ children }) => <ol className="ml-5 list-decimal">{children}</ol>,
            h1: ({ children }) => <h1 className="text-2xl font-semibold">{children}</h1>,
            h2: ({ children }) => <h2 className="text-xl font-semibold">{children}</h2>,
            h3: ({ children }) => <h3 className="text-lg font-semibold">{children}</h3>,
            table: ({ children }) => <div className="app-scrollbar overflow-x-auto"><table className="w-full [&_td]:border [&_td]:border-border [&_td]:p-2 [&_th]:border [&_th]:border-border [&_th]:p-2">{children}</table></div>,
            img: ({ src, alt }) => typeof src === "string" ? <ImagePreview src={src} alt={alt ?? ""} className="my-2 aspect-video max-w-md rounded-lg" /> : null,
          }}>{msg.content}</ReactMarkdown>
        </div>
        {assistant && <SourceList sources={sources} />}
      </div>
      {msg.content && (
        <div className={`copy-tools mt-1 flex gap-0.5 ${assistant ? "justify-start" : "justify-end"}`}>
          <CopyButton text={copyText} label={assistant ? "Copy reply" : "Copy message"} />
          {assistant && msg.requestId && regeneratePrompt && <span className="copy-action inline-flex shrink-0">
            <button type="button" onClick={regenerateMessage} aria-label="Regenerate response"
              className="grid size-6 place-items-center rounded-full text-txsec transition-colors hover:bg-bgsec hover:text-txpri focus-visible:outline-2 focus-visible:outline-borderhl">
              <RotateCcw size={16} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </span>}
          {!assistant && <>
            <ShareButton text={copyText} />
            <span className="copy-action inline-flex shrink-0">
              <button type="button" onClick={editMessage} aria-label="Edit message"
                className="grid size-6 place-items-center rounded-full text-txsec transition-colors hover:bg-bgsec hover:text-txpri focus-visible:outline-2 focus-visible:outline-borderhl">
                <Pencil size={14} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </span>
          </>}
        </div>
      )}
      <dialog ref={dialog} onClose={() => setPreview(null)} aria-label="Attachment preview"
        className="m-auto w-full max-w-3xl rounded-xl bg-bgpri p-4 text-txpri backdrop:bg-black/75">
        <button type="button" onClick={() => dialog.current?.close()} className="mb-2 rounded border border-border px-2 py-1">Close preview</button>
        {preview && <ImagePreview key={preview} src={preview} alt="Chat attachment" className="aspect-video max-h-[75vh] rounded-lg [&_img]:object-contain" eager />}
      </dialog>
    </div>
  );
});
