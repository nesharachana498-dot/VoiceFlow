export interface Transcription {
  id: number;
  transcription: string;
  language: string;
  duration: number | null;
  created_at: string;
  updated_at: string;
}

export interface TranscriptionList {
  items: Transcription[];
  total: number;
  page: number;
  page_size: number;
}

export type LanguageMode = "auto" | "en" | "hi" | "hinglish";

export type ServerMessage =
  | { type: "ready"; session_id: string; sample_rate: number }
  | { type: "partial"; seq: number; committed: string; partial: string; language: string; duration: number }
  | { type: "final"; text: string; language: string; duration: number }
  | { type: "error"; code: string; message: string; fatal: boolean }
  | { type: "pong" };
