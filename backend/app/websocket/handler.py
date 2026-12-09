"""WS /ws/transcribe  — one independent StreamingTranscriber per connection.

Client -> server
  text   {"type":"start","language":"auto|en|hi|hinglish","sample_rate":16000}
  binary raw PCM16 little-endian mono 16 kHz frames (ordering is guaranteed by WebSocket/TCP)
  text   {"type":"stop"}   |   {"type":"ping"}

Server -> client
  {"type":"ready","session_id":str,"sample_rate":16000}
  {"type":"partial","seq":int,"committed":str,"partial":str,"language":str,"duration":float}
  {"type":"final","text":str,"language":str,"duration":float}
  {"type":"error","code":str,"message":str,"fatal":bool}
  {"type":"pong"}
"""
import asyncio
import json
import logging
import uuid
from typing import Literal

from fastapi import WebSocket
from pydantic import BaseModel, Field, ValidationError
from starlette.websockets import WebSocketDisconnect

from app.config import Settings
from app.services.speech_service import StreamingTranscriber
from app.utils.audio import SAMPLE_RATE, InvalidAudio, pcm16_to_float32

log = logging.getLogger(__name__)
_active: set[str] = set()


class ClientMessage(BaseModel):
    type: Literal["start", "stop", "ping"]
    language: Literal["auto", "en", "hi", "hinglish"] = "auto"
    sample_rate: int = Field(default=SAMPLE_RATE)


async def handle_transcribe(ws: WebSocket, speech, settings: Settings) -> None:
    await ws.accept()
    sid = uuid.uuid4().hex[:8]
    closed = False

    async def send(payload: dict) -> None:
        nonlocal closed
        if closed:
            return
        try:
            await ws.send_json(payload)
        except Exception:  # client already gone
            closed = True

    async def error(code: str, message: str, fatal: bool = False) -> None:
        await send({"type": "error", "code": code, "message": message, "fatal": fatal})

    if len(_active) >= settings.max_sessions:
        await error("busy", "Server is at capacity. Try again shortly.", fatal=True)
        await ws.close(code=1013)
        return

    _active.add(sid)
    tr: StreamingTranscriber | None = None
    inflight: asyncio.Task | None = None
    log.info("ws[%s] connected (%d active)", sid, len(_active))

    async def run_step() -> None:
        try:
            snap = tr.snapshot()
            res = await asyncio.to_thread(tr.infer, snap)  # never block the event loop
            u = tr.apply(snap, res)
            await send({"type": "partial", "seq": u.seq, "committed": u.committed,
                        "partial": u.partial, "language": u.language, "duration": round(u.duration, 2)})
        except Exception:
            log.exception("ws[%s] inference failed", sid)
            await error("inference_failed", "Speech recognition failed for one audio window.")

    async def finish() -> None:
        nonlocal inflight
        if inflight:
            await inflight
        try:
            snap = tr.snapshot()
            if len(snap.audio) >= 0.3 * SAMPLE_RATE:
                res = await asyncio.to_thread(tr.infer, snap)
                u = tr.apply(snap, res, final=True)
            else:
                u = tr.finalize_without_inference()
            await send({"type": "final", "text": u.committed, "language": u.language,
                        "duration": round(u.duration, 2)})
        except Exception:
            log.exception("ws[%s] finalisation failed", sid)
            await error("inference_failed", "Could not finalise the transcription.", fatal=True)

    try:
        while True:
            msg = await ws.receive()
            if msg["type"] == "websocket.disconnect":
                break

            if msg.get("bytes") is not None:
                if tr is None:
                    await error("not_started", "Send a start message before audio.")
                    continue
                try:
                    samples = pcm16_to_float32(msg["bytes"], settings.max_frame_bytes)
                except InvalidAudio as e:
                    await error("invalid_audio", str(e))
                    continue
                tr.add_audio(samples)
                if tr.duration > settings.max_session_seconds:
                    await error("too_long", "Maximum recording length reached.")
                    break
                if tr.should_step() and (inflight is None or inflight.done()):
                    inflight = asyncio.create_task(run_step())
                continue

            raw = msg.get("text")
            if raw is None:
                continue
            try:
                m = ClientMessage.model_validate(json.loads(raw))
            except (json.JSONDecodeError, ValidationError, TypeError):
                await error("invalid_message", "Malformed or unknown message.")
                continue

            if m.type == "ping":
                await send({"type": "pong"})
            elif m.type == "start":
                if tr is not None:
                    await error("already_started", "Session already started.")
                elif m.sample_rate != SAMPLE_RATE:
                    await error("bad_sample_rate", f"Only {SAMPLE_RATE} Hz audio is supported.")
                else:
                    try:
                        await asyncio.to_thread(speech.load)  # first use downloads/loads the model
                    except Exception:
                        log.exception("model load failed")
                        await error("model_unavailable", "Speech model could not be loaded.", fatal=True)
                        break
                    tr = StreamingTranscriber(
                        speech, m.language, settings.stream_step_seconds, settings.stream_max_window_seconds
                    )
                    await send({"type": "ready", "session_id": sid, "sample_rate": SAMPLE_RATE})
            elif m.type == "stop":
                if tr is None:
                    await error("not_started", "Nothing to stop.")
                    continue
                await finish()
                break
    except WebSocketDisconnect:
        pass
    except RuntimeError:  # receive() after disconnect
        pass
    except Exception:
        log.exception("ws[%s] unexpected error", sid)
        await error("internal_error", "Unexpected server error.", fatal=True)
    finally:
        if inflight and not inflight.done():
            inflight.cancel()
        _active.discard(sid)
        log.info("ws[%s] closed (%d active)", sid, len(_active))
        try:
            await ws.close()
        except Exception:
            pass
