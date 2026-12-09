import type { Transcription, TranscriptionList } from "../types/transcription";

const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? "";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      headers: { "Content-Type": "application/json" },
      ...init,
    });
  } catch {
    throw new ApiError(0, "Cannot reach the server. Check your connection and try again.");
  }
  if (!res.ok) {
    let msg = res.status === 404 ? "Transcription not found." : "Something went wrong. Please try again.";
    if (res.status === 422) msg = "The text or fields you entered are not valid.";
    throw new ApiError(res.status, msg);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

export interface ListParams {
  page?: number;
  page_size?: number;
  q?: string;
  language?: string;
  date_from?: string;
  date_to?: string;
}

export const api = {
  list(params: ListParams = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => v !== undefined && v !== "" && qs.set(k, String(v)));
    return request<TranscriptionList>(`/api/transcriptions?${qs}`);
  },
  get: (id: number | string) => request<Transcription>(`/api/transcriptions/${id}`),
  create: (body: { transcription: string; language: string; duration?: number | null }) =>
    request<Transcription>("/api/transcriptions", { method: "POST", body: JSON.stringify(body) }),
  update: (id: number, body: Partial<{ transcription: string; language: string; duration: number }>) =>
    request<Transcription>(`/api/transcriptions/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  remove: (id: number) => request<void>(`/api/transcriptions/${id}`, { method: "DELETE" }),
};
