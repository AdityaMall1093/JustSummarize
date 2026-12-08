// Chat actions: sending, stopping, regenerating, renaming, deleting.
import { summarizeOne } from "./api";
import { getSnapshot, update } from "./store";
import type { Chat, Length, Message, SummaryItem, Theme } from "./types";
import { kindOf, uid } from "./utils";

// Files can't be saved in localStorage, so they live in memory for this session
const fileStore = new Map<string, File[]>();
const controllers = new Map<string, AbortController>();

function patchMessage(
  chatId: string,
  messageId: string,
  patch: Partial<Message>,
) {
  update((s) => ({
    ...s,
    chats: s.chats.map((c) =>
      c.id !== chatId
        ? c
        : {
            ...c,
            messages: c.messages.map((m) =>
              m.id === messageId ? { ...m, ...patch } : m,
            ),
          },
    ),
  }));
}

function makeTitle(text: string, files: File[]): string {
  const base = text
    ? text.replace(/\s+/g, " ")
    : (files[0]?.name ?? "New chat");
  return base.length > 40 ? base.slice(0, 40).trimEnd() + "..." : base;
}

async function run(
  chatId: string,
  assistantId: string,
  userMessage: Message,
  length: Length,
) {
  const controller = new AbortController();
  controllers.set(assistantId, controller);

  type Input = { source: string; text?: string; file?: File };
  const inputs: Input[] = [];
  if (userMessage.text)
    inputs.push({ source: "Pasted text", text: userMessage.text });
  const files = fileStore.get(userMessage.id);
  (userMessage.attachments ?? []).forEach((a, i) => {
    inputs.push({ source: a.name, file: files?.[i] });
  });

  const items: SummaryItem[] = [];
  let stopped = false;

  for (const input of inputs) {
    if (controller.signal.aborted) {
      stopped = true;
      break;
    }

    if (!input.text && !input.file) {
      items.push({
        source: input.source,
        error:
          "The original file isn't available any more. Attach it again to summarize it.",
      });
    } else {
      try {
        const summary = await summarizeOne(
          { text: input.text, file: input.file, length },
          controller.signal,
        );
        items.push({ source: input.source, summary });
      } catch (e) {
        if (controller.signal.aborted) {
          stopped = true;
          break;
        }
        items.push({
          source: input.source,
          error: e instanceof Error ? e.message : "Something went wrong.",
        });
      }
    }
    patchMessage(chatId, assistantId, { items: [...items] });
  }

  controllers.delete(assistantId);
  patchMessage(chatId, assistantId, {
    items: [...items],
    status: stopped ? "stopped" : "done",
  });
}

export function sendMessage(opts: {
  text: string;
  files: File[];
  length: Length;
}) {
  const { files, length } = opts;
  const text = opts.text.trim();
  const state = getSnapshot();
  const existing = state.chats.find((c) => c.id === state.activeId);
  const chatId = existing ? existing.id : uid();

  const userMessage: Message = {
    id: uid(),
    role: "user",
    text: text || undefined,
    attachments: files.map((f) => ({
      name: f.name,
      size: f.size,
      kind: kindOf(f.name),
    })),
  };
  const assistantMessage: Message = {
    id: uid(),
    role: "assistant",
    forId: userMessage.id,
    status: "loading",
    items: [],
    length,
  };
  fileStore.set(userMessage.id, files);

  update((s) => {
    const now = Date.now();
    if (existing) {
      return {
        ...s,
        chats: s.chats.map((c) =>
          c.id === chatId
            ? {
                ...c,
                updatedAt: now,
                messages: [...c.messages, userMessage, assistantMessage],
              }
            : c,
        ),
      };
    }
    const chat: Chat = {
      id: chatId,
      title: makeTitle(text, files),
      updatedAt: now,
      messages: [userMessage, assistantMessage],
    };
    return { ...s, chats: [chat, ...s.chats], activeId: chatId };
  });

  void run(chatId, assistantMessage.id, userMessage, length);
}

export function regenerate(chatId: string, assistantId: string) {
  const state = getSnapshot();
  const chat = state.chats.find((c) => c.id === chatId);
  const assistant = chat?.messages.find((m) => m.id === assistantId);
  const userMessage = chat?.messages.find((m) => m.id === assistant?.forId);
  if (!chat || !assistant || !userMessage || assistant.status === "loading")
    return;

  patchMessage(chatId, assistantId, {
    status: "loading",
    items: [],
    length: state.length,
  });
  void run(chatId, assistantId, userMessage, state.length);
}

export function stopAll() {
  controllers.forEach((c) => c.abort());
}

export function newChat() {
  update((s) => ({ ...s, activeId: null }));
}

export function selectChat(id: string) {
  update((s) => ({ ...s, activeId: id }));
}

export function renameChat(id: string, title: string) {
  update((s) => ({
    ...s,
    chats: s.chats.map((c) => (c.id === id ? { ...c, title } : c)),
  }));
}

export function deleteChat(id: string) {
  const chat = getSnapshot().chats.find((c) => c.id === id);
  chat?.messages.forEach((m) => {
    controllers.get(m.id)?.abort();
    fileStore.delete(m.id);
  });
  update((s) => ({
    ...s,
    chats: s.chats.filter((c) => c.id !== id),
    activeId: s.activeId === id ? null : s.activeId,
  }));
}

export function clearAllChats() {
  stopAll();
  fileStore.clear();
  update((s) => ({ ...s, chats: [], activeId: null }));
}

export function setTheme(theme: Theme) {
  update((s) => ({ ...s, theme }));
}

export function setLength(length: Length) {
  update((s) => ({ ...s, length }));
}
