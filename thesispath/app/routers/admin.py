import os

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import models, reset
from ..database import get_db
from ..deps import require_roles
from ..seed import seed_demo

router = APIRouter(prefix="/admin", tags=["Администрирование"])


def _allowed() -> None:
    if os.getenv("ALLOW_RESET", "1") != "1":
        raise HTTPException(403, "Сброс данных отключён настройкой ALLOW_RESET")


@router.post("/reset-activity")
def reset_activity(db: Session = Depends(get_db), _: models.User = Depends(require_roles("admin"))):
    """Удалить заявки, этапы, файлы, комментарии и уведомления; освободить темы."""
    _allowed()
    return reset.clear_activity(db)


@router.post("/reset-demo")
def reset_demo(db: Session = Depends(get_db), _: models.User = Depends(require_roles("admin"))):
    """Стереть всё и создать исходные демо-данные (после этого нужно войти заново)."""
    _allowed()
    reset.clear_all(db)
    db.close()
    seed_demo()
    return {"reseeded": True, "relogin": True}
