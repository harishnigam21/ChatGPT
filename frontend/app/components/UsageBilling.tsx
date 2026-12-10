"use client";

import { BarChart3, Clock3, Coins, Hash, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { Data } from "@/types/data";

type UsageModel = {
  provider: string;
  model: string;
  responses: number;
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
};

type UsageSummary = {
  responses: number;
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  models: UsageModel[];
  billing: { status: string; message: string };
};

function formatNumber(value: number | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? new Intl.NumberFormat().format(value) : "0";
}

function formatDuration(durationMs: number | undefined) {
  if (typeof durationMs !== "number" || !Number.isFinite(durationMs)) return "0 ms";
  if (durationMs < 1_000) return `${Math.round(durationMs)} ms`;
  const seconds = durationMs / 1_000;
  return seconds < 60 ? `${seconds.toFixed(1)} s` : `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`;
}

export default function UsageBilling({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [summary, setSummary] = useState<UsageSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let active = true;
    queueMicrotask(() => {
      if (active) {
        setLoading(true);
        setFailed(false);
      }
    });
    void fetch("/api/chat/usage", {
      headers: { "X-Session-Request": "1" },
      credentials: "include",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)]),
    }).then(async (response) => {
      if (!response.ok) throw new Error("Usage request failed");
      const result = await response.json() as Data<UsageSummary>;
      if (!result.data) throw new Error("Usage response was empty");
      setSummary(result.data);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose, open]);

  if (!open) return null;
  return <div className="fixed inset-0 z-[70] grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="usage-title" className="max-h-[min(760px,calc(100dvh-2rem))] w-full max-w-2xl overflow-y-auto rounded-3xl border border-borderhl bg-bgpri p-5 text-txpri shadow-2xl sm:p-7">
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-txsec">Account</p>
          <h2 id="usage-title" className="mt-1 text-xl font-semibold tracking-tight">Usage &amp; billing</h2>
          <p className="mt-1 text-sm text-txsec">Your saved AI response usage across conversations.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close usage and billing" className="grid size-8 place-items-center rounded-lg text-txsec hover:bg-bgsec hover:text-txpri">
          <X size={18} aria-hidden="true" />
        </button>
      </header>

      {loading && <div role="status" aria-label="Loading usage" className="mt-6 grid gap-3 sm:grid-cols-3">
        {[1, 2, 3].map((item) => <div key={item} className="h-20 rounded-2xl border border-border bg-bgsec/60 animate-pulse" />)}
      </div>}
      {!loading && failed && <div role="alert" className="mt-6 rounded-2xl border border-border bg-bgsec/60 p-4 text-sm text-txsec">Usage information could not be loaded. Please try again later.</div>}
      {!loading && !failed && summary && <>
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <Stat icon={<BarChart3 size={16} />} label="Responses" value={formatNumber(summary.responses)} />
          <Stat icon={<Hash size={16} />} label="Total tokens" value={formatNumber(summary.totalTokens)} />
          <Stat icon={<Clock3 size={16} />} label="Generation time" value={formatDuration(summary.durationMs)} />
        </div>
        <section className="mt-6 rounded-2xl border border-border bg-bgsec/45 p-4">
          <div className="flex items-center gap-2 text-sm font-medium"><Coins size={16} className="text-txsec" aria-hidden="true" />Billing &amp; quota</div>
          <p className="mt-2 text-sm leading-6 text-txsec">{summary.billing.message}</p>
        </section>
        <section className="mt-6">
          <h3 className="text-sm font-medium">Model usage</h3>
          {summary.models.length ? <div className="mt-3 overflow-hidden rounded-2xl border border-border">
            <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-3 bg-bgsec px-4 py-2 text-xs font-medium text-txsec"><span>Provider / model</span><span>Replies</span><span>Tokens</span></div>
            {summary.models.map((model) => <div key={`${model.provider}-${model.model}`} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 border-t border-border px-4 py-3 text-sm">
              <span className="min-w-0"><span className="block truncate text-txpri">{model.model}</span><span className="block text-xs text-txsec">{model.provider} / {formatDuration(model.durationMs)}</span></span>
              <span className="text-txsec">{formatNumber(model.responses)}</span>
              <span className="text-txsec">{formatNumber(model.totalTokens)}</span>
            </div>)}
          </div> : <p className="mt-3 rounded-2xl border border-border bg-bgsec/45 p-4 text-sm text-txsec">No usage has been recorded yet.</p>}
        </section>
        <p className="mt-5 text-xs leading-5 text-txsec">Input tokens: {formatNumber(summary.inputTokens)} | Output tokens: {formatNumber(summary.outputTokens)}. Older replies created before usage tracking may not appear here.</p>
      </>}
    </section>
  </div>;
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return <div className="rounded-2xl border border-border bg-bgsec/55 p-4"><div className="flex items-center gap-2 text-xs text-txsec">{icon}{label}</div><p className="mt-2 text-lg font-semibold">{value}</p></div>;
}
