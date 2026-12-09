import numpy as np

SAMPLE_RATE = 16_000


class InvalidAudio(ValueError):
    pass


def pcm16_to_float32(payload: bytes, max_bytes: int) -> np.ndarray:
    """Validate a raw little-endian PCM16 mono frame and convert it to float32 in [-1, 1]."""
    if not payload:
        raise InvalidAudio("empty audio frame")
    if len(payload) > max_bytes:
        raise InvalidAudio(f"audio frame larger than {max_bytes} bytes")
    if len(payload) % 2:
        raise InvalidAudio("PCM16 frame must contain an even number of bytes")
    return np.frombuffer(payload, dtype="<i2").astype(np.float32) / 32768.0
