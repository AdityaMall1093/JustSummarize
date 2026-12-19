import type { Attachment, Chat, Length } from "./types";

export const ACCEPT = ".pdf,.txt,.md,.text,.png,.jpg,.jpeg,.bmp,.tiff,.webp";
export const MAX_MB = 20;
export const MAX_FILES = 5;

export const LENGTH_LABELS: Record<Length, string> = {
  short: "Short",
  medium: "Medium",
  long: "Detailed",
};

const PDF_RE = /\.pdf$/i;
const IMAGE_RE = /\.(png|jpe?g|bmp|tiff|webp)$/i;
const TEXT_RE = /\.(txt|md)$/i;
const PREVIEW_RE = /\.(png|jpe?g|webp|bmp)$/i; // formats browsers can show

export function kindOf(name: string): Attachment["kind"] {
  if (PDF_RE.test(name)) return "pdf";
  if (IMAGE_RE.test(name)) return "image";
  return "text";
}

export function canPreview(name: string): boolean {
  return PREVIEW_RE.test(name);
}

export function validateFile(file: File): string | null {
  if (
    !(
      PDF_RE.test(file.name) ||
      IMAGE_RE.test(file.name) ||
      TEXT_RE.test(file.name) ||
      /\.(text)$/i.test(file.name)
    )
  ) {
    return `"${file.name}" isn't supported. Use a PDF, TXT, MD, TEXT, or image file.`;
  }
  if (file.size === 0) return `"${file.name}" is empty.`;
  if (file.size > MAX_MB * 1024 * 1024)
    return `"${file.name}" is larger than ${MAX_MB} MB.`;
  return null;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function countWords(s: string): number {
  return s.trim().split(/\s+/).filter(Boolean).length;
}

export function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto)
    return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function exportChatsText(chats: Chat[]): string {
  if (!chats.length) return "No chats to export.\n";
  const lines: string[] = [];
  chats.forEach((c) => {
    const d = new Date(c.updatedAt);
    const title = c.title ?? "Untitled";
    const date = `${d.toLocaleDateString()} ${d.toLocaleTimeString()}`;
    lines.push(`=== ${title} (${date}) ===`);
    c.messages.forEach((m) => {
      const role = m.role === "user" ? "You" : "Assistant";
      const text = m.text ? `You: ${m.text}\n` : "";
      const attach = m.attachments && m.attachments.length > 0 ? `\nAttachments:\n${m.attachments
        .map((a) => `• ${a.kind}: ${a.name} (${formatSize(a.size)})`)
        .join("\n")}\n` : "";
      lines.push(`[${role}]${text}${attach}Summary: ${m.items?.find((i) => i.summary)?.summary ?? "none"}…`);
    });
    lines.push("");
  });
  return lines.join("\n");
}

export function downloadText(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
