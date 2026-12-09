import { Sparkles } from "lucide-react";

export default function ReplySkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="flex w-full max-w-xl items-start gap-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-xl border border-border bg-bgsec text-txsec">
        <Sparkles size={15} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 space-y-3 rounded-2xl border border-border bg-bgsec/50 px-4 py-3">
        <p className="text-sm font-medium text-txsec">{label}</p>
        <div aria-hidden="true" className="space-y-2.5 motion-safe:animate-pulse">
          <div className="h-2.5 w-full rounded-full bg-current opacity-10" />
          <div className="h-2.5 w-4/5 rounded-full bg-current opacity-10" />
          <div className="h-2.5 w-1/2 rounded-full bg-current opacity-10" />
        </div>
      </div>
    </div>
  );
}
