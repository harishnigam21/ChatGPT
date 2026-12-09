"use client";

import { Check, CircleAlert, Upload } from "lucide-react";
import { useEffect, useState } from "react";

export default function ShareButton({ text }: { text: string | (() => string) }) {
  const [status, setStatus] = useState<"idle" | "shared" | "failed">("idle");

  useEffect(() => {
    if (status === "idle") return;
    const timer = window.setTimeout(() => setStatus("idle"), 2500);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function share() {
    const value = typeof text === "function" ? text() : text;
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ text: value });
      } else {
        await navigator.clipboard.writeText(value);
      }
      setStatus("shared");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setStatus("failed");
    }
  }

  const Icon = status === "shared" ? Check : status === "failed" ? CircleAlert : Upload;
  return (
    <span className="copy-action inline-flex shrink-0">
      <button
        type="button"
        onClick={() => void share()}
        aria-label="Share message"
        className="grid size-6 place-items-center rounded-full text-txsec transition-colors hover:bg-bgsec hover:text-txpri focus-visible:outline-2 focus-visible:outline-borderhl"
      >
        <Icon size={14} strokeWidth={1.8} aria-hidden="true" />
      </button>
      <span role="status" className="sr-only">
        {status === "shared" ? "Message shared or copied to the clipboard." : status === "failed" ? "Could not share this message." : ""}
      </span>
    </span>
  );
}
