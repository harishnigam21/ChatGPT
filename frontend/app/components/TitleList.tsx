"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Ellipsis } from "lucide-react";
import toast from "react-hot-toast";
import useApi from "@/hooks/useApi";
import { addPinChat, deleteChat, renameChat, setUnpinChat, type RecentChat } from "../redux/slices/Chat";
import { useAppDispatch } from "../redux/store";
import type { Data } from "@/types/data";

export default function TitleList({ item, onChange }: {
  item: RecentChat;
  onChange: (item: RecentChat | null, id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(item.title);
  const { loading, sendRequest } = useApi<Data<RecentChat>>();
  const dispatch = useAppDispatch();
  const router = useRouter();
  const active = usePathname().replace(/^\/c(?:=|%3d)/i, "/") === `/${item._id}`;

  async function mutate(action: "pin" | "rename" | "delete") {
    if (loading) return;
    if (action === "delete" && !window.confirm(`Delete “${item.title}”?`)) return;
    const id = item._id;
    const path = action === "pin" ? `api/chat/${item.pinned ? "unpin" : "pin"}/${id}` : `api/chat/${id}`;
    const response = await sendRequest(path, action === "delete" ? "DELETE" : "PATCH",
      action === "rename" ? { title } : undefined);
    if (!response.success) {
      toast.error(response.error || "Could not update this conversation.");
      return;
    }
    if (action === "delete") {
      dispatch(deleteChat(id));
      onChange(null, id);
      if (window.location.pathname.replace(/^\/c(?:=|%3d)/i, "/") === `/${id}`) router.replace("/");
    } else if (response.data?.data) {
      const updated = response.data.data;
      if (action === "rename") dispatch(renameChat(updated));
      else dispatch(updated.pinned ? addPinChat(updated) : setUnpinChat(updated));
      onChange(updated, id);
    }
    setOpen(false);
    setEditing(false);
  }

  return (
    <li aria-busy={loading} className={`relative rounded-lg px-2 py-1 ${active ? "bg-bgsec" : "hover:bg-bgsec"}`}>
      <div className="flex items-center gap-1">
        <Link href={`/${item._id}`} aria-current={active ? "page" : undefined} className="min-w-0 grow truncate py-1 text-sm">
          {item.title}
        </Link>
        <button type="button" onClick={() => setOpen(!open)} disabled={loading}
          aria-label={`Actions for ${item.title}`} aria-expanded={open} className="rounded p-1 hover:bg-bgpri">
          {loading ? <span aria-hidden="true" className="block size-4 rounded bg-current opacity-15 motion-safe:animate-pulse" /> : <Ellipsis size={16} />}
        </button>
      </div>
      {open && <div className="flex flex-wrap gap-1 pb-1 text-xs" onKeyDown={(event) => {
        if (event.key === "Escape") { setOpen(false); setEditing(false); }
      }}>
        <button type="button" disabled={loading} onClick={() => void mutate("pin")} className="rounded px-1 py-1 hover:bg-bgpri">{item.pinned ? "Unpin" : "Pin"}</button>
        <button type="button" disabled={loading} onClick={() => { setEditing(true); setTitle(item.title); }} className="rounded px-1 py-1 hover:bg-bgpri">Rename</button>
        <button type="button" disabled={loading} onClick={() => void mutate("delete")} className="rounded px-1 py-1 text-red-300 hover:bg-bgpri">Delete</button>
      </div>}
      {open && editing && <form className="flex gap-1 pb-2 text-sm" onSubmit={(event) => { event.preventDefault(); void mutate("rename"); }}>
        <input autoFocus aria-label="Conversation title" className="min-w-0 flex-1 rounded border border-border bg-bgpri px-1" maxLength={100} required
          value={title} onChange={(event) => setTitle(event.target.value)} />
        <button disabled={loading || !title.trim()} className="rounded px-1 hover:bg-bgpri">Save</button>
      </form>}
    </li>
  );
}
