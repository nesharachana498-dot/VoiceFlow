import type { LanguageMode, ServerMessage } from "../types/transcription";

const wsUrl = () => {
  const explicit = import.meta.env.VITE_WS_URL as string | undefined;
  if (explicit) return explicit;
  return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/transcribe`;
};

export interface SocketHandlers {
  onMessage: (m: ServerMessage) => void;
  /** Connection ended. `clean` is true if we asked for it (after stop). */
  onClose: (clean: boolean) => void;
  onConnectFailed: () => void;
}

/**
 * Thin wrapper around one recording session's WebSocket.
 *  - retries the *initial* connection with backoff (a mid-recording drop cannot be resumed,
 *    because the server-side audio buffer belongs to the dead connection)
 *  - queues audio produced while the socket / model is still starting (max ~30 s)
 *  - keepalive pings so proxies do not drop idle connections
 */
export class TranscribeSocket {
  private ws: WebSocket | null = null;
  private ready = false;
  private closedByUs = false;
  private pending: Int16Array[] = [];
  private pendingSamples = 0;
  private ping?: number;

  constructor(private language: LanguageMode, private h: SocketHandlers, private retries = 3) {}

  connect(attempt = 0) {
    const ws = new WebSocket(wsUrl());
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    let opened = false;

    ws.onopen = () => {
      opened = true;
      ws.send(JSON.stringify({ type: "start", language: this.language, sample_rate: 16000 }));
      this.ping = window.setInterval(() => ws.readyState === 1 && ws.send('{"type":"ping"}'), 20000);
    };
    ws.onmessage = (e) => {
      if (typeof e.data !== "string") return;
      let msg: ServerMessage;
      try {
        msg = JSON.parse(e.data) as ServerMessage;
      } catch {
        return;
      }
      if (msg.type === "ready") {
        this.ready = true;
        this.pending.forEach((c) => ws.send(c.buffer as ArrayBuffer));
        this.pending = [];
        this.pendingSamples = 0;
      }
      this.h.onMessage(msg);
    };
    ws.onclose = () => {
      window.clearInterval(this.ping);
      if (this.closedByUs) return this.h.onClose(true);
      if (!opened && attempt < this.retries) {
        window.setTimeout(() => !this.closedByUs && this.connect(attempt + 1), 500 * 2 ** attempt);
      } else if (!opened) {
        this.h.onConnectFailed();
      } else {
        this.h.onClose(false);
      }
    };
  }

  sendAudio(chunk: Int16Array) {
    if (this.ready && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(chunk.buffer as ArrayBuffer);
    } else if (this.pendingSamples < 16000 * 30) {
      this.pending.push(chunk);
      this.pendingSamples += chunk.length;
    }
  }

  stop() {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send('{"type":"stop"}');
  }

  close() {
    this.closedByUs = true;
    window.clearInterval(this.ping);
    this.ws?.close();
  }
}
