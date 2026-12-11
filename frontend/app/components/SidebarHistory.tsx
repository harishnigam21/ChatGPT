"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { ChevronRight, Search, X } from "lucide-react";
import { setPinChat, setRecentChat, type RecentChat } from "../redux/slices/Chat";
import { useAppDispatch, useAppSelector } from "../redux/store";
import TitleList from "./TitleList";
import HistorySkeleton from "./HistorySkeleton";

export type HistoryPage = { recent: RecentChat[]; pinned: RecentChat[]; nextCursor: string | null };
type MessageSearchPage = {
  matches: { _id: string; chatId: string; title: string; role: "user" | "ai"; snippet: string }[];
  nextCursor: string | null;
};
const empty: HistoryPage = { recent: [], pinned: [], nextCursor: null };
const emptyMessages: MessageSearchPage = { matches: [], nextCursor: null };
const merge = (current: RecentChat[], more: RecentChat[]) => [
  ...current, ...more.filter((item) => !current.some(({ _id }) => _id === item._id)),
];

export default function SidebarHistory({ initial }: { initial: HistoryPage | null }) {
  const { recentChatsList, pinChatsList, historyHydrated } = useAppSelector((state) => state.chat);
  const dispatch = useAppDispatch();
  const pathname = usePathname();
  const activeId = pathname.replace(/^\/(?:c(?:=|%3d))?/i, "");
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<"titles" | "messages">("titles");
  const [messagePage, setMessagePage] = useState(emptyMessages);
  const [searchPage, setSearchPage] = useState<HistoryPage>(empty);
  const [pagination, setPagination] = useState<{ source: HistoryPage | null; cursor: string | null } | null>(null);
  const [loading, setLoading] = useState(false);
  const [failure, setError] = useState<boolean | null>(null);
  const [pinnedSection, setPinnedOpen] = useState({ open: true, path: "" });
  const [recentSection, setRecentsOpen] = useState({ open: true, path: "" });
  const request = useRef<AbortController | null>(null);
  const searchTimer = useRef<number | null>(null);
  const q = query.trim();
  const error = failure ?? !initial;
  const hasSearch = Boolean(q);

  useEffect(() => {
    if (!initial) return;
    dispatch(setRecentChat(initial.recent));
    dispatch(setPinChat(initial.pinned));
  }, [dispatch, initial]);



  async function load(search: string, before?: string, searchScope = scope) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(false);
    try {
      const params = new URLSearchParams(search ? { q: search } : {});
      if (before) params.set("before", before);
      const messageSearch = searchScope === "messages" && Boolean(search);
      const result = await fetch(`/api/chat/${messageSearch ? "search" : "recent"}?${params}`, {
        headers: { "X-Session-Request": "1" },
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
      });
      if (!result.ok) throw new Error("History request failed");
      const response = await result.json();
      if (controller.signal.aborted) return;
      if (messageSearch) {
        const { data } = response as { data: MessageSearchPage };
        setMessagePage((previous) => before ? {
          matches: [...previous.matches, ...data.matches.filter((match) =>
            !previous.matches.some(({ _id }) => _id === match._id))],
          nextCursor: data.nextCursor,
        } : data);
        return;
      }
      const { data } = response as { data: HistoryPage };
      if (search) {
        setSearchPage((previous) => before ? {
          recent: merge(previous.recent, data.recent),
          pinned: merge(previous.pinned, data.pinned),
          nextCursor: data.nextCursor,
        } : data);
      } else {
        dispatch(setRecentChat(before ? merge(recentChatsList, data.recent) : data.recent));
        dispatch(setPinChat(before ? merge(pinChatsList, data.pinned) : data.pinned));
        setPagination({ source: initial, cursor: data.nextCursor });
      }
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (request.current === controller && !controller.signal.aborted) setLoading(false);
    }
  }

  useEffect(() => () => {
    if (searchTimer.current !== null) window.clearTimeout(searchTimer.current);
    request.current?.abort();
  }, []);

  function search(value: string, searchScope = scope) {
    const keyword = value.trim();
    setQuery(value);
    setScope(searchScope);
    if (keyword === q && searchScope === scope) return;
    if (searchTimer.current !== null) window.clearTimeout(searchTimer.current);
    request.current?.abort();
    const canSearch = keyword.length >= (searchScope === "messages" ? 2 : 1);
    setLoading(canSearch);
    setError(keyword ? false : null);
    setSearchPage(empty);
    setMessagePage(emptyMessages);
    if (canSearch) searchTimer.current = window.setTimeout(() => void load(keyword, undefined, searchScope), 350);
  }

  const messageSearch = hasSearch && scope === "messages";
  const pinned = hasSearch ? searchPage.pinned : historyHydrated ? pinChatsList : initial?.pinned ?? [];
  const recent = hasSearch ? searchPage.recent : historyHydrated ? recentChatsList : initial?.recent ?? [];
  const cursor = pagination?.source === initial ? pagination.cursor : initial?.nextCursor;
  const next = messageSearch ? messagePage.nextCursor : hasSearch ? searchPage.nextCursor : cursor;
  const pinnedOpen = pinnedSection.open || (pinnedSection.path !== pathname && pinned.some(({ _id }) => _id === activeId));
  const recentsOpen = recentSection.open || (recentSection.path !== pathname && recent.some(({ _id }) => _id === activeId));
  const onChange = (item: RecentChat | null, id: string) => {
    if (!hasSearch) return;
    setSearchPage((old) => {
      const nextPage = { ...old, recent: old.recent.filter(({ _id }) => _id !== id), pinned: old.pinned.filter(({ _id }) => _id !== id) };
      if (item?.title.toLowerCase().includes(q.toLowerCase())) {
        (item.pinned ? nextPage.pinned : nextPage.recent).unshift(item);
      }
      return nextPage;
    });
  };

  return (
    <div className="space-y-3 px-2 py-3" aria-busy={loading}>
      <div className="sticky top-0 z-10 bg-bgpri pb-1">
        <div className="flex min-h-9 items-center gap-2 rounded-xl border border-border bg-bgsec/70 px-2.5 focus-within:border-borderhl">
        <Search size={15} className="shrink-0 text-txsec" aria-hidden="true" /><input aria-label={scope === "messages" ? "Search saved messages" : "Search chat titles"} placeholder={scope === "messages" ? "Search messages" : "Search chats"} className="min-w-0 w-full bg-transparent text-sm outline-none"
          value={query} maxLength={100} onChange={(event) => search(event.target.value)} />
        {query && <button type="button" aria-label="Clear search" onClick={() => search("")}
          className="rounded-md p-1 text-txsec hover:bg-bgpri"><X size={14} /></button>}
        </div>
        <div className="mt-1 flex gap-1 text-xs" role="group" aria-label="Search scope">
          {([ ["titles", "Titles"], ["messages", "Messages"] ] as const).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={scope === value}
              onClick={() => search(query, value)} className={`rounded px-2 py-1 hover:bg-bgsec ${scope === value ? "bg-bgsec" : "text-txsec"}`}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {!messageSearch && ([
        ["Pinned", pinned, pinnedOpen, setPinnedOpen],
        ["Recent", recent, recentsOpen, setRecentsOpen],
      ] as const).map(([label, items, open, toggle]) => items.length > 0 && (
        <section key={label}>
          <button type="button" aria-expanded={open || hasSearch} onClick={() => toggle({ open: !open, path: pathname })} className="flex items-center gap-1.5 px-1 pb-2 text-xs font-medium text-txsec">
            <ChevronRight size={14} className={open || hasSearch ? "rotate-90" : ""} />{label}
          </button>
          {(open || hasSearch) && <ul>{items.map((item) => <TitleList key={item._id} item={item} onChange={onChange} />)}</ul>}
        </section>
      ))}
      {messageSearch && messagePage.matches.length > 0 && <ul className="space-y-1">
        {messagePage.matches.map((match) => <li key={match._id}>
          <Link href={`/${match.chatId}?message=${match._id}`} prefetch={false}
            className="block rounded-lg px-2 py-1.5 hover:bg-bgsec focus-visible:outline-2 focus-visible:outline-borderhl">
            <span className="block truncate text-sm font-medium">{match.title}</span>
            <span className="line-clamp-3 text-xs text-txsec">{match.role === "user" ? "You" : "Assistant"} · {match.snippet}</span>
          </Link>
        </li>)}
      </ul>}
      {loading && <HistorySkeleton label={messageSearch ? "Searching messages" : hasSearch ? "Searching chats" : "Loading chat history"} />}
      {!loading && !error && (messageSearch ? !messagePage.matches.length : !pinned.length && !recent.length) && <p className="text-sm text-txsec">
        {messageSearch ? (q.length < 2 ? "Enter at least two characters." : "No matching messages.") : hasSearch ? "No matching chats." : "No saved chats yet."}
      </p>}
      {error && <div role="alert" className="text-sm"><p>{messageSearch ? "Couldn't search messages." : "Couldn't load chat history."}</p>
        <button onClick={() => void load(q)} type="button" className="underline">Retry</button>
      </div>}
      {next && <button type="button" disabled={loading} onClick={() => void load(q, next)} className="rounded px-2 py-1 text-sm hover:bg-bgsec">{messageSearch ? "Load more results" : "Load more chats"}</button>}
    </div>
  );
}
