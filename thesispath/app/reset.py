"""Сброс демо-данных.

Из терминала (в Docker):
    docker compose exec api python -m app.reset          # очистить активность
    docker compose exec api python -m app.reset --full   # вернуть демо как в начале
"""
import os
import shutil
import sys
from pathlib import Path

from sqlalchemy import delete, func, select, update

from . import models
from .database import SessionLocal

# порядок важен: сначала зависимые таблицы
ACTIVITY = [models.Notification, models.Event, models.Comment, models.FileVersion,
            models.ChecklistItem, models.Milestone, models.Thesis]
EVERYTHING = ACTIVITY + [models.Topic, models.User, models.Specialty]


def _clear_files() -> int:
    root = Path(os.getenv("UPLOAD_DIR", "uploads"))
    removed = 0
    if root.exists():
        for folder in root.glob("thesis_*"):
            shutil.rmtree(folder, ignore_errors=True)
            removed += 1
    return removed


def clear_activity(db) -> dict:
    """Заявки, этапы, файлы, комментарии, уведомления: удалить. Темы: освободить. Пользователи остаются."""
    result = {"theses": db.scalar(select(func.count()).select_from(models.Thesis)) or 0}
    for model in ACTIVITY:
        db.execute(delete(model))
    result["proposed_topics_removed"] = db.execute(
        delete(models.Topic).where(models.Topic.proposed_by_id.is_not(None))).rowcount
    db.execute(update(models.Topic).values(status="free"))
    db.commit()
    result["files"] = _clear_files()
    return result


def clear_all(db) -> None:
    for model in EVERYTHING:
        db.execute(delete(model))
    db.commit()
    _clear_files()


def main(argv: list[str]) -> None:
    from .seed import seed_demo

    if "--full" in argv:
        with SessionLocal() as db:
            clear_all(db)
        seed_demo()
        print("Готово: данные возвращены к исходному демо-состоянию.")
    else:
        with SessionLocal() as db:
            res = clear_activity(db)
        print(f"Готово: удалено заявок — {res['theses']}, файлов-папок — {res['files']}; все темы свободны.")


if __name__ == "__main__":
    main(sys.argv[1:])
