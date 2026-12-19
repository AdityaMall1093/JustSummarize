"use client";

import { useState } from "react";
import type { Chat, Theme } from "../lib/types";
import { downloadText, exportChatsText } from "../lib/utils";
import { Icon } from "./Icon";

type Props = {
  chats: Chat[];
  activeId: string | null;
  open: boolean;
  online: boolean | null;
  theme: Theme;
  model: string | null;
  onClose: () => void;
  onNavigate: () => void; // closeOnMobile: dismiss drawer after picking a chat
  onNew: () => void;
  onSelect: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onTheme: (theme: Theme) => void;
};

function groupChats(chats: Chat[]) {
  // No chats on the server render, so the clock is only read in the browser
  if (chats.length === 0) return [];
  const day = 86_400_000;
  const startToday = new Date().setHours(0, 0, 0, 0);
  const groups: { label: string; chats: Chat[] }[] = [
    { label: "Today", chats: [] },
    { label: "Yesterday", chats: [] },
    { label: "Previous 7 days", chats: [] },
    { label: "Older", chats: [] },
  ];
  [...chats]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .forEach((c) => {
      if (c.updatedAt >= startToday) groups[0].chats.push(c);
      else if (c.updatedAt >= startToday - day) groups[1].chats.push(c);
      else if (c.updatedAt >= startToday - 7 * day) groups[2].chats.push(c);
      else groups[3].chats.push(c);
    });
  return groups.filter((g) => g.chats.length > 0);
}

const THEMES: {
  value: Theme;
  icon: "monitor" | "sun" | "moon";
  label: string;
}[] = [
  { value: "system", icon: "monitor", label: "System theme" },
  { value: "light", icon: "sun", label: "Light theme" },
  { value: "dark", icon: "moon", label: "Dark theme" },
];

export function Sidebar(props: Props) {
  const { chats, activeId, open, online, theme, model } = props;
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const q = query.trim().toLowerCase();
  const matchesQuery = (c: Chat) =>
    c.title.toLowerCase().includes(q) ||
    c.messages.some((m) =>
      m.attachments?.some((a) => a.name.toLowerCase().includes(q)),
    );
  const filtered = q ? chats.filter(matchesQuery) : chats;
  const groups = groupChats(filtered);

  function commitRename(id: string) {
    const title = editValue.trim();
    if (title) props.onRename(id, title);
    setEditingId(null);
  }

  return (
    <>
      {open && <div className="backdrop" onClick={props.onClose} />}
      <aside
        id="sidebar"
        className={open ? "sidebar open" : "sidebar closed"}
        aria-hidden={!open}
        inert={!open || undefined}
      >
        <div className="side-top">
          <div className="brand">
            <span className="logo">
              <Icon name="lines" size={15} />
            </span>
            JustSummarizer
          </div>
          <button
            className="icon-btn close-btn"
            onClick={props.onClose}
            aria-label="Close sidebar"
          >
            <Icon name="x" />
          </button>
        </div>

        <button
          className="new-chat"
          onClick={() => {
            props.onNew();
            props.onNavigate();
          }}
        >
          <Icon name="plus" size={16} /> New chat
        </button>

        <div className="search">
          <Icon name="search" size={15} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats"
            aria-label="Search chats"
          />
        </div>

        <nav className="chat-list" aria-label="Chats">
          {groups.length === 0 && (
            <p className="side-empty">
              {q ? "No chats match your search." : "No chats yet."}
            </p>
          )}
          {groups.map((g) => (
            <div key={g.label}>
              <div className="side-label">{g.label}</div>
              {g.chats.map((c) => (
                <div
                  key={c.id}
                  className={c.id === activeId ? "chat-row active" : "chat-row"}
                >
                  {editingId === c.id ? (
                    <input
                      className="rename"
                      autoFocus
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                      onBlur={() => commitRename(c.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") commitRename(c.id);
                        if (e.key === "Escape") setEditingId(null);
                      }}
                      aria-label="Chat name"
                    />
                  ) : confirmId === c.id ? (
                    <div className="confirm">
                      <span>Delete this chat?</span>
                      <button
                        className="icon-btn small"
                        aria-label="Confirm delete"
                        onClick={() => {
                          props.onDelete(c.id);
                          setConfirmId(null);
                        }}
                      >
                        <Icon name="check" size={15} />
                      </button>
                      <button
                        className="icon-btn small"
                        aria-label="Cancel"
                        onClick={() => setConfirmId(null)}
                      >
                        <Icon name="x" size={15} />
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        className="chat-title"
                        title={c.title}
                        onClick={() => {
                          props.onSelect(c.id);
                          props.onNavigate();
                        }}
                      >
                        {c.title}
                      </button>
                      <span className="row-actions">
                        <button
                          className="icon-btn small"
                          aria-label="Rename chat"
                          onClick={() => {
                            setEditingId(c.id);
                            setEditValue(c.title);
                          }}
                        >
                          <Icon name="edit" size={14} />
                        </button>
                        <button
                          className="icon-btn small"
                          aria-label="Delete chat"
                          onClick={() => setConfirmId(c.id)}
                        >
                          <Icon name="trash" size={14} />
                        </button>
                      </span>
                    </>
                  )}
                </div>
              ))}
            </div>
          ))}
        </nav>

        <div className="side-foot">
          {chats.length > 0 &&
            (confirmClear ? (
              <div className="confirm-clear">
                <span>Delete all chats?</span>
                <button
                  className="text-btn danger"
                  onClick={() => {
                    props.onClearAll();
                    setConfirmClear(false);
                  }}
                >
                  Delete
                </button>
                <button
                  className="text-btn"
                  onClick={() => setConfirmClear(false)}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                className="text-btn"
                onClick={() => setConfirmClear(true)}
              >
                Clear all chats
              </button>
            ))}

          <div className="foot-row">
            <div className="theme-toggle" role="group" aria-label="Theme">
              {THEMES.map((t) => (
                <button
                  key={t.value}
                  className={theme === t.value ? "active" : ""}
                  onClick={() => props.onTheme(t.value)}
                  aria-label={t.label}
                  aria-pressed={theme === t.value}
                  title={t.label}
                >
                  <Icon name={t.icon} size={15} />
                </button>
              ))}
            </div>
            <span
              className={`status ${online ? "ok" : online === false ? "off" : ""}`}
            >
              <i />
              {online === null
                ? "Checking..."
                : online
                  ? "Connected"
                  : "Offline"}
            </span>
            <span
              className="export-btn"
              onClick={() => {
                if (chats.length)
                  downloadText("justsummarizer-chats.txt", exportChatsText(chats));
                else alert("No chats to export");
              }}
            >
              Export chats
            </span>
          </div>
        </div>
        {model && (
          <div className="foot-row" style={{ marginTop: "8px", fontSize: "12px", color: var(--muted) }}>
            <span>Model: {model}</span>
          </div>
        )}
      </aside>
    </>
  );
}
