from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import models, schemas
from ..database import get_db
from ..deps import require_roles

router = APIRouter(prefix="/specialties", tags=["Специальности"])


@router.get("")
def list_specialties(db: Session = Depends(get_db)):
    """Публичный справочник: нужен уже на странице регистрации."""
    out = []
    for s in db.scalars(select(models.Specialty).order_by(models.Specialty.id)):
        q = select(func.count()).select_from(models.Topic).where(models.Topic.specialty_id == s.id)
        out.append({"id": s.id, "name": s.name,
                    "topics_total": db.scalar(q) or 0,
                    "topics_free": db.scalar(q.where(models.Topic.status == "free")) or 0})
    return out


@router.post("", status_code=201)
def create_specialty(body: schemas.SpecialtyIn, db: Session = Depends(get_db),
                     _: models.User = Depends(require_roles("admin"))):
    name = body.name.strip()
    if db.scalar(select(models.Specialty).where(models.Specialty.name == name)):
        raise HTTPException(409, "Такая специальность уже есть")
    s = models.Specialty(name=name)
    db.add(s)
    db.commit()
    return {"id": s.id, "name": s.name}
