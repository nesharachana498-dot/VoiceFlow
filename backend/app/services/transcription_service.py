"""CRUD operations. Every write is wrapped in an explicit transaction with rollback."""
import logging
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models import Transcription
from app.schemas.transcription import TranscriptionCreate, TranscriptionUpdate

log = logging.getLogger(__name__)


def create(db: Session, data: TranscriptionCreate) -> Transcription:
    obj = Transcription(**data.model_dump())
    try:
        db.add(obj)
        db.commit()
        db.refresh(obj)
    except SQLAlchemyError:
        db.rollback()
        log.exception("create failed")
        raise
    return obj


def get(db: Session, item_id: int) -> Transcription | None:
    return db.get(Transcription, item_id)


def list_items(
    db: Session,
    page: int,
    page_size: int,
    q: str | None = None,
    language: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> tuple[list[Transcription], int]:
    stmt = select(Transcription)
    if q:
        stmt = stmt.where(Transcription.transcription.ilike(f"%{q}%"))
    if language:
        stmt = stmt.where(Transcription.language == language)
    if date_from:
        stmt = stmt.where(
            Transcription.created_at >= datetime.combine(date_from, time.min, tzinfo=timezone.utc)
        )
    if date_to:
        end = datetime.combine(date_to + timedelta(days=1), time.min, tzinfo=timezone.utc)
        stmt = stmt.where(Transcription.created_at < end)
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(
        stmt.order_by(Transcription.created_at.desc(), Transcription.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return list(rows), total


def update(db: Session, obj: Transcription, data: TranscriptionUpdate) -> Transcription:
    try:
        for key, value in data.model_dump(exclude_unset=True).items():
            if value is not None:
                setattr(obj, key, value)
        db.commit()
        db.refresh(obj)
    except SQLAlchemyError:
        db.rollback()
        log.exception("update failed")
        raise
    return obj


def delete(db: Session, obj: Transcription) -> None:
    try:
        db.delete(obj)
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        log.exception("delete failed")
        raise
