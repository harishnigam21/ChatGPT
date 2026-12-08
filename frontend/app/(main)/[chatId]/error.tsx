"use client";

export default function ChatError({ reset }: { reset: () => void }) {
  return <div role="alert" className="p-4 text-center">
    <p>Couldn&apos;t open this conversation.</p>
    <button type="button" onClick={reset} className="mt-2 rounded-lg border border-border px-3 py-1">Retry</button>
  </div>;
}
