"use client";

import { Check, Clipboard, CircleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";

export default function CopyButton({
  text,
  label,
  icon: IdleIcon = Clipboard,
}: {
  text: string | (() => string);
  label: string;
  icon?: LucideIcon;
}) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (status === "idle") return;
    const timer = window.setTimeout(() => setStatus("idle"), 2500);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(typeof text === "function" ? text() : text);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  const Icon = status === "copied" ? Check : status === "failed" ? CircleAlert : IdleIcon;

  return (
    <span className="copy-action inline-flex shrink-0">
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={label}
        className="grid size-6 place-items-center rounded-full text-txsec transition-colors hover:bg-bgsec hover:text-txpri focus-visible:outline-2 focus-visible:outline-borderhl"
      >
        <Icon size={14} strokeWidth={1.8} aria-hidden="true" />
      </button>
      <span role="status" className="sr-only">
        {status === "copied" ? "Copied to clipboard." : status === "failed" ? "Could not access the clipboard. Select and copy the text manually." : ""}
      </span>
    </span>
  );
}
