"use client";

import dynamic from "next/dynamic";
import {
  isValidElement,
  memo,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Globe2,
  ImageIcon,
  LoaderCircle,
  Paperclip,
  Pencil,
  RotateCcw,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Data } from "@/types/data";
import useApi from "@/hooks/useApi";
import { useAppDispatch } from "../redux/store";
import { replaceTurnVariant } from "../redux/slices/Chat";
import type {
  ChatAttachment,
  ChatSource,
  Message as ChatMessage,
} from "../redux/slices/Chat";
import ImagePreview from "./ImagePreview";
import CopyButton from "./CopyButton";
import ShareButton from "./ShareButton";
import { useCopyLongPress } from "@/hooks/useCopyLongPress";

const CodeBlock = dynamic(() => import("./CodeBlock"), {
  loading: () => (
    <div
      role="status"
      aria-label="Loading code formatting"
      className="my-2 h-12 rounded bg-bgsec animate-pulse"
    />
  ),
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
  Object.assign(copy.style, {
    position: "fixed",
    left: "-10000px",
    top: "0",
    width: "max-content",
    opacity: "0",
    pointerEvents: "none",
  });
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
    <div
      data-copy-code={code}
      data-copy-target
      data-copy-revealed={revealed}
      {...handlers}
      className="copy-target max-w-full overflow-hidden rounded-xl border border-border bg-bgsec"
    >
      <div className="copy-tools flex items-center justify-between gap-2 border-b border-border px-3 py-1">
        <span className="min-w-0 truncate text-xs text-txsec">
          {language ?? "Code"}
        </span>
        <CopyButton text={code} label="Copy code" />
      </div>
      {language ? (
        <CodeBlock language={language} code={code} />
      ) : (
        <pre className="app-scrollbar overflow-x-auto p-3">
          <code>{code}</code>
        </pre>
      )}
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
    <section
      aria-label="Sources"
      className="mt-4 border-t border-border/70 pt-3"
    >
      <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-txsec">
        <Globe2 size={13} aria-hidden="true" />
        Sources
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {sources.map((source, index) => (
          <a
            key={`${source.url}-${source.title}-${index}`}
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group min-w-0 rounded-xl border border-border bg-bgsec/45 px-3 py-2.5 transition-colors hover:border-borderhl hover:bg-bgsec"
          >
            <div className="flex items-start gap-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-txpri">
                  {source.title}
                </span>
                <span className="mt-0.5 block truncate text-xs text-txsec">
                  {sourceHost(source.url)}
                </span>
              </span>
              <ExternalLink
                size={14}
                className="mt-0.5 shrink-0 text-txsec transition-colors group-hover:text-txpri"
                aria-hidden="true"
              />
            </div>
            {source.snippet && (
              <span className="mt-2 block max-h-10 overflow-hidden text-xs leading-5 text-txsec">
                {source.snippet}
              </span>
            )}
          </a>
        ))}
      </div>
    </section>
  );
}

function attachmentSize(bytes: number | undefined) {
  if (typeof bytes !== "number" || !Number.isFinite(bytes)) return "File";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function AttachmentList({
  chatId,
  attachments,
  onPreview,
  flushImages = false,
}: {
  chatId: string;
  attachments: ChatAttachment[];
  onPreview: (url: string) => void;
  flushImages?: boolean;
}) {
  if (!attachments.length) return null;
  return (
    <div
      className={`flex flex-wrap ${flushImages ? "mb-0 gap-1" : "mb-3 gap-2"}`}
      aria-label={`${attachments.length} attachment${attachments.length === 1 ? "" : "s"}`}
    >
      {attachments.map((attachment) =>
        attachment.kind === "image" ? (
          <AttachmentImage
            key={attachment.attachmentId}
            chatId={chatId}
            attachment={attachment}
            onPreview={onPreview}
            flush={flushImages}
          />
        ) : (
          <span
            key={attachment.attachmentId}
            className="inline-flex max-w-full items-center gap-2 rounded-xl border border-borderhl/60 bg-bgtri/60 px-3 py-2 text-xs text-txsec"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-bgsec text-txpri">
              <PaperclipIcon mimeType={attachment.mimeType} />
            </span>
            <span className="min-w-0">
              <span className="block max-w-56 truncate text-txpri">
                {attachment.name}
              </span>
              <span>
                {attachment.pageCount
                  ? `${attachment.pageCount} pages`
                  : "Document"}{" "}
                · {attachmentSize(attachment.size)}
              </span>
            </span>
          </span>
        ),
      )}
    </div>
  );
}

function AttachmentImage({
  chatId,
  attachment,
  onPreview,
  flush = false,
}: {
  chatId: string;
  attachment: ChatAttachment;
  onPreview: (url: string) => void;
  flush?: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!chatId) return;
    const controller = new AbortController();
    void fetch(
      `/api/chat/${chatId}/attachments/${attachment.attachmentId}/url`,
      {
        headers: { "X-Session-Request": "1" },
        credentials: "include",
        signal: controller.signal,
      },
    )
      .then(async (response) => {
        if (!response.ok) return;
        const result = (await response.json()) as { data?: { url?: string } };
        if (typeof result.data?.url === "string") setUrl(result.data.url);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [attachment.attachmentId, chatId]);
  return (
    <button
      type="button"
      disabled={!url}
      onClick={() => {
        if (url) onPreview(url);
      }}
      aria-label={`Open ${attachment.name}`}
      className={`group flex w-52 flex-col text-left transition-colors disabled:cursor-wait ${
        flush
          ? "gap-0 rounded-none border-0 bg-transparent p-0"
          : "gap-1 rounded-xl border border-borderhl/60 bg-bgtri/60 p-1.5 hover:border-borderhl"
      }`}
    >
      {url ? (
        <ImagePreview
          src={url}
          alt={attachment.name}
          className={`aspect-4/3 ${flush ? "rounded-none" : "rounded-lg"}`}
        />
      ) : (
        <span
          aria-label="Loading image attachment"
          role="status"
          className={`aspect-4/3 bg-current opacity-10 animate-pulse ${flush ? "rounded-none" : "rounded-lg"}`}
        />
      )}
      <span className="flex items-center gap-1 truncate px-1 py-1 text-xs text-txsec">
        <ImageIcon size={12} aria-hidden="true" />
        <span className="truncate">{attachment.name}</span>
      </span>
    </button>
  );
}

function PaperclipIcon({ mimeType }: { mimeType: string }) {
  if (mimeType === "application/pdf")
    return (
      <span aria-hidden="true" className="text-[9px] font-semibold">
        PDF
      </span>
    );
  if (mimeType.startsWith("text/") || mimeType === "application/json")
    return <FileText size={16} aria-hidden="true" />;
  return <Paperclip size={16} aria-hidden="true" />;
}

export default memo(function Message({
  msg,
  regeneratePrompt,
  regenerateAttachmentIds = [],
  highlighted = false,
  readOnly = false,
}: {
  msg: ChatMessage;
  regeneratePrompt?: string;
  regenerateAttachmentIds?: string[];
  highlighted?: boolean;
  readOnly?: boolean;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const { revealed, handlers } = useCopyLongPress();
  const dispatch = useAppDispatch();
  const { loading: variantLoading, sendRequest } = useApi<Data<ChatMessage>>();
  const images = msg.images ?? [];
  const attachments = msg.attachments ?? [];
  const sources = msg.sources ?? [];
  const assistant = msg.role === "ai";
  const variantIndex = msg.variantIndex ?? msg.variant ?? 0;
  const variantCount = msg.variantCount ?? 1;
  const hasImageAttachment =
    !assistant &&
    (images.length > 0 ||
      attachments.some((attachment) => attachment.kind === "image"));
  const copyText = () => renderedMessageText(body.current);
  function openAttachmentPreview(url: string) {
    setPreview(url);
    dialog.current?.showModal();
  }
  function editMessage() {
    window.dispatchEvent(new CustomEvent("chat-edit", { detail: msg.content }));
  }
  function regenerateMessage() {
    if (msg.role !== "ai" || !msg.requestId || !regeneratePrompt) return;
    window.dispatchEvent(
      new CustomEvent("chat-regenerate", {
        detail: {
          chatId: msg.chatId,
          requestId: msg.requestId,
          prompt: regeneratePrompt,
          attachmentIds: regenerateAttachmentIds,
        },
      }),
    );
  }
  async function selectVariant(nextIndex: number) {
    if (
      !msg.turnId ||
      variantLoading ||
      nextIndex < 0 ||
      nextIndex >= variantCount ||
      nextIndex === variantIndex
    )
      return;
    const result = await sendRequest(
      `api/chat/${msg.chatId}/turn/${msg.turnId}/variant`,
      "PATCH",
      { variant: nextIndex },
    );
    const selected = result.data?.data;
    if (result.success && selected)
      dispatch(
        replaceTurnVariant({
          chatId: msg.chatId,
          turnId: msg.turnId,
          message: selected,
        }),
      );
  }
  return (
    <div
      id={`chat-message-${msg._id}`}
      data-chat-message
      data-copy-target
      data-copy-revealed={revealed}
      {...handlers}
      className={`copy-target wrap-break-word transition-[background-color,box-shadow] duration-500 ${highlighted ? "rounded-2xl bg-bgsec/70 ring-2 ring-pri/80" : ""} ${assistant ? "max-w-full self-start" : "max-w-[90%] self-end"}`}
    >
      <div
        className={
          assistant
            ? "rounded-2xl px-3 py-3 leading-6 transition-colors hover:bg-bgsec/40 active:bg-bgsec/40 sm:px-5"
            : hasImageAttachment
              ? "w-fit max-w-full overflow-hidden rounded-3xl bg-pri leading-6"
              : "w-fit max-w-full rounded-3xl bg-pri px-5 py-3 leading-6"
        }
      >
        {!assistant && (
          <AttachmentList
            chatId={msg.chatId}
            attachments={attachments}
            onPreview={openAttachmentPreview}
            flushImages={hasImageAttachment}
          />
        )}
        {images.length > 0 && (
          <div
            className={`flex flex-wrap gap-1 ${hasImageAttachment ? "mb-0" : "mb-3"}`}
          >
            {images.map((src, index) => (
              <button
                key={`${src}-${index}`}
                type="button"
                aria-label={`${assistant ? "Open generated image" : "Open attachment"} ${index + 1}`}
                onClick={() => {
                  setPreview(src);
                  dialog.current?.showModal();
                }}
              >
                <ImagePreview
                  src={src}
                  alt={assistant ? "Generated image" : ""}
                  className="size-40 rounded-lg sm:size-48"
                />
              </button>
            ))}
          </div>
        )}
        <div
          ref={body}
          className={`space-y-3 ${hasImageAttachment ? "px-5 pb-3 pt-2" : ""}`}
        >
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              pre({ children }) {
                if (
                  !isValidElement<{ className?: string; children?: ReactNode }>(
                    children,
                  ) ||
                  typeof children.props.children !== "string"
                ) {
                  return (
                    <pre className="app-scrollbar max-w-full overflow-x-auto">
                      {children}
                    </pre>
                  );
                }
                const language = /(?:^|\s)language-([^\s]+)/.exec(
                  children.props.className ?? "",
                )?.[1];
                const code = children.props.children.replace(/\n$/, "");
                return <CopyableCode language={language} code={code} />;
              },
              code({ children }) {
                return <code className="rounded bg-bgsec p-1">{children}</code>;
              },
              a: ({ children, href }) => (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  {children}
                </a>
              ),
              ul: ({ children }) => (
                <ul className="ml-5 list-disc">{children}</ul>
              ),
              ol: ({ children }) => (
                <ol className="ml-5 list-decimal">{children}</ol>
              ),
              h1: ({ children }) => (
                <h1 className="text-2xl font-semibold">{children}</h1>
              ),
              h2: ({ children }) => (
                <h2 className="text-xl font-semibold">{children}</h2>
              ),
              h3: ({ children }) => (
                <h3 className="text-lg font-semibold">{children}</h3>
              ),
              table: ({ children }) => (
                <div className="app-scrollbar overflow-x-auto">
                  <table className="w-full [&_td]:border [&_td]:border-border [&_td]:p-2 [&_th]:border [&_th]:border-border [&_th]:p-2">
                    {children}
                  </table>
                </div>
              ),
              img: ({ src, alt }) =>
                typeof src === "string" ? (
                  <ImagePreview
                    src={src}
                    alt={alt ?? ""}
                    className="my-2 aspect-video max-w-md rounded-lg"
                  />
                ) : null,
            }}
          >
            {msg.content}
          </ReactMarkdown>
        </div>
        {assistant && <SourceList sources={sources} />}
      </div>
      {msg.content && (
        <div
          className={`copy-tools mt-1 flex gap-0.5 ${assistant ? "justify-start" : "justify-end"}`}
        >
          <CopyButton
            text={copyText}
            label={assistant ? "Copy reply" : "Copy message"}
          />
          {!readOnly && assistant && variantCount > 1 && msg.turnId && (
            <span className="copy-action inline-flex shrink-0 items-center gap-0.5 text-xs text-txsec">
              <button
                type="button"
                disabled={variantLoading || variantIndex <= 0}
                onClick={() => void selectVariant(variantIndex - 1)}
                aria-label="Show previous response version"
                className="grid size-6 place-items-center rounded-full hover:bg-bgsec hover:text-txpri disabled:cursor-wait"
              >
                {variantLoading ? (
                  <LoaderCircle
                    size={14}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <ChevronLeft size={15} aria-hidden="true" />
                )}
              </button>
              <span
                aria-label={`Response version ${variantIndex + 1} of ${variantCount}`}
              >
                {variantIndex + 1}/{variantCount}
              </span>
              <button
                type="button"
                disabled={variantLoading || variantIndex >= variantCount - 1}
                onClick={() => void selectVariant(variantIndex + 1)}
                aria-label="Show next response version"
                className="grid size-6 place-items-center rounded-full hover:bg-bgsec hover:text-txpri disabled:cursor-wait"
              >
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            </span>
          )}
          {!readOnly && assistant && msg.requestId && regeneratePrompt && (
            <span className="copy-action inline-flex shrink-0">
              <button
                type="button"
                onClick={regenerateMessage}
                aria-label="Regenerate response"
                className="grid size-6 place-items-center rounded-full text-txsec transition-colors hover:bg-bgsec hover:text-txpri focus-visible:outline-2 focus-visible:outline-borderhl"
              >
                <RotateCcw size={16} strokeWidth={1.8} aria-hidden="true" />
              </button>
            </span>
          )}
          {!assistant && <ShareButton text={copyText} />}
          {!readOnly && !assistant && (
            <>
              <span className="copy-action inline-flex shrink-0">
                <button
                  type="button"
                  onClick={editMessage}
                  aria-label="Edit message"
                  className="grid size-6 place-items-center rounded-full text-txsec transition-colors hover:bg-bgsec hover:text-txpri focus-visible:outline-2 focus-visible:outline-borderhl"
                >
                  <Pencil size={14} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </span>
            </>
          )}
        </div>
      )}
      <dialog
        ref={dialog}
        onClose={() => setPreview(null)}
        aria-label="Attachment preview"
        className="m-auto w-full max-w-3xl rounded-xl bg-bgpri p-4 text-txpri backdrop:bg-black/75"
      >
        <button
          type="button"
          onClick={() => dialog.current?.close()}
          className="mb-2 rounded border border-border px-2 py-1"
        >
          Close preview
        </button>
        {preview && (
          <ImagePreview
            key={preview}
            src={preview}
            alt="Chat attachment"
            className="aspect-video max-h-[75vh] rounded-lg [&_img]:object-contain"
            eager
          />
        )}
      </dialog>
    </div>
  );
});
