import { useCallback, useSyncExternalStore, type SetStateAction } from "react";

const draftEvent = "chat-composer-draft-changed";
const unsavedDrafts = new Map<string, string>();

function readDraft(key: string) {
  const unsaved = unsavedDrafts.get(key);
  if (unsaved !== undefined) return unsaved;
  try {
    return window.sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

export function updateDraft(key: string, update: SetStateAction<string>) {
  const previous = readDraft(key);
  const next = typeof update === "function" ? update(previous) : update;
  if (previous === next) return;

  try {
    if (next) window.sessionStorage.setItem(key, next);
    else window.sessionStorage.removeItem(key);
    unsavedDrafts.delete(key);
  } catch {
    unsavedDrafts.set(key, next);
  }
  window.dispatchEvent(new Event(draftEvent));
}

export function composerDraftKey(userId: string, chatId: string) {
  return `chat:composer-draft:${userId}:${chatId || "new"}`;
}

function subscribe(onChange: () => void) {
  window.addEventListener(draftEvent, onChange);
  return () => window.removeEventListener(draftEvent, onChange);
}

function emptyDraft() {
  return "";
}

export function useComposerDraft(key: string | null) {
  const getDraft = useCallback(() => key ? readDraft(key) : "", [key]);
  const draft = useSyncExternalStore(subscribe, getDraft, emptyDraft);
  const setDraft = useCallback((update: SetStateAction<string>) => {
    if (key) updateDraft(key, update);
  }, [key]);
  return [draft, setDraft] as const;
}
