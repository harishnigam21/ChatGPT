import { MessageCircle } from "lucide-react";

export default function Page() {
  return (
    <div className="mb-5 flex flex-col items-center gap-4 px-4 text-center">
      <span className="grid size-12 place-items-center rounded-2xl border border-border bg-bgsec text-txsec">
        <MessageCircle size={23} aria-hidden="true" />
      </span>
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Where should we begin?</h1>
    </div>
  );
}
