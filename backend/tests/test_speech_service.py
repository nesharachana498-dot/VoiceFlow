"""Integration test against the real model. Skipped unless RUN_WHISPER_TESTS=1 (needs a model download)."""
import os

import numpy as np
import pytest

from app.config import Settings
from app.services.speech_service import SpeechService

pytestmark = pytest.mark.skipif(os.getenv("RUN_WHISPER_TESTS") != "1", reason="set RUN_WHISPER_TESTS=1")


def test_model_loads_and_handles_silence():
    svc = SpeechService(Settings(whisper_model_size=os.getenv("WHISPER_MODEL_SIZE", "tiny")))
    res = svc.transcribe(np.zeros(16000 * 2, np.float32), None, None)
    assert res.words == []
    assert svc.loaded
