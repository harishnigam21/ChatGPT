const placeholder = "rounded-md bg-current opacity-10";

export default function SessionSkeleton() {
  return (
    <div role="status" aria-label="Checking your session" className="flex h-dvh w-full overflow-hidden">
      <div aria-hidden="true" className="flex w-12 shrink-0 flex-col border-r border-border p-2 min-[580px]:w-65">
        <div className="flex h-full flex-col animate-pulse">
          <div className={`${placeholder} mb-5 size-6`} />
          <div className="flex flex-col gap-3">
            {[96, 82, 72, 104].map((width) => (
              <div key={width} className="flex h-7 items-center gap-3 px-1">
                <div className={`${placeholder} size-4 shrink-0`} />
                <div className={`${placeholder} hidden h-3 min-[580px]:block`} style={{ width }} />
              </div>
            ))}
          </div>
          <div className="mt-6 hidden flex-col gap-4 px-1 min-[580px]:flex">
            <div className={`${placeholder} h-3 w-14`} />
            <div className={`${placeholder} h-3 w-36`} />
            <div className={`${placeholder} h-3 w-28`} />
            <div className={`${placeholder} h-3 w-32`} />
          </div>
          <div className="mt-auto flex items-center gap-3 border-t border-border p-1 pt-3">
            <div className="size-6 shrink-0 rounded-full bg-current opacity-10" />
            <div className={`${placeholder} hidden h-3 w-24 min-[580px]:block`} />
          </div>
        </div>
      </div>
      <div aria-hidden="true" className="flex min-w-0 flex-1 flex-col items-center justify-center gap-12 px-4 pb-5 animate-pulse">
        <div className={`${placeholder} h-7 w-56 max-w-3/4`} />
        <div className="flex w-full max-w-160 flex-col gap-4 rounded-3xl border border-borderhl/60 bg-bgsec p-3">
          <div className={`${placeholder} h-3 w-32`} />
          <div className="flex items-center justify-between">
            <div className="size-5 rounded-full bg-current opacity-10" />
            <div className="size-8 rounded-full bg-current opacity-10" />
          </div>
        </div>
      </div>
    </div>
  );
}
