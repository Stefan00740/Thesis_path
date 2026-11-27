from app.seed import SPECIALTIES, seed_demo

from .conftest import make_user


def login(client, email):
    r = client.post("/auth/login", data={"username": email, "password": "demo1234"}).json()
    return {"Authorization": f"Bearer {r['access_token']}"}, r["user"]


def test_seed_has_three_specialties_with_five_topics_each(client):
    seed_demo()
    specs = client.get("/specialties").json()  # справочник публичный
    assert [s["name"] for s in specs] == SPECIALTIES
    assert all(s["topics_total"] == 5 for s in specs)
    assert specs[1]["topics_free"] == 4  # одну тему «Информатики» занял демо-студент 2


def test_filter_topics_by_specialty(client):
    seed_demo()
    h, _ = login(client, "student@demo")
    spec_id = client.get("/specialties").json()[2]["id"]
    topics = client.get("/topics", params={"specialty_id": spec_id}, headers=h).json()
    assert len(topics) == 5 and {t["specialty"] for t in topics} == {"IT-медицина"}


def test_student_registers_with_specialty(client):
    seed_demo()
    spec = client.get("/specialties").json()[1]
    r = client.post("/auth/register", json={"email": "n@x", "password": "secret1", "full_name": "New",
                                            "specialty_id": spec["id"]})
    assert r.json()["specialty"] == "Информатика"
    bad = client.post("/auth/register", json={"email": "m@x", "password": "secret1", "full_name": "New2",
                                              "specialty_id": 999})
    assert bad.status_code == 400


def test_admin_adds_specialty_others_cannot(client):
    seed_demo()
    admin, _ = login(client, "admin@demo")
    student, _ = login(client, "student@demo")
    assert client.post("/specialties", json={"name": "Кибербезопасность"}, headers=admin).status_code == 201
    assert client.post("/specialties", json={"name": "Кибербезопасность"}, headers=admin).status_code == 409
    assert client.post("/specialties", json={"name": "Другая"}, headers=student).status_code == 403
    assert len(client.get("/specialties").json()) == 4


def test_proposed_topic_inherits_student_specialty(client):
    seed_demo()
    student, me = login(client, "student@demo")
    sup = client.get("/auth/supervisors", headers=student).json()[0]
    r = client.post("/topics/propose", json={"title": "Моя тема по ВТиПО", "supervisor_id": sup["id"]},
                    headers=student)
    assert r.status_code == 201
    mine = [t for t in client.get("/topics", headers=student).json() if t["proposed_by_student"]]
    assert mine[0]["specialty_id"] == me["specialty_id"]


def test_stats_group_by_specialty(client):
    seed_demo()
    teacher, _ = login(client, "teacher@demo")
    stats = client.get("/stats", headers=teacher).json()
    assert stats["by_specialty"] == [{"name": "Информатика", "theses": 1}]


def test_supervisor_creates_topic_with_specialty(client):
    seed_demo()
    teacher, _ = login(client, "teacher@demo")
    spec_id = client.get("/specialties").json()[0]["id"]
    ok = client.post("/topics", json={"title": "Новая тема", "specialty_id": spec_id}, headers=teacher)
    assert ok.status_code == 201 and ok.json()["specialty_id"] == spec_id
    bad = client.post("/topics", json={"title": "Тема без спец", "specialty_id": 777}, headers=teacher)
    assert bad.status_code == 400
    s = make_user(client, "s@x", "student")
    assert client.get("/topics", headers=s).status_code == 200
