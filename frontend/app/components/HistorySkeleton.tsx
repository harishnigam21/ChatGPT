export default function HistorySkeleton({ label = "Loading chat history" }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-1 px-1 py-2">
      {[82, 60, 74].map((width) => (
        <div key={width} aria-hidden="true" className="flex h-8 items-center rounded-lg bg-bgsec/45 px-2">
          <div className="h-2.5 rounded-full bg-current opacity-10 motion-safe:animate-pulse" style={{ width: `${width}%` }} />
        </div>
      ))}
    </div>
  );
}
