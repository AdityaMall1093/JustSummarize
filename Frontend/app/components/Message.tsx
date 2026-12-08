"use client";

import { useState } from "react";
import type { Message } from "../lib/types";
import {
  LENGTH_LABELS,
  countWords,
  downloadText,
  formatSize,
} from "../lib/utils";
import { Icon } from "./Icon";

function UserMessage({ message }: { message: Message }) {
  return (
    <div className="msg user">
      <div className="bubble">
        {message.attachments && message.attachments.length > 0 && (
          <div className="attach-list">
            {message.attachments.map((a, i) => (
              <div className="attach" key={i}>
                <Icon name={a.kind === "image" ? "image" : "file"} size={15} />
                <span className="attach-name">{a.name}</span>
                <small>{formatSize(a.size)}</small>
              </div>
            ))}
          </div>
        )}
        {message.text && <p className="user-text">{message.text}</p>}
      </div>
    </div>
  );
}

function AssistantMessage({
  message,
  busy,
  onRegenerate,
}: {
  message: Message;
  busy: boolean;
  onRegenerate: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const items = message.items ?? [];
  const finished = message.status !== "loading";
  const summaries = items.filter((i) => i.summary);
  const labelled =
    items.length > 1 || items.some((i) => i.source !== "Pasted text");

  const fullText = summaries
    .map((i) => (labelled ? `${i.source}\n${i.summary}` : i.summary))
    .join("\n\n");
  const words = countWords(summaries.map((i) => i.summary ?? "").join(" "));

  async function copy() {
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable; ignore
    }
  }

  return (
    <div className="msg assistant">
      <span className="avatar">
        <Icon name="lines" size={15} />
      </span>
      <div className="msg-body">
        {items.map((it, i) => (
          <div key={i} className="result-item">
            {labelled && (
              <div className="source">
                <Icon name="file" size={14} /> {it.source}
              </div>
            )}
            {it.summary && <p className="summary">{it.summary}</p>}
            {it.error && <p className="item-error">{it.error}</p>}
          </div>
        ))}

        {message.status === "loading" && (
          <div className="thinking">
            <span className="dots">
              <i />
              <i />
              <i />
            </span>
            Summarizing...
          </div>
        )}

        {message.status === "stopped" && <p className="stopped">Stopped.</p>}

        {finished && (
          <div className="msg-actions">
            {summaries.length > 0 && (
              <>
                <button
                  className="icon-btn small"
                  onClick={copy}
                  aria-label="Copy summary"
                  title="Copy"
                >
                  <Icon name={copied ? "check" : "copy"} size={15} />
                </button>
                <button
                  className="icon-btn small"
                  onClick={() => downloadText("summary.txt", fullText)}
                  aria-label="Download summary"
                  title="Download as .txt"
                >
                  <Icon name="download" size={15} />
                </button>
              </>
            )}
            <button
              className="icon-btn small"
              onClick={onRegenerate}
              disabled={busy}
              aria-label="Regenerate summary"
              title="Regenerate (uses the current length setting)"
            >
              <Icon name="refresh" size={15} />
            </button>
            {summaries.length > 0 && (
              <span className="meta">
                {LENGTH_LABELS[message.length ?? "medium"]} &middot; {words}{" "}
                words
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function MessageView(props: {
  message: Message;
  busy: boolean;
  onRegenerate: () => void;
}) {
  return props.message.role === "user" ? (
    <UserMessage message={props.message} />
  ) : (
    <AssistantMessage {...props} />
  );
}
