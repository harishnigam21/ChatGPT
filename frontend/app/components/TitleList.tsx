"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Download, Ellipsis, LoaderCircle, Pencil, Pin, PinOff, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import useApi from "@/hooks/useApi";
import { exportChatMarkdown } from "@/utils/exportChat";
import { addPinChat, deleteChat, renameChat, setUnpinChat, type Chat, type RecentChat } from "../redux/slices/Chat";
import { useAppDispatch, useAppSelector } from "../redux/store";
import type { Data } from "@/types/data";
import { publishChatSync } from "../realtime/chatSync";

const actionClass = "flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-bgpri focus-visible:outline-1 focus-visible:outline-borderhl disabled:opacity-50";
type ActiveAction = "pin" | "rename" | "delete" | "export" | null;

export default function TitleList({ item, onChange }: {
  item: RecentChat;
  onChange: (item: RecentChat | null, id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const actionsId = useId();
  const actions = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(item.title);
  const [activeAction, setActiveAction] = useState<ActiveAction>(null);
  const exportActive = useRef(false);
  const { sendRequest } = useApi<Data<RecentChat | Chat>>();
  const exporting = activeAction === "export";
  const busy = activeAction !== null;
  const dispatch = useAppDispatch();
  const userId = useAppSelector((state) => state.user.userInfo?._id);
  const router = useRouter();
  const active = usePathname().replace(/^\/c(?:=|%3d)/i, "/") === `/${item._id}`;

  useEffect(() => {
    if (!open) return;
    function closeOnMove(event: Event) {
      const panel = actions.current;
      if (event.target instanceof Node && panel?.contains(event.target)) return;
      if (panel?.matches(":popover-open")) panel.hidePopover();
    }
    window.addEventListener("scroll", closeOnMove, true);
    window.addEventListener("resize", closeOnMove);
    return () => {
      window.removeEventListener("scroll", closeOnMove, true);
      window.removeEventListener("resize", closeOnMove);
    };
  }, [open]);

  function toggleActions(trigger: HTMLButtonElement) {
    const panel = actions.current;
    if (!panel) return;
    if (panel.matches(":popover-open")) {
      panel.hidePopover();
      return;
    }
    panel.showPopover();
    const rect = trigger.getBoundingClientRect();
    const left = Math.max(8, Math.min(rect.right - panel.offsetWidth, window.innerWidth - panel.offsetWidth - 8));
    const below = rect.bottom + 6;
    const top = below + panel.offsetHeight <= window.innerHeight - 8
      ? below : Math.max(8, rect.top - panel.offsetHeight - 6);
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    panel.querySelector("button")?.focus();
  }

  async function mutate(action: "pin" | "rename" | "delete") {
    if (activeAction || exportActive.current) return;
    if (action === "delete" && !window.confirm(`Delete “${item.title}”?`)) return;
    setActiveAction(action);
    const id = item._id;
    const path = action === "pin" ? `api/chat/${item.pinned ? "unpin" : "pin"}/${id}` : `api/chat/${id}`;
    try {
      const response = await sendRequest(path, action === "delete" ? "DELETE" : "PATCH",
        action === "rename" ? { title } : undefined);
      if (!response.success) {
        toast.error(response.error || "Could not update this conversation.");
        return;
      }
      if (action === "delete") {
        dispatch(deleteChat(id));
        if (userId) publishChatSync({ type: "chat-deleted", userId, chatId: id });
        onChange(null, id);
        if (window.location.pathname.replace(/^\/c(?:=|%3d)/i, "/") === `/${id}`) router.replace("/");
      } else if (response.data?.data) {
        const updated = response.data.data;
        if (action === "rename") dispatch(renameChat(updated));
        else dispatch(updated.pinned ? addPinChat(updated) : setUnpinChat(updated));
        if (userId) publishChatSync({ type: "chat-updated", userId, chat: updated, change: action === "rename" ? "rename" : "pin" });
        onChange(updated, id);
      }
      if (actions.current?.matches(":popover-open")) actions.current.hidePopover();
      setEditing(false);
    } finally {
      setActiveAction(null);
    }
  }

  async function downloadChat() {
    if (activeAction || exportActive.current) return;
    exportActive.current = true;
    setActiveAction("export");
    try {
      const file = await exportChatMarkdown(async (before) => {
        const path = `api/chat/${item._id}` + (before ? `?before=${encodeURIComponent(before)}` : "");
        const result = await sendRequest(path);
        const chat = result.data?.data;
        if (!result.success || !chat || !("messages" in chat)) {
          throw new Error(result.error || "Could not export this conversation.");
        }
        return chat;
      });
      const url = URL.createObjectURL(new Blob([file.markdown], { type: "text/markdown;charset=utf-8" }));
      try {
        const download = document.createElement("a");
        download.href = url;
        download.download = file.filename;
        download.click();
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not export this conversation.");
    } finally {
      exportActive.current = false;
      setActiveAction(null);
    }
  }

  return (
    <li aria-busy={busy} className={`relative rounded-lg px-2 py-1 transition-opacity duration-200 ${busy ? "opacity-70" : ""} ${active ? "bg-bgsec" : "hover:bg-bgsec"}`}>
      <div className="flex items-center gap-1">
        <Link href={`/${item._id}`} aria-current={active ? "page" : undefined} className="min-w-0 grow truncate py-1 text-sm">
          {item.title}
        </Link>
        <button type="button" onClick={(event) => toggleActions(event.currentTarget)} disabled={busy}
          aria-label={`Actions for ${item.title}`} aria-expanded={open} aria-controls={actionsId} className="rounded p-1 hover:bg-bgpri">
          {busy ? <span aria-hidden="true" className="block size-4 rounded bg-current opacity-15 animate-pulse" /> : <Ellipsis size={16} />}
        </button>
      </div>
      <div
        ref={actions}
        id={actionsId}
        popover="auto"
        onToggle={(event) => setOpen(event.currentTarget.matches(":popover-open"))}
        className="fixed inset-auto m-0 w-44 max-w-[calc(100vw-1rem)] rounded-xl border border-borderhl bg-bgsec p-1 text-sm text-txpri shadow-xl"
      >
        <button type="button" disabled={busy} onClick={() => void mutate("pin")} className={actionClass}>
          {activeAction === "pin" ? <LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> : item.pinned ? <PinOff size={15} /> : <Pin size={15} />}{item.pinned ? "Unpin" : "Pin"}
        </button>
        <button type="button" disabled={busy} onClick={() => {
          actions.current?.hidePopover();
          setEditing(true);
          setTitle(item.title);
        }} className={actionClass}>{activeAction === "rename" ? <LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> : <Pencil size={15} />}Rename</button>
        <button type="button" disabled={busy} onClick={() => void downloadChat()} className={actionClass}>
          {activeAction === "export" ? <LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> : <Download size={15} />}
          {exporting ? "Exporting…" : "Export Markdown"}
        </button>
        <button type="button" disabled={busy} onClick={() => void mutate("delete")} className={`${actionClass} text-red-300`}>{activeAction === "delete" ? <LoaderCircle size={15} className="animate-spin" aria-hidden="true" /> : <Trash2 size={15} />}Delete</button>
      </div>
      {editing && <form className="flex gap-1 pb-2 text-sm" onSubmit={(event) => { event.preventDefault(); void mutate("rename"); }}
        onKeyDown={(event) => { if (event.key === "Escape") setEditing(false); }}>
        <input autoFocus aria-label="Conversation title" className="min-w-0 flex-1 rounded border border-border bg-bgpri px-1" maxLength={100} required
          value={title} onChange={(event) => setTitle(event.target.value)} />
        <button disabled={busy || !title.trim()} className="inline-flex items-center gap-1 rounded px-1 hover:bg-bgpri">
          {activeAction === "rename" && <LoaderCircle size={13} className="animate-spin" aria-hidden="true" />}
          Save
        </button>
      </form>}
    </li>
  );
}
