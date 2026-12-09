from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

MAX_TEXT = 100_000


def _clean(v: str | None) -> str | None:
    if v is None:
        return v
    v = v.strip()
    if not v:
        raise ValueError("must not be blank")
    return v


class TranscriptionCreate(BaseModel):
    transcription: str = Field(max_length=MAX_TEXT)
    language: str = Field(default="unknown", min_length=1, max_length=16)
    duration: float | None = Field(default=None, ge=0, le=86_400)

    _strip = field_validator("transcription", "language")(_clean)


class TranscriptionUpdate(BaseModel):
    transcription: str | None = Field(default=None, max_length=MAX_TEXT)
    language: str | None = Field(default=None, min_length=1, max_length=16)
    duration: float | None = Field(default=None, ge=0, le=86_400)

    _strip = field_validator("transcription", "language")(_clean)


class TranscriptionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    transcription: str
    language: str
    duration: float | None
    created_at: datetime
    updated_at: datetime


class TranscriptionList(BaseModel):
    items: list[TranscriptionOut]
    total: int
    page: int
    page_size: int
