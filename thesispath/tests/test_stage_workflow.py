from datetime import date, timedelta

from .conftest import make_user


def test_edit_assignment_requires_reviewer_and_reason(client, active):
    mid = active["milestones"][0]["id"]
    deadline = (date.today() + timedelta(days=30)).isoformat()
    body = {"title": "Новый план", "deadline": deadline, "instructions": "Добавить критерии"}
    url = f"/milestones/{mid}"
    assert client.patch(url, json=body, headers=active["student"]).status_code == 403
    assert client.patch(url, json=body, headers=active["teacher"]).status_code == 422
    body["reason"] = "Согласовано на консультации"
    assert client.patch(url, json=body, headers=active["teacher"]).status_code == 200
    stage = client.get("/theses/me", headers=active["student"]).json()["milestones"][0]
    assert stage["deadline"] == deadline
    assert stage["instructions"] == body["instructions"]
    notes = client.get("/notifications", headers=active["student"]).json()["items"]
    assert body["reason"] in notes[0]["text"]


def test_changes_and_pdf_preview_are_private(client, active):
    mid = active["milestones"][0]["id"]
    content = b"%PDF-1.4\n%%EOF"
    version = client.post(f"/milestones/{mid}/versions", files={"file": ("chapter.pdf", content)},
                          data={"changes": "Исправлены выводы"}, headers=active["student"]).json()
    assert version["changes"] == "Исправлены выводы"
    url = f"/versions/{version['id']}/preview"
    stranger = make_user(client, "stranger@x", "student")
    assert client.get(url, headers=stranger).status_code == 403
    response = client.get(url, headers=active["teacher"])
    assert response.content == content
    assert response.headers["content-type"] == "application/pdf"
    assert client.get(url).status_code == 401
    fake = client.post(f"/milestones/{mid}/versions", files={"file": ("fake.pdf", b"<html>bad</html>")},
                       headers=active["student"]).json()
    assert client.get(f"/versions/{fake['id']}/preview", headers=active["teacher"]).status_code == 415
