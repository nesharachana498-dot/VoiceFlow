"""faster-whisper engine + a streaming layer on top of it.

faster-whisper is an offline model, so "streaming" is emulated with a growing audio
buffer that is re-transcribed every `step` seconds (the whisper_streaming / "local
agreement" approach):

  * Each pass returns word-level timestamps for the whole buffer.
  * A word becomes COMMITTED (final, never changes) only when two consecutive passes
    agree on it. Words after the agreed prefix are the PARTIAL hypothesis and may change.
  * Once the buffer gets long, it is cut at the last committed word so inference cost
    stays bounded, and the committed tail is fed back as `initial_prompt` for continuity.

Because committed words are tracked by absolute time, overlapping windows never
re-emit text that was already committed.
"""
from __future__ import annotations

import logging
import re
import threading
from dataclasses import dataclass, field
from typing import Protocol

import numpy as np

from app.config import Settings
from app.utils.audio import SAMPLE_RATE

log = logging.getLogger(__name__)

MODES = {"auto", "en", "hi", "hinglish"}
HINGLISH_PROMPT = "Yeh ek Hinglish conversation hai, Hindi aur English mix, Roman script mein likha hua."


@dataclass(frozen=True)
class Word:
    text: str
    start: float
    end: float


@dataclass
class EngineResult:
    words: list[Word]
    language: str | None
    language_probability: float = 0.0


class Engine(Protocol):
    def transcribe(self, audio: np.ndarray, language: str | None, prompt: str | None) -> EngineResult: ...


class SpeechService:
    """Holds ONE faster-whisper model in memory for the whole process."""

    def __init__(self, settings: Settings):
        self.settings = settings
        self._model = None
        self._load_lock = threading.Lock()
        self._infer_lock = threading.Lock()  # serialise CPU/GPU inference across sessions

    @property
    def loaded(self) -> bool:
        return self._model is not None

    def load(self) -> None:
        with self._load_lock:
            if self._model is not None:
                return
            from faster_whisper import WhisperModel  # imported lazily so tests don't need it

            s = self.settings
            log.info("Loading faster-whisper model=%s device=%s compute=%s",
                     s.whisper_model_size, s.whisper_device, s.whisper_compute_type)
            self._model = WhisperModel(
                s.whisper_model_size,
                device=s.whisper_device,
                compute_type=s.whisper_compute_type,
                download_root=s.whisper_model_dir,
            )
            log.info("Model loaded")

    def transcribe(self, audio: np.ndarray, language: str | None, prompt: str | None) -> EngineResult:
        self.load()
        with self._infer_lock:
            segments, info = self._model.transcribe(
                audio,
                language=language,
                beam_size=self.settings.whisper_beam_size,
                temperature=0.0,
                word_timestamps=True,
                vad_filter=True,
                vad_parameters={"min_silence_duration_ms": 300},
                condition_on_previous_text=False,
                initial_prompt=prompt,
            )
            words = [
                Word(w.word.strip(), float(w.start), float(w.end))
                for seg in segments
                for w in (seg.words or [])
                if w.word.strip()
            ]
        return EngineResult(words, info.language, float(info.language_probability))


# --------------------------------------------------------------------------- streaming
def _norm(t: str) -> str:
    return re.sub(r"[^\w]", "", t.lower())


@dataclass
class Snapshot:
    audio: np.ndarray
    start: float  # absolute time of audio[0]
    language: str | None
    prompt: str | None

    @property
    def end(self) -> float:
        return self.start + len(self.audio) / SAMPLE_RATE


@dataclass
class Update:
    seq: int
    committed: str
    partial: str
    language: str
    final: bool = False
    duration: float = 0.0


@dataclass
class StreamingTranscriber:
    engine: Engine
    mode: str = "auto"
    step_seconds: float = 1.0
    max_window_seconds: float = 15.0

    buf: np.ndarray = field(default_factory=lambda: np.zeros(0, np.float32))
    buf_start: float = 0.0
    total_samples: int = 0
    _since_step: int = 0
    committed: list[Word] = field(default_factory=list)
    committed_end: float = 0.0
    prev_hyp: list[Word] = field(default_factory=list)
    locked_language: str | None = None
    detected_language: str | None = None
    seq: int = 0

    # -- audio in ------------------------------------------------------------------
    def add_audio(self, samples: np.ndarray) -> None:
        # concatenate() builds a NEW array, so a Snapshot taken earlier is never mutated
        self.buf = np.concatenate([self.buf, samples])
        self.total_samples += len(samples)
        self._since_step += len(samples)

    @property
    def duration(self) -> float:
        return self.total_samples / SAMPLE_RATE

    def should_step(self) -> bool:
        return self._since_step >= self.step_seconds * SAMPLE_RATE and len(self.buf) >= 0.5 * SAMPLE_RATE

    # -- the three phases (snapshot -> infer -> apply) -------------------------------
    def snapshot(self) -> Snapshot:
        self._since_step = 0
        if self.mode == "hinglish":
            lang = "hi"
        elif self.mode in ("en", "hi"):
            lang = self.mode
        else:
            lang = self.locked_language  # None until detected
        tail = " ".join(w.text for w in self.committed[-40:])[-200:]
        prompt = " ".join(p for p in (HINGLISH_PROMPT if self.mode == "hinglish" else "", tail) if p) or None
        return Snapshot(self.buf, self.buf_start, lang, prompt)

    def infer(self, snap: Snapshot) -> EngineResult:
        return self.engine.transcribe(snap.audio, snap.language, snap.prompt)

    def apply(self, snap: Snapshot, res: EngineResult, final: bool = False) -> Update:
        if res.language:
            self.detected_language = res.language
        if self.mode == "auto" and self.locked_language is None and res.words and len(snap.audio) >= 2 * SAMPLE_RATE:
            self.locked_language = res.language  # avoid flip-flopping between windows

        hyp = [
            Word(w.text, w.start + snap.start, w.end + snap.start)
            for w in res.words
            if (w.start + w.end) / 2 + snap.start > self.committed_end  # skip already-committed
        ]
        if final:
            n = len(hyp)
        else:
            n = 0
            for a, b in zip(self.prev_hyp, hyp):
                if _norm(a.text) != _norm(b.text):
                    break
                n += 1
        self._commit(hyp[:n])
        rest = hyp[n:]

        # keep inference cost bounded
        if not final and snap.end - self.buf_start > self.max_window_seconds:
            forced = [w for w in rest if w.end < snap.end - 3.0]
            if self.committed_end <= self.buf_start and forced:
                self._commit(forced)  # speech with no agreement for a whole window
                rest = rest[len(forced):]
            cut = self.committed_end if self.committed_end > self.buf_start else snap.end - 2.0
            self._cut(cut)

        self.prev_hyp = rest
        self.seq += 1
        return Update(
            seq=self.seq,
            committed=self.committed_text,
            partial="" if final else " ".join(w.text for w in rest),
            language=self.language,
            final=final,
            duration=self.duration,
        )

    # -- convenience for tests / sync use --------------------------------------------
    def step(self) -> Update:
        snap = self.snapshot()
        return self.apply(snap, self.infer(snap))

    def finish(self) -> Update:
        if len(self.buf) >= 0.3 * SAMPLE_RATE:
            snap = self.snapshot()
            return self.apply(snap, self.infer(snap), final=True)
        return self.finalize_without_inference()

    def finalize_without_inference(self) -> Update:
        # nothing (meaningful) left to decode: whatever was agreed on is the answer
        self._commit(self.prev_hyp)
        self.prev_hyp = []
        self.seq += 1
        return Update(self.seq, self.committed_text, "", self.language, True, self.duration)

    # -- helpers ---------------------------------------------------------------------
    @property
    def committed_text(self) -> str:
        return " ".join(w.text for w in self.committed)

    @property
    def language(self) -> str:
        if self.mode == "hinglish":
            return "hinglish"
        if self.mode in ("en", "hi"):
            return self.mode
        return self.locked_language or self.detected_language or "unknown"

    def _commit(self, words: list[Word]) -> None:
        if words:
            self.committed.extend(words)
            self.committed_end = max(self.committed_end, words[-1].end)

    def _cut(self, t: float) -> None:
        idx = max(0, int((t - self.buf_start) * SAMPLE_RATE))
        self.buf = self.buf[idx:]
        self.buf_start += idx / SAMPLE_RATE
