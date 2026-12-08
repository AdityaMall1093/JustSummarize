"use client";

import { useEffect, useImperativeHandle, useRef, useState } from "react";
import type { ClipboardEvent, KeyboardEvent, Ref } from "react";
import type { Length } from "../lib/types";
import {
  ACCEPT,
  LENGTH_LABELS,
  MAX_FILES,
  canPreview,
  formatSize,
  validateFile,
} from "../lib/utils";
import { Icon } from "./Icon";

export type ComposerHandle = {
  addFiles: (files: File[]) => void;
  openFilePicker: () => void;
  focus: () => void;
};

type Props = {
  busy: boolean;
  length: Length;
  onLengthChange: (length: Length) => void;
  onSend: (payload: { text: string; files: File[] }) => void;
  onStop: () => void;
  handleRef: Ref<ComposerHandle>;
};

function FileChip({ file, onRemove }: { file: File; onRemove: () => void }) {
  const [thumb, setThumb] = useState<string | null>(null);

  useEffect(() => {
    if (!canPreview(file.name)) return;
    const reader = new FileReader();
    reader.onload = () => setThumb(reader.result as string);
    reader.readAsDataURL(file);
    return () => {
      reader.onload = null;
    };
  }, [file]);

  return (
    <div className="chip">
      {thumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumb} alt="" className="chip-thumb" />
      ) : (
        <span className="chip-icon">
          <Icon name="file" size={16} />
        </span>
      )}
      <span className="chip-text">
        <strong>{file.name}</strong>
        <small>{formatSize(file.size)}</small>
      </span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${file.name}`}
      >
        <Icon name="x" size={14} />
      </button>
    </div>
  );
}

export function Composer({
  busy,
  length,
  onLengthChange,
  onSend,
  onStop,
  handleRef,
}: Props) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);

  // Grow the textarea with its content (up to a limit)
  useEffect(() => {
    const el = textarea.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [text]);

  function addFiles(list: File[]) {
    if (list.length === 0) return;
    const accepted: File[] = [];
    let message: string | null = null;

    for (const f of list) {
      const problem = validateFile(f);
      if (problem) message = message ?? problem;
      else accepted.push(f);
    }

    const room = MAX_FILES - files.length;
    if (accepted.length > room)
      message = message ?? `You can attach up to ${MAX_FILES} files.`;
    if (room > 0 && accepted.length > 0)
      setFiles([...files, ...accepted.slice(0, room)]);
    setError(message);
  }

  useImperativeHandle(handleRef, () => ({
    addFiles,
    openFilePicker: () => fileInput.current?.click(),
    focus: () => textarea.current?.focus(),
  }));

  const canSend = !busy && (text.trim().length > 0 || files.length > 0);

  function submit() {
    if (!canSend) return;
    onSend({ text, files });
    setText("");
    setFiles([]);
    setError(null);
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }

  function onPaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const pasted = Array.from(e.clipboardData.files);
    if (pasted.length > 0) {
      e.preventDefault();
      addFiles(pasted);
    }
  }

  return (
    <div className="composer-wrap">
      {error && (
        <div className="composer-error" role="alert">
          <span>{error}</span>
          <button onClick={() => setError(null)} aria-label="Dismiss">
            <Icon name="x" size={14} />
          </button>
        </div>
      )}

      <div className="composer">
        {files.length > 0 && (
          <div className="chips">
            {files.map((f, i) => (
              <FileChip
                key={`${f.name}-${f.size}-${f.lastModified}-${i}`}
                file={f}
                onRemove={() => setFiles(files.filter((_, j) => j !== i))}
              />
            ))}
          </div>
        )}

        <textarea
          ref={textarea}
          value={text}
          rows={1}
          placeholder={
            files.length > 0
              ? "Add text to summarize too (optional)"
              : "Paste text to summarize, or attach a file"
          }
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
        />

        <div className="composer-bar">
          <div className="bar-left">
            <button
              type="button"
              className="icon-btn"
              onClick={() => fileInput.current?.click()}
              aria-label="Attach files"
              title="Attach PDF, text, or image files"
            >
              <Icon name="paperclip" />
            </button>
            <label className="length">
              <span>Length</span>
              <select
                value={length}
                onChange={(e) => onLengthChange(e.target.value as Length)}
              >
                {(Object.keys(LENGTH_LABELS) as Length[]).map((k) => (
                  <option key={k} value={k}>
                    {LENGTH_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {busy ? (
            <button
              className="send stop"
              onClick={onStop}
              aria-label="Stop"
              title="Stop"
            >
              <Icon name="stop" size={16} />
            </button>
          ) : (
            <button
              className="send"
              onClick={submit}
              disabled={!canSend}
              aria-label="Summarize"
              title="Summarize (Enter)"
            >
              <Icon name="send" size={16} />
            </button>
          )}
        </div>

        <input
          ref={fileInput}
          type="file"
          multiple
          accept={ACCEPT}
          hidden
          onChange={(e) => {
            addFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>

      <p className="disclaimer">
        Summaries come from a local BART model and can miss details. Enter to
        send, Shift+Enter for a new line.
      </p>
    </div>
  );
}
