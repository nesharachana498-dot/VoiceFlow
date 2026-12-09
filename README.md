# VoiceFlow AI

Real-time multilingual (Hindi · English · Hinglish) speech-to-text, powered by a **self-hosted
[faster-whisper](https://github.com/SYSTRAN/faster-whisper)** model. Speak into the browser, see text appear
within a couple of seconds, save it to PostgreSQL, and manage the history from a dashboard. No paid STT APIs.

## Features
- Live transcription over WebSocket; words are **committed** (final) or **partial** (may still change) and shown differently.
- Auto language detection, or force English / Hindi (Devanagari) / Hinglish (Roman script).
- Start / pause / resume / stop, live waveform, timer, mic-permission and device error handling.
- Copy, clear, edit, save (auto-save on stop is optional).
- Dashboard: total count, search, filter by language and date range, pagination, create / view / edit / delete (with confirmation), created & modified timestamps.
- Light / dark mode, responsive layout, loading / error / empty states.

## Architecture

```mermaid
flowchart LR
  Mic[Microphone] --> W[AudioWorklet<br/>16 kHz mono PCM16]
  W -->|binary frames| WS[(WebSocket<br/>/ws/transcribe)]
  subgraph Backend [FastAPI]
    WS --> H[handler.py<br/>per-session state]
    H --> ST[StreamingTranscriber<br/>buffer + local agreement]
    ST -->|worker thread| FW[faster-whisper<br/>loaded once]
    REST[REST /api/transcriptions] --> SVC[transcription_service] --> DB[(PostgreSQL)]
  end
  H -->|partial / final JSON| UI[React UI]
  UI -->|save / CRUD| REST
```

### How "streaming" works with a non-streaming model
Whisper decodes whole windows, so `StreamingTranscriber` (`backend/app/services/speech_service.py`) emulates streaming:

1. Incoming PCM is appended to a rolling buffer. Every `STREAM_STEP_SECONDS` (1 s) the buffer is transcribed with **word timestamps**.
2. A word is **committed** only if two consecutive passes agree on it (the "local agreement" policy). Remaining words are the **partial** hypothesis.
3. Committed words are tracked by *absolute time*, so overlapping windows can never re-emit them → no duplicates.
4. When the buffer exceeds `STREAM_MAX_WINDOW_SECONDS` it is cut at the last committed word, keeping latency bounded; the committed tail is passed as `initial_prompt` for sentence continuity.
5. On **stop**, the remaining buffer is decoded once more and everything is committed → the **final** message.
6. The server always sends the *full* committed text and the UI **replaces** (never appends) → no duplicate words on screen.

Inference runs in a worker thread (`asyncio.to_thread`) under a lock, so the event loop and other sessions stay responsive.
Language is detected on the first ≥2 s window and then **locked** so it doesn't flip mid-sentence.

Audio never goes through `MediaRecorder`: an AudioWorklet captures raw samples (AudioContext at 16 kHz, linear resampling fallback), converted to PCM16 in the browser, so the server needs no ffmpeg/decoding step.

## Tech stack
React 18 + Vite + TypeScript + Tailwind + lucide-react · FastAPI + WebSockets · faster-whisper · SQLAlchemy 2 + Pydantic 2 + Alembic · PostgreSQL 16 · Docker Compose.

## Folder structure
```
backend/app/{main,config,database}.py
backend/app/models | schemas | routes | services | websocket | utils
backend/alembic/versions/0001_create_transcriptions.py
backend/tests/                      # pytest suite
frontend/src/{components,pages,hooks,services,types,utils}
frontend/public/pcm-worklet.js      # audio-thread capture
docker-compose.yml  .env.example
```

## Quick start (Docker)
```bash
cp .env.example .env          # set POSTGRES_PASSWORD
docker compose up --build
```
- App: http://localhost:3000  · API docs: http://localhost:8000/docs
- First recording downloads the model into the `models` volume (small ≈ 460 MB) — expect a one-time delay; set `WHISPER_PRELOAD=true` to load at startup.
- Migrations run automatically on backend start. Data persists in the `pgdata` volume.

> Browsers only allow microphone access on **HTTPS or localhost**. Opening `http://<server-ip>:3000` from another machine will not work; put a TLS proxy in front.

## Local development (no Docker)
Prereqs: Python 3.11+, Node 20+, PostgreSQL 14+.
```bash
# database
createdb voiceflow            # or any DB; set DATABASE_URL in .env accordingly
cp .env.example .env

# backend
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000

# frontend (second terminal)
cd frontend && npm install && npm run dev      # http://localhost:5173 (proxies /api and /ws to :8000)
```
Pre-download a model (optional): `python -c "from faster_whisper import WhisperModel; WhisperModel('small', compute_type='int8')"`.

## Whisper configuration
| Env var | Default | Notes |
|---|---|---|
| `WHISPER_MODEL_SIZE` | `small` | `tiny`/`base` = fast but weak Hindi; `small` = practical CPU default; `medium`/`large-v3` for accuracy (GPU recommended) |
| `WHISPER_DEVICE` | `cpu` | `cuda` for NVIDIA GPU |
| `WHISPER_COMPUTE_TYPE` | `int8` | GPU: `float16` or `int8_float16` |

**GPU setup:** `WHISPER_DEVICE=cuda`, `WHISPER_COMPUTE_TYPE=float16`, `WHISPER_MODEL_SIZE=large-v3` (or `medium`), use a CUDA-enabled base image (e.g. `nvidia/cuda:12.x-cudnn9-runtime`) and uncomment the `deploy` GPU block in `docker-compose.yml`. Then `STREAM_STEP_SECONDS=0.5` gives snappier partials.

## API
| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | `{status, database, model, model_loaded}` |
| POST | `/api/transcriptions` | body `{transcription, language?, duration?}` → 201 |
| GET | `/api/transcriptions` | query `page, page_size(≤100), q, language, date_from, date_to` → `{items,total,page,page_size}` (newest first) |
| GET | `/api/transcriptions/{id}` | 404 if missing, 422 if id isn't an integer |
| PUT | `/api/transcriptions/{id}` | partial update; `updated_at` refreshed |
| DELETE | `/api/transcriptions/{id}` | 204 |

Table `transcriptions(id, transcription TEXT, language VARCHAR(16), duration FLOAT NULL, created_at, updated_at)`. Audio is **not** stored.

## WebSocket protocol — `WS /ws/transcribe`
One connection = one independent session.

| Direction | Frame | Meaning |
|---|---|---|
| C→S | text `{"type":"start","language":"auto\|en\|hi\|hinglish","sample_rate":16000}` | begin; server loads the model if needed |
| S→C | `{"type":"ready","session_id","sample_rate":16000}` | send audio now |
| C→S | **binary** raw PCM16-LE mono 16 kHz (≤ 64 000 bytes/frame) | audio, in order |
| S→C | `{"type":"partial","seq","committed","partial","language","duration"}` | `committed` is final (full text so far); `partial` may change |
| C→S | `{"type":"stop"}` | flush & finalise |
| S→C | `{"type":"final","text","language","duration"}` | then server closes |
| C→S / S→C | `{"type":"ping"}` / `{"type":"pong"}` | keepalive |
| S→C | `{"type":"error","code","message","fatal"}` | codes: `invalid_message`, `invalid_audio`, `not_started`, `already_started`, `bad_sample_rate`, `too_long`, `inference_failed`, `model_unavailable`, `busy`, `internal_error` |

Non-fatal errors (bad frame, malformed JSON) never end the session. `MAX_SESSIONS` limits concurrent recordings (excess → `busy`).
**Pause** = the client simply stops sending audio. A connection dropped mid-recording cannot be resumed (the server buffer dies with it); the UI keeps the text so far so it can be saved.

## Testing
```bash
cd backend && pip install -r requirements-dev.txt && pytest -q      # uses in-memory SQLite + a scripted fake engine
RUN_WHISPER_TESTS=1 WHISPER_MODEL_SIZE=tiny pytest tests/test_speech_service.py   # real model (downloads it)
cd frontend && npm run build                                          # typecheck + production build
```
Covered: health, create/list/search/filter/update/delete, invalid IDs & payloads, WebSocket connect → stream → stop, invalid/odd/oversized audio, audio-before-start, malformed messages, independent concurrent sessions, abrupt disconnect, streaming-layer invariants (no duplicates, committed text only grows, window trimming, language lock).

### Manual speech tests (with a real model)
Use a quiet room, speak at a normal pace, check each language mode:
1. **English** — *"The quarterly report is ready and I will share it after lunch."* Mode: English. Expect one clean sentence, no repeated words.
2. **Hindi** — *"आज मौसम बहुत अच्छा है, चलो बाहर घूमने चलते हैं।"* Mode: Hindi → Devanagari output.
3. **Hinglish** — *"Kal meeting hai, but mujhe presentation abhi tak ready karni hai."* Mode: Hinglish (Roman script) — or Auto/Hindi to compare. Mixed speech is Whisper's weakest area; `small`+ is recommended.
4. **Continuity** — talk for 60 s without pausing: text should grow smoothly; earlier text must not change once shown in the dark colour.
5. **Pause/Resume**, **Stop** (last words must appear), **mic blocked** (clear error), **kill backend mid-recording** (error banner, text kept, Save still works).

## Deployment
- **Database:** managed PostgreSQL (Neon, Supabase, Railway, RDS…). Set `DATABASE_URL=postgresql+psycopg2://user:pass@host/db?sslmode=require`.
- **Backend (needs RAM/CPU — see below):** any VM/container host (AWS EC2/ECS, GCP Compute Engine/Cloud Run with ≥4 GB, Hetzner, DigitalOcean, Fly.io, Railway). Simplest: a VM with Docker → `docker compose up -d --build backend`, TLS via Caddy/nginx/Cloudflare so `wss://` works. Run **one** uvicorn worker (the model lives in-process); scale vertically or add instances.
  Set `CORS_ORIGINS=https://your-frontend.vercel.app` and mount a volume at `/models`.
- **Frontend on Vercel:** root directory `frontend`, framework Vite, env `VITE_API_URL=https://api.example.com` and `VITE_WS_URL=wss://api.example.com/ws/transcribe`. `vercel.json` handles SPA routing. (Alternatively serve everything from the compose stack on one VM — simplest, no CORS.)

### Free-tier limits (important)
Whisper is CPU/RAM hungry. `small` int8 needs roughly 1.5–2.5 GB RAM and ~2+ vCPU for near-real-time; `base` ≈ 1 GB; `tiny` ≈ 0.5 GB. Free tiers (Render 512 MB, Fly/Railway free credit, Heroku-style dynos, Cloud Run default 512 MB) will OOM or lag with `small`, and they sleep when idle (cold start + model reload). For a free demo use `WHISPER_MODEL_SIZE=tiny|base` and expect reduced Hindi/Hinglish accuracy, or use a free-tier VM with ≥4 GB (e.g. Oracle Cloud Always-Free ARM). Vercel serverless **cannot** host the backend (no persistent WebSockets or model memory).

## Known limitations
- Latency is ~1–3 s on CPU (window + agreement); the last 1–2 words stay "partial" until the next window.
- Hinglish quality depends on model size; Roman-script output is steered with a prompt, not guaranteed. Auto mode locks the language after the first window, so switching languages mid-recording is better handled with Hinglish mode.
- One model instance serializes inference: many concurrent users on CPU will see higher latency (`MAX_SESSIONS` protects the server).
- No authentication (out of scope for the MVP); history is global. Sessions can't resume after a network drop.
- Resampling fallback is linear (only used when the browser refuses a 16 kHz AudioContext).

## Verification status
| Item | Status |
|---|---|
| Backend pytest suite (19 tests) | ✅ passed |
| Alembic migration (SQLite up/down; PostgreSQL SQL generated offline) | ✅ / not run against a live Postgres |
| Real uvicorn: health, CRUD with Hindi text, WS clean failure when model missing | ✅ |
| Frontend typecheck + production build | ✅ |
| Real Whisper transcription of Hindi/English/Hinglish speech | ⚠️ **not run** (model download was blocked where this was built) — use the manual tests above |
| Browser mic / AudioWorklet / waveform / UI behaviour | ⚠️ **not run** in a browser |
| `docker compose up --build`, nginx proxy, Vercel & cloud deploy | ⚠️ **not run** (no Docker available); configs reviewed only |
