import type { Length } from "./types";

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export async function checkHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/health`);
    return res.ok;
  } catch {
    return false;
  }
}

export async function summarizeOne(
  input: { file?: File; text?: string; length: Length },
  signal?: AbortSignal,
): Promise<string> {
  const form = new FormData();
  if (input.file) form.append("file", input.file);
  else form.append("text", input.text ?? "");
  form.append("length", input.length);

  let res: Response;
  try {
    res = await fetch(`${API_URL}/summarize`, {
      method: "POST",
      body: form,
      signal,
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new Error(
      "Can't reach the API. Make sure the Python server is running on port 8000.",
    );
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const detail = body?.detail;
    throw new Error(
      typeof detail === "string" ? detail : `Request failed (${res.status}).`,
    );
  }

  const data = (await res.json()) as { summary: string };
  return data.summary;
}
