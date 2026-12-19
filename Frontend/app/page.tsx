"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { DragEvent } from "react";
import { Composer } from "./components/Composer";
import type { ComposerHandle } from "./components/Composer";
import { Icon } from "./components/Icon";
import { MessageView } from "./components/Message";
import { Sidebar } from "./components/Sidebar";
import {
  clearAllChats,
  deleteChat,
  newChat,
  regenerate,
  renameChat,
  selectChat,
  sendMessage,
  setLength,
  setTheme,
  stopAll,
} from "./lib/engine";
import { getServerSnapshot, getSnapshot, subscribe } from "./lib/store";
import { API_URL } from "./lib/api";
import { useServerStatus } from "./lib/useServerStatus";

const SUGGESTIONS = [
  {
    icon: "file",
    title: "Summarize a PDF",
    hint: "Reports, papers, articles",
    action: "file",
  },
  {
    icon: "image",
    title: "Read an image",
    hint: "Screenshots and scanned pages (OCR)",
    action: "file",
  },
  {
    icon: "edit",
    title: "Paste some text",
    hint: "Emails, notes, long passages",
    action: "focus",
  },
] as const;

export default function Home() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const online = useServerStatus();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [model, setModel] = useState<string | null>(null);

  // Start open on wide screens, closed (drawer) on narrow ones.
  // Persist the choice so a reload keeps the same layout.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("justsummarizer:sidebar");
      if (saved !== null) {
        setSidebarOpen(saved === "1");
      } else {
        setSidebarOpen(window.matchMedia("(min-width: 861px)").matches);
      }
    } catch {
      setSidebarOpen(window.matchMedia("(min-width: 861px)").matches);
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        "justsummarizer:sidebar",
        sidebarOpen ? "1" : "0",
      );
    } catch {
      // storage unavailable; ignore
    }
  }, [sidebarOpen]);

  // Escape closes the sidebar
  useEffect(() => {
    if (!sidebarOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setSidebarOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sidebarOpen]);

  // Selecting a chat only dismisses the sidebar on mobile (drawer mode);
  // on desktop the sidebar stays put.
  function closeOnMobile() {
    if (window.matchMedia("(max-width: 860px)").matches) {
      setSidebarOpen(false);
    }
  }
  const [dragging, setDragging] = useState(false);
  const composer = useRef<ComposerHandle>(null);
  const dragDepth = useRef(0);
  const bottom = useRef<HTMLDivElement>(null);

  const chat = state.chats.find((c) => c.id === state.activeId) ?? null;
  const busy = state.chats.some((c) =>
    c.messages.some((m) => m.status === "loading"),
  );

  // Apply the chosen theme
  useEffect(() => {
    document.documentElement.dataset.theme = state.theme;
  }, [state.theme]);

  // Keep the newest message in view
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat?.messages, chat?.id]);

  // Fetch the model name from the backend (displayed in the sidebar footer)
  useEffect(() => {
    fetch(`${API_URL}/models`)
      .then(async (r) => {
        const json = await r.json().catch(() => ({}));
        return json?.models?.[0]?.name ?? "BART";
      })
      .then(setModel)
      .catch(() => setModel("BART"));
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.shiftKey && e.key.toLowerCase() === "o") {
        // Ctrl/Cmd+Shift+O: new chat
        e.preventDefault();
        newChat();
        setSidebarOpen(false);
      }
      if (e.key.toLowerCase() === "k") {
        // Ctrl/Cmd+K: focus the composer
        e.preventDefault();
        composer.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [newChat]);

  function hasFiles(e: DragEvent) {
    return Array.from(e.dataTransfer.types).includes("Files");
  }

  function onDragEnter(e: DragEvent) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  }

  function onDragLeave(e: DragEvent) {
    if (!hasFiles(e)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  }

  function onDrop(e: DragEvent) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    composer.current?.addFiles(Array.from(e.dataTransfer.files));
  }

  return (
    <div
      className="app"
      onDragEnter={onDragEnter}
      onDragOver={(e) => hasFiles(e) && e.preventDefault()}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <Sidebar
        chats={state.chats}
        activeId={state.activeId}
        open={sidebarOpen}
        online={online}
        theme={state.theme}
        model={model}
        onClose={() => setSidebarOpen(false)}
        onNavigate={closeOnMobile}
        onNew={newChat}
        onSelect={selectChat}
        onRename={renameChat}
        onDelete={deleteChat}
        onClearAll={clearAllChats}
        onTheme={setTheme}
      />

      <div className="main">
        <header className="topbar">
          <button
            className="icon-btn menu-btn"
            onClick={() => setSidebarOpen((v) => !v)}
            aria-label={sidebarOpen ? "Close sidebar" : "Open sidebar"}
            aria-expanded={sidebarOpen}
            aria-controls="sidebar"
            title={sidebarOpen ? "Close sidebar" : "Open sidebar"}
          >
            <Icon name="menu" />
          </button>
          <span className="topbar-title">{chat?.title ?? "New chat"}</span>
        </header>

        {online === false && (
          <div className="banner" role="status">
            The Python server isn&apos;t reachable. Start it with{" "}
            <code>python -m uvicorn api:app --port 8000</code> and wait for it
            to finish loading the model.
          </div>
        )}

        <div className="thread">
          <div className="thread-inner">
            {chat && chat.messages.length > 0 ? (
              chat.messages.map((m) => (
                <MessageView
                  key={m.id}
                  message={m}
                  busy={busy}
                  onRegenerate={() => regenerate(chat.id, m.id)}
                />
              ))
            ) : (
              <div className="empty">
                <span className="logo big">
                  <Icon name="lines" size={26} />
                </span>
                <h1>What would you like to summarize?</h1>
                <p>Attach a PDF, text file, or image, or paste text below.</p>
                <div className="suggestions">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s.title}
                      className="suggestion"
                      onClick={() =>
                        s.action === "file"
                          ? composer.current?.openFilePicker()
                          : composer.current?.focus()
                      }
                    >
                      <Icon name={s.icon} size={18} />
                      <strong>{s.title}</strong>
                      <span>{s.hint}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div ref={bottom} />
          </div>
        </div>

        <Composer
          handleRef={composer}
          busy={busy}
          length={state.length}
          onLengthChange={setLength}
          onSend={({ text, files }) =>
            sendMessage({ text, files, length: state.length })
          }
          onStop={stopAll}
        />
      </div>

      {dragging && (
        <div className="drop-overlay">
          <div>
            <Icon name="paperclip" size={28} />
            <strong>Drop files to attach</strong>
            <span>PDF, TXT, MD, or images</span>
          </div>
        </div>
      )}
    </div>
  );
}
