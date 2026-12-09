import numpy as np

from app.services.speech_service import StreamingTranscriber
from app.utils.audio import SAMPLE_RATE
from tests.conftest import SCRIPT, FakeEngine


def _run(max_window=15.0, total_seconds=None, chunk=0.25):
    total_seconds = total_seconds or len(SCRIPT) * 0.5 + 1
    eng = FakeEngine()
    tr = StreamingTranscriber(eng, "auto", step_seconds=1.0, max_window_seconds=max_window)
    updates = []
    for _ in range(int(total_seconds / chunk)):
        tr.add_audio(np.zeros(int(chunk * SAMPLE_RATE), np.float32))
        eng.total_samples = tr.total_samples
        if tr.should_step():
            updates.append(tr.step())
    eng.total_samples = tr.total_samples
    return tr, updates, tr.finish()


def test_final_text_has_no_duplicates_or_gaps():
    _, _, final = _run()
    assert final.final and final.committed.split() == SCRIPT


def test_committed_text_only_grows_and_is_a_prefix_of_final():
    _, updates, final = _run()
    prev = ""
    for u in updates:
        assert u.committed.startswith(prev)  # committed text never rewrites itself
        assert final.committed.startswith(u.committed)
        prev = u.committed
    assert any(u.partial for u in updates)  # there is a distinct partial hypothesis


def test_window_trimming_keeps_buffer_bounded_and_text_intact():
    tr, _, final = _run(max_window=4.0)
    assert len(tr.buf) / SAMPLE_RATE < 6.0
    assert final.committed.split() == SCRIPT


def test_language_locked_after_first_detection():
    tr, _, final = _run()
    assert tr.locked_language == "hi" and final.language == "hi"


def test_hinglish_mode_forces_hindi_with_roman_prompt():
    tr = StreamingTranscriber(FakeEngine(), "hinglish")
    tr.add_audio(np.zeros(SAMPLE_RATE, np.float32))
    snap = tr.snapshot()
    assert snap.language == "hi" and "Roman" in snap.prompt and tr.language == "hinglish"
