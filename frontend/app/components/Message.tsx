"use client";

import dynamic from "next/dynamic";
import { memo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Message as ChatMessage } from "../redux/slices/Chat";
import ImagePreview from "./ImagePreview";

const CodeBlock = dynamic(() => import("./CodeBlock"), { loading: () =>
  <div role="status" aria-label="Loading code formatting" className="my-2 h-12 rounded bg-bgsec motion-safe:animate-pulse" />,
});

export default memo(function Message({ msg }: { msg: ChatMessage }) {
  const [preview, setPreview] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const images = msg.images ?? [];
  const assistant = msg.role === "ai";
  return (
    <div data-chat-message className={`max-w-full break-words rounded-2xl p-3 text-sm ${assistant ? "self-start" : "self-end bg-pri"}`}>
      {images.length > 0 && <div className="mb-3 flex flex-wrap gap-2">
        {images.map((src, index) => <button key={`${src}-${index}`} type="button" aria-label={`Open attachment ${index + 1}`}
          onClick={() => { setPreview(src); dialog.current?.showModal(); }}>
          <ImagePreview src={src} alt="" className="size-28 rounded-lg" />
        </button>)}
      </div>}
      <div className="space-y-3">
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
          pre: ({ children }) => <div className="app-scrollbar max-w-full overflow-x-auto">{children}</div>,
          code({ className, children, ...props }) {
            const language = /language-([\w-]+)/.exec(className ?? "")?.[1];
            return language
              ? <CodeBlock language={language} code={String(children).replace(/\n$/, "")} />
              : <code className="rounded bg-bgsec p-1" {...props}>{children}</code>;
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
      <dialog ref={dialog} onClose={() => setPreview(null)} aria-label="Attachment preview"
        className="m-auto w-full max-w-3xl rounded-xl bg-bgpri p-4 text-txpri backdrop:bg-black/75">
        <button type="button" onClick={() => dialog.current?.close()} className="mb-2 rounded border border-border px-2 py-1">Close preview</button>
        {preview && <ImagePreview key={preview} src={preview} alt="Chat attachment" className="aspect-video max-h-[75vh] rounded-lg [&_img]:object-contain" eager />}
      </dialog>
    </div>
  );
});
