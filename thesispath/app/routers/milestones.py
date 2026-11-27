import os
import shutil
import tempfile
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session, selectinload

from .. import models, schemas, services
from ..database import get_db
from ..deps import check_access, current_user, is_reviewer, require_reviewer

router = APIRouter(tags=["Этапы, файлы, комментарии"])
MAX_FILE_BYTES = 20 * 1024 * 1024


def _milestone(db: Session, milestone_id: int) -> models.Milestone:
    m = db.get(models.Milestone, milestone_id)
    if not m:
        raise HTTPException(404, "Этап не найден")
    return m


def _thesis_of(db: Session, m: models.Milestone) -> models.Thesis:
    return db.get(models.Thesis, m.thesis_id)


def version_out(v: models.FileVersion) -> dict:
    return {"id": v.id, "version_no": v.version_no, "filename": v.filename,
            "changes": v.changes or "",
            "uploaded_at": v.uploaded_at.isoformat(),
            "comments": [{"id": c.id, "author": c.author.full_name, "text": c.text,
                          "verdict": c.verdict, "created_at": c.created_at.isoformat()}
                         for c in v.comments]}


@router.patch("/milestones/{milestone_id}/status")
def change_status(milestone_id: int, body: schemas.StatusIn, db: Session = Depends(get_db),
                  user: models.User = Depends(current_user)):
    m = _milestone(db, milestone_id)
    t = _thesis_of(db, m)
    check_access(t, user)
    if body.status in services.REVIEWER_TARGETS:
        require_reviewer(t, user)
    elif user.id != t.student_id and user.role != "admin":
        raise HTTPException(403, "Этот статус может поставить только студент")
    if not services.can_transition(m.status, body.status):
        raise HTTPException(409, f"Переход {m.status} → {body.status} недопустим")
    old = m.status
    changed = db.execute(update(models.Milestone).where(
        models.Milestone.id == m.id, models.Milestone.status == old
    ).values(status=body.status))
    if not changed.rowcount:
        raise HTTPException(409, "Статус этапа изменился. Обновите этап.")
    services.log_event(db, t.id, user.id, "status",
                       f"Этап «{m.title}»: {services.STATUS_LABELS[old]} → {services.STATUS_LABELS[m.status]}")
    db.commit()
    return {"id": m.id, "status": m.status}


@router.post("/milestones/{milestone_id}/versions", status_code=201)
def upload_version(milestone_id: int, file: UploadFile = File(...),
                   changes: str = Form(default="", max_length=3000), db: Session = Depends(get_db),
                   user: models.User = Depends(current_user)):
    m = _milestone(db, milestone_id)
    t = _thesis_of(db, m)
    if user.id != t.student_id and user.role != "admin":
        raise HTTPException(403, "Версии загружает студент-владелец диплома")
    if m.status == "accepted":
        raise HTTPException(409, "Этап уже принят: загрузка закрыта")
    if file.file.seek(0, os.SEEK_END) > MAX_FILE_BYTES:
        raise HTTPException(413, "Файл больше 20 МБ")
    file.file.seek(0)
    safe_name = Path((file.filename or "file").replace("\\", "/")).name or "file"
    if len(safe_name) > 255:
        raise HTTPException(422, "Имя файла длиннее 255 символов")
    # Запись этапа сериализует загрузки и решения руководителя до конца транзакции.
    changed = db.execute(update(models.Milestone).where(
        models.Milestone.id == m.id, models.Milestone.status != "accepted"
    ).values(status="review"))
    if not changed.rowcount:
        raise HTTPException(409, "Этап уже принят: загрузка закрыта")
    latest = db.scalar(select(func.max(models.FileVersion.version_no)).where(models.FileVersion.milestone_id == m.id))
    version_no = (latest or 0) + 1
    folder = Path(os.getenv("UPLOAD_DIR", "uploads")) / f"thesis_{t.id}" / f"milestone_{m.id}"
    folder.mkdir(parents=True, exist_ok=True)
    services.log_event(db, t.id, user.id, "version",
                       f"Загружена версия v{version_no} этапа «{m.title}»")
    services.notify(db, t.supervisor_id, f"{user.full_name}: загружена версия v{version_no} этапа «{m.title}»", t.id)
    stored = tempfile.NamedTemporaryFile(dir=folder, prefix=f"v{version_no}_", delete=False)
    path = folder / Path(stored.name).name
    try:
        with stored:
            shutil.copyfileobj(file.file, stored, length=256 * 1024)
        v = models.FileVersion(milestone_id=m.id, version_no=version_no, filename=safe_name,
                               file_path=str(path), changes=changes.strip())
        db.add(v)
        db.commit()
    except Exception:
        db.rollback()
        path.unlink(missing_ok=True)
        raise
    return {**version_out(v), "milestone_status": m.status}


@router.get("/milestones/{milestone_id}/versions")
def list_versions(milestone_id: int, db: Session = Depends(get_db), user: models.User = Depends(current_user)):
    m = _milestone(db, milestone_id)
    check_access(_thesis_of(db, m), user)
    query = (select(models.FileVersion).where(models.FileVersion.milestone_id == m.id)
             .options(selectinload(models.FileVersion.comments).joinedload(models.Comment.author))
             .order_by(models.FileVersion.id))
    return [version_out(v) for v in db.scalars(query)]


@router.get("/versions/{version_id}/download")
def download(version_id: int, db: Session = Depends(get_db), user: models.User = Depends(current_user)):
    v = db.get(models.FileVersion, version_id)
    if not v:
        raise HTTPException(404, "Версия не найдена")
    check_access(_thesis_of(db, _milestone(db, v.milestone_id)), user)
    return FileResponse(v.file_path, filename=v.filename)


@router.get("/versions/{version_id}/preview")
def preview(version_id: int, db: Session = Depends(get_db), user: models.User = Depends(current_user)):
    v = db.get(models.FileVersion, version_id)
    if not v:
        raise HTTPException(404, "Версия не найдена")
    check_access(_thesis_of(db, _milestone(db, v.milestone_id)), user)
    path = Path(v.file_path)
    if not path.is_file():
        raise HTTPException(404, "Файл недоступен")
    with path.open("rb") as stream:
        if stream.read(5) != b"%PDF-":
            raise HTTPException(415, "Предпросмотр доступен для PDF")
    return FileResponse(path, media_type="application/pdf", content_disposition_type="inline",
                        headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store"})


@router.patch("/milestones/{milestone_id}")
def edit_milestone(milestone_id: int, body: schemas.MilestoneUpdate, db: Session = Depends(get_db),
                   user: models.User = Depends(current_user)):
    m = db.scalar(select(models.Milestone).where(models.Milestone.id == milestone_id).with_for_update())
    if not m:
        raise HTTPException(404, "Этап не найден")
    t = _thesis_of(db, m)
    require_reviewer(t, user)
    if not body.title.strip():
        raise HTTPException(422, "Укажите название этапа")
    if body.deadline != m.deadline and len(body.reason.strip()) < 3:
        raise HTTPException(422, "Укажите причину переноса срока")
    message = f"Обновлено задание «{body.title}»"
    if body.deadline != m.deadline:
        message = f"Срок этапа «{body.title}» изменён с {m.deadline} на {body.deadline}. {body.reason.strip()}"
    m.title, m.deadline, m.instructions = body.title.strip(), body.deadline, body.instructions.strip()
    services.log_event(db, t.id, user.id, "milestone_updated", message)
    services.notify(db, t.student_id, message, t.id)
    db.commit()
    return {"id": m.id, "title": m.title, "deadline": m.deadline, "instructions": m.instructions}


@router.post("/versions/{version_id}/comments", status_code=201)
def add_comment(version_id: int, body: schemas.CommentIn, db: Session = Depends(get_db),
                user: models.User = Depends(current_user)):
    v = db.get(models.FileVersion, version_id)
    if not v:
        raise HTTPException(404, "Версия не найдена")
    m = _milestone(db, v.milestone_id)
    t = _thesis_of(db, m)
    check_access(t, user)
    if body.verdict != "comment":
        if not is_reviewer(t, user):
            raise HTTPException(403, "Вердикты выносит только руководитель")
        changed = db.execute(update(models.Milestone).where(
            models.Milestone.id == m.id, models.Milestone.status == "review"
        ).values(status="accepted" if body.verdict == "accepted" else "revision"))
        if not changed.rowcount:
            raise HTTPException(409, "Вердикт можно вынести только для этапа «на проверке»")
        latest_id = db.scalar(select(func.max(models.FileVersion.id)).where(models.FileVersion.milestone_id == m.id))
        if v.id != latest_id:
            db.rollback()
            raise HTTPException(409, "У этапа есть более новая версия. Обновите этап и проверьте её.")
    c = models.Comment(file_version_id=v.id, author_id=user.id, text=body.text, verdict=body.verdict)
    db.add(c)
    action = {"accepted": "принял(а) этап", "needs_fix": "вернул(а) на доработку этап",
              "comment": "прокомментировал(а) этап"}[body.verdict]
    services.log_event(db, t.id, user.id, "comment", f"{user.full_name} {action} «{m.title}»")
    target = t.student_id if is_reviewer(t, user) else t.supervisor_id
    services.notify(db, target, f"{user.full_name} {action} «{m.title}»", t.id)
    db.commit()
    return {"id": c.id, "verdict": c.verdict, "milestone_status": m.status}


@router.patch("/checklist/{item_id}")
def toggle_checklist(item_id: int, body: schemas.ChecklistIn, db: Session = Depends(get_db),
                     user: models.User = Depends(current_user)):
    item = db.get(models.ChecklistItem, item_id)
    if not item:
        raise HTTPException(404, "Пункт не найден")
    thesis = db.get(models.Thesis, item.thesis_id)
    require_reviewer(thesis, user)
    item.done = body.done
    services.log_event(db, thesis.id, user.id, "checklist",
                       f"Чек-лист: «{item.item}» — {'выполнено' if body.done else 'снято'}")
    db.commit()
    return {"id": item.id, "item": item.item, "done": item.done}


@router.patch("/milestones/{milestone_id}/note")
def save_note(milestone_id: int, body: schemas.NoteIn, db: Session = Depends(get_db),
              user: models.User = Depends(current_user)):
    m = _milestone(db, milestone_id)
    t = _thesis_of(db, m)
    if user.id != t.student_id and user.role != "admin":
        raise HTTPException(403, "Заметки пишет студент-владелец диплома")
    m.note = body.note
    db.commit()
    return {"id": m.id, "note": m.note}
