// A tiny external store that keeps chats in localStorage.
// Used with React's useSyncExternalStore so server and client render the same first.
import type { Chat, Length, Theme } from "./types";

export type StoreState = {
  chats: Chat[];
  activeId: string | null; // null = the "new chat" screen
  theme: Theme;
  length: Length;
};

const KEY = "justsummarizer:v1";
const LEGACY_KEY = "summarizer:v1"; // pre-rename key, read once so chats survive the rename
const EMPTY: StoreState = {
  chats: [],
  activeId: null,
  theme: "system",
  length: "medium",
};

let state: StoreState = EMPTY;
let hydrated = false;
const listeners = new Set<() => void>();

function hydrate() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  try {
    const raw =
      window.localStorage.getItem(KEY) ??
      window.localStorage.getItem(LEGACY_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw) as Partial<StoreState>;
    // A reload can't resume a request, so mark unfinished answers as stopped
    const chats = (saved.chats ?? []).map((c) => ({
      ...c,
      messages: c.messages.map((m) =>
        m.status === "loading" ? { ...m, status: "stopped" as const } : m,
      ),
    }));
    state = {
      chats,
      activeId: null,
      theme: saved.theme ?? EMPTY.theme,
      length: saved.length ?? EMPTY.length,
    };
  } catch {
    // ignore corrupt saved data
  }
}

function persist() {
  try {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        chats: state.chats,
        theme: state.theme,
        length: state.length,
      }),
    );
  } catch {
    // storage full or unavailable
  }
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSnapshot(): StoreState {
  hydrate();
  return state;
}

export function getServerSnapshot(): StoreState {
  return EMPTY;
}

export function update(fn: (s: StoreState) => StoreState): void {
  hydrate();
  state = fn(state);
  persist();
  listeners.forEach((l) => l());
}
