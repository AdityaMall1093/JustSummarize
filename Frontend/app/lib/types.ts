export type Length = "short" | "medium" | "long";
export type Theme = "system" | "light" | "dark";

export type Attachment = {
  name: string;
  size: number;
  kind: "pdf" | "text" | "image";
};

export type SummaryItem = {
  source: string; // file name, or "Pasted text"
  summary?: string;
  error?: string;
};

export type Message = {
  id: string;
  role: "user" | "assistant";
  // user messages
  text?: string;
  attachments?: Attachment[];
  // assistant messages
  forId?: string; // id of the user message this answers
  items?: SummaryItem[];
  status?: "loading" | "done" | "stopped";
  length?: Length;
};

export type Chat = {
  id: string;
  title: string;
  updatedAt: number;
  messages: Message[];
};
