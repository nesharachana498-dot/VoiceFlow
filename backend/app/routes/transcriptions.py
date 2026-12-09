from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.transcription import (
    TranscriptionCreate,
    TranscriptionList,
    TranscriptionOut,
    TranscriptionUpdate,
)
from app.services import transcription_service as svc

router = APIRouter(prefix="/api/transcriptions", tags=["transcriptions"])


def _get_or_404(db: Session, item_id: int):
    obj = svc.get(db, item_id)
    if obj is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Transcription not found")
    return obj


@router.post("", response_model=TranscriptionOut, status_code=status.HTTP_201_CREATED)
def create_transcription(body: TranscriptionCreate, db: Session = Depends(get_db)):
    return svc.create(db, body)


@router.get("", response_model=TranscriptionList)
def list_transcriptions(
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    q: str | None = Query(None, max_length=200),
    language: str | None = Query(None, max_length=16),
    date_from: date | None = None,
    date_to: date | None = None,
    db: Session = Depends(get_db),
):
    items, total = svc.list_items(db, page, page_size, q, language, date_from, date_to)
    return TranscriptionList(items=items, total=total, page=page, page_size=page_size)


@router.get("/{item_id}", response_model=TranscriptionOut)
def get_transcription(item_id: int, db: Session = Depends(get_db)):
    return _get_or_404(db, item_id)


@router.put("/{item_id}", response_model=TranscriptionOut)
def update_transcription(item_id: int, body: TranscriptionUpdate, db: Session = Depends(get_db)):
    return svc.update(db, _get_or_404(db, item_id), body)


@router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transcription(item_id: int, db: Session = Depends(get_db)):
    svc.delete(db, _get_or_404(db, item_id))
    return Response(status_code=status.HTTP_204_NO_CONTENT)
