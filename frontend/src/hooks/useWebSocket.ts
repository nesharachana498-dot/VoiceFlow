import { useCallback, useEffect, useRef, useState } from "react";
import { TranscribeSocket } from "../services/websocket";
import type { LanguageMode, ServerMessage } from "../types/transcription";

export type WsStatus = "idle" | "connecting" | "live" | "finalizing" | "done" | "error";

export interface LiveState {
  status: WsStatus;
  committed: string;
  partial: string;
  language: string;
  duration: number;
  error: string | null;
  notice: string | null;
  final: { text: string; language: string; duration: number } | null;
}

const initial: LiveState = {
  status: "idle", committed: "", partial: "", language: "unknown", duration: 0,
  error: null, notice: null, final: null,
};

/**
 * The server sends the FULL committed text on every update, so the UI *replaces* its state
 * instead of appending. That is what guarantees no duplicated words from overlapping windows.
 */
export function useTranscribeSocket() {
  const sock = useRef<TranscribeSocket | null>(null);
  const [state, setState] = useState<LiveState>(initial);
  const statusRef = useRef<WsStatus>("idle");
  const set = useCallback((patch: Partial<LiveState>) => {
    if (patch.status) statusRef.current = patch.status;
    setState((s) => ({ ...s, ...patch }));
  }, []);

  const onMessage = useCallback((m: ServerMessage) => {
    switch (m.type) {
      case "ready": set({ status: "live", notice: null }); break;
      case "partial":
        if (statusRef.current === "live" || statusRef.current === "finalizing")
          set({ committed: m.committed, partial: m.partial, language: m.language, duration: m.duration });
        break;
      case "final":
        set({ status: "done", committed: m.text, partial: "", language: m.language, duration: m.duration,
              final: { text: m.text, language: m.language, duration: m.duration } });
        break;
      case "error":
        if (m.fatal) set({ status: "error", error: m.message });
        else set({ notice: m.message });
        break;
    }
  }, [set]);

  const open = useCallback((language: LanguageMode) => {
    sock.current?.close();
    setState({ ...initial, status: "connecting" });
    statusRef.current = "connecting";
    const s = new TranscribeSocket(language, {
      onMessage,
      onConnectFailed: () => set({ status: "error", error: "Could not connect to the transcription server." }),
      onClose: (clean) => {
        if (!clean && statusRef.current !== "done")
          set({ status: "error", error: "Connection lost. Your text so far is kept — you can still save it." });
      },
    });
    sock.current = s;
    s.connect();
  }, [onMessage, set]);

  const sendAudio = useCallback((c: Int16Array) => sock.current?.sendAudio(c), []);
  const stop = useCallback(() => {
    if (statusRef.current === "live" || statusRef.current === "connecting") {
      set({ status: "finalizing" });
      sock.current?.stop();
    }
  }, [set]);
  const abort = useCallback(() => { sock.current?.close(); sock.current = null; }, []);
  const reset = useCallback(() => { abort(); setState(initial); statusRef.current = "idle"; }, [abort]);

  useEffect(() => () => sock.current?.close(), []);
  return { ...state, open, sendAudio, stop, abort, reset, set };
}
