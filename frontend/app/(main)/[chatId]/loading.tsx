import ChatSkeleton from "@/app/components/ChatSkeleton";

export default function Loading() {
  return <div role="status" aria-label="Loading conversation" className="flex w-full min-h-0 flex-1 justify-center"><ChatSkeleton /></div>;
}
