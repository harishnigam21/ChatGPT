export default function ChatSkeleton() {
  return (
    <div className="flex min-h-0 w-full flex-1 items-end overflow-hidden">
      <div aria-hidden="true" className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 pb-5 motion-safe:animate-pulse sm:px-6">
        {[0, 1].map((row) => (
          <div key={row} className="space-y-4">
            <div className="ml-auto h-10 w-2/5 rounded-2xl bg-current opacity-10" />
            <div className="flex w-4/5 gap-3">
              <div className="size-8 shrink-0 rounded-xl bg-current opacity-10" />
              <div className="flex-1 space-y-2.5 py-1">
                <div className="h-2.5 w-full rounded-full bg-current opacity-10" />
                <div className="h-2.5 w-4/5 rounded-full bg-current opacity-10" />
                <div className="h-2.5 w-3/5 rounded-full bg-current opacity-10" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
