import os

os.environ["DATABASE_URL"] = "sqlite://"  # tests never touch PostgreSQL

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.database import Base, engine
from app.main import app
from app.services.speech_service import EngineResult, Word
from app.utils.audio import SAMPLE_RATE

SCRIPT = "namaste doston aaj hum real time speech to text test kar rahe hain".split()
WORD_LEN = 0.5  # seconds per scripted word


class FakeEngine:
    """Pretends to be Whisper: 'hears' SCRIPT at 0.5 s/word, relative to the audio it is given.

    `total_samples` must be kept up to date by the caller so the fake knows the window's
    absolute start (real Whisper sees only the window, same as here).
    """

    loaded = True
    total_samples = 0
    calls = 0

    def load(self):
        pass

    def transcribe(self, audio, language, prompt):
        self.calls += 1
        end = self.total_samples / SAMPLE_RATE
        start = end - len(audio) / SAMPLE_RATE
        words = []
        for i, w in enumerate(SCRIPT):
            ws, we = i * WORD_LEN, (i + 1) * WORD_LEN
            if ws >= start - 1e-6 and we <= end + 1e-6:
                words.append(Word(w, ws - start, we - start))
        return EngineResult(words, "hi" if language is None else language, 0.9)


class WsFakeSpeech(FakeEngine):
    """For WebSocket tests: audio length decides what is heard (no shared counter needed)."""

    def __init__(self):
        self.seen = 0

    def transcribe(self, audio, language, prompt):
        n = min(len(SCRIPT), int(len(audio) / SAMPLE_RATE / WORD_LEN))
        words = [Word(SCRIPT[i], i * WORD_LEN, (i + 1) * WORD_LEN) for i in range(n)]
        return EngineResult(words, "hi" if language is None else language, 0.9)


@pytest.fixture(autouse=True)
def _tables():
    Base.metadata.create_all(engine)
    yield
    Base.metadata.drop_all(engine)


@pytest.fixture
def client():
    with TestClient(app) as c:
        app.state.speech = WsFakeSpeech()
        yield c


@pytest.fixture
def silence():
    return lambda seconds: np.zeros(int(seconds * SAMPLE_RATE), dtype="<i2").tobytes()
