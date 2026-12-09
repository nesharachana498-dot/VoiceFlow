import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.config import get_settings
from app.database import engine
from app.routes import transcriptions
from app.services.speech_service import SpeechService
from app.websocket.handler import handle_transcribe

settings = get_settings()
logging.basicConfig(level=settings.log_level, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("voiceflow")


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.speech = SpeechService(settings)
    if settings.whisper_preload:
        import asyncio

        await asyncio.to_thread(app.state.speech.load)
    yield
    engine.dispose()


app = FastAPI(title="VoiceFlow AI", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(transcriptions.router)


@app.middleware("http")
async def log_requests(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    log.info("%s %s -> %s (%.0f ms)", request.method, request.url.path, response.status_code,
             (time.perf_counter() - start) * 1000)
    return response


@app.get("/api/health", tags=["health"])
def health():
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        db = "ok"
    except Exception:
        log.exception("health: database check failed")
        db = "error"
    return {"status": "ok" if db == "ok" else "degraded", "database": db,
            "model": settings.whisper_model_size, "model_loaded": app.state.speech.loaded}


@app.websocket("/ws/transcribe")
async def ws_transcribe(ws: WebSocket):
    await handle_transcribe(ws, ws.app.state.speech, settings)
