import { Sparkles } from "lucide-react";
import type { TurnPhase } from "../redux/slices/Chat";

const phaseLabel: Record<TurnPhase, string> = {
  creating: "Starting conversation",
  processing: "Preparing your request",
  thinking: "Generating response",
  saving: "Finishing response",
};

export default function StreamingReply({ reply, phase }: { reply: string; phase: TurnPhase }) {
  return (
    <div className="flex max-w-full self-start items-start gap-3" data-ai-streaming>
      <span className="mt-1 grid size-8 shrink-0 place-items-center rounded-xl border border-border bg-bgsec text-txsec motion-safe:animate-pulse">
        <Sparkles size={15} aria-hidden="true" />
      </span>
      <div className="min-w-0 max-w-full px-1 py-2 text-sm">
        <div className="whitespace-pre-wrap wrap-break-word">
          {reply}
          <span aria-hidden="true" className="ml-1 inline-block h-4 w-0.5 translate-y-0.5 rounded-full bg-txsec motion-safe:animate-pulse" />
        </div>
        <p role="status" className="mt-2 inline-flex items-center gap-1.5 text-xs text-txsec">
          <span aria-hidden="true" className="inline-flex gap-0.5">
            <i className="size-1 rounded-full bg-current motion-safe:animate-bounce" />
            <i className="size-1 rounded-full bg-current motion-safe:animate-bounce [animation-delay:120ms]" />
            <i className="size-1 rounded-full bg-current motion-safe:animate-bounce [animation-delay:240ms]" />
          </span>
          {phaseLabel[phase]}
        </p>
      </div>
    </div>
  );
}
