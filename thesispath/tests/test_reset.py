import os
from pathlib import Path

from app import models
from app.database import SessionLocal
from app.security import hash_password
from app.seed import seed_demo

from .conftest import make_user


def make_admin(client):
    with SessionLocal() as db:
        db.add(models.User(email="adm@x", full_name="Admin", role="admin", password_hash=hash_password("secret1")))
        db.commit()
    r = client.post("/auth/login", data={"username": "adm@x", "password": "secret1"})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_reset_activity_clears_work_but_keeps_users_and_topics(client, active):
    mid = active["milestones"][0]["id"]
    client.post(f"/milestones/{mid}/versions", files={"file": ("a.docx", b"x")}, headers=active["student"])
    other = make_user(client, "s2@x", "student")
    sup = client.get("/auth/supervisors", headers=other).json()[0]
    client.post("/topics/propose", json={"title": "Тема студента", "supervisor_id": sup["id"]}, headers=other)
    admin = make_admin(client)

    res = client.post("/admin/reset-activity", headers=admin)
    assert res.status_code == 200 and res.json()["theses"] == 2 and res.json()["proposed_topics_removed"] == 1

    assert client.get("/theses", headers=active["teacher"]).json() == []
    assert client.get("/theses/me", headers=active["student"]).status_code == 404
    assert client.get("/notifications", headers=active["teacher"]).json()["unread"] == 0
    topics = client.get("/topics", headers=active["student"]).json()
    assert [t["status"] for t in topics] == ["free"]  # тема студента удалена, остальные свободны
    assert not list(Path(os.environ["UPLOAD_DIR"]).glob("thesis_*"))
    # аккаунты остались, студент может снова выбрать тему
    assert client.post(f"/topics/{topics[0]['id']}/select", headers=active["student"]).status_code == 201


def test_only_admin_can_reset(client, world):
    for h in (world["student"], world["teacher"]):
        assert client.post("/admin/reset-activity", headers=h).status_code == 403
        assert client.post("/admin/reset-demo", headers=h).status_code == 403


def test_reset_demo_restores_initial_state(client):
    seed_demo()
    client.post("/auth/register", json={"email": "extra@x", "password": "secret1", "full_name": "Extra"})
    login = lambda e: client.post("/auth/login", data={"username": e, "password": "demo1234"})  # noqa: E731
    student = {"Authorization": f"Bearer {login('student@demo').json()['access_token']}"}
    free = [t for t in client.get("/topics", headers=student).json() if t["status"] == "free"][0]
    client.post(f"/topics/{free['id']}/select", headers=student)
    admin = {"Authorization": f"Bearer {login('admin@demo').json()['access_token']}"}

    assert client.post("/admin/reset-demo", headers=admin).json()["relogin"] is True

    assert login("admin@demo").status_code == 200  # координатор пересоздан
    assert client.post("/auth/login", data={"username": "extra@x", "password": "secret1"}).status_code == 401
    new_student = {"Authorization": f"Bearer {login('student@demo').json()['access_token']}"}
    assert client.get("/theses/me", headers=new_student).status_code == 404
    teacher = {"Authorization": f"Bearer {login('teacher@demo').json()['access_token']}"}
    theses = client.get("/theses", headers=teacher).json()
    assert len(theses) == 1 and theses[0]["light"] == "red"
    assert len(client.get("/specialties").json()) == 3


def test_reset_can_be_disabled(client, monkeypatch):
    admin = make_admin(client)
    monkeypatch.setenv("ALLOW_RESET", "0")
    assert client.post("/admin/reset-activity", headers=admin).status_code == 403
    assert client.post("/admin/reset-demo", headers=admin).status_code == 403


def test_cli_reset(client, active, capsys):
    from app.reset import main
    main([])
    assert "удалено заявок" in capsys.readouterr().out
    main(["--full"])
    assert "исходному демо" in capsys.readouterr().out
    assert client.post("/auth/login", data={"username": "student@demo", "password": "demo1234"}).status_code == 200
