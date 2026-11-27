from datetime import date, timedelta

from sqlalchemy import select

from . import models, services
from .database import SessionLocal
from .security import hash_password

DEMO_PASSWORD = "demo1234"

SPECIALTIES = [
    "Вычислительная техника и программное обеспечение",
    "Информатика",
    "IT-медицина",
]

# (специальность, направление, название, описание)
TOPICS = [
    (0, "Веб-разработка", "Система управления дипломными работами",
     "Веб-сервис выбора тем, контроля этапов и версий дипломных работ."),
    (0, "Backend", "REST API для сервиса онлайн-записи",
     "Проектирование и реализация API с ролями, расписанием и уведомлениями."),
    (0, "DevOps", "Мониторинг серверной инфраструктуры в Docker",
     "Сбор метрик, алерты и дашборды для контейнеризованных сервисов."),
    (0, "CI/CD", "Автоматическое тестирование и сборка учебных проектов",
     "Конвейер проверки студенческих работ: линтер, тесты, сборка образа."),
    (0, "Встраиваемые системы", "Умный дом на микроконтроллерах",
     "Управление датчиками и устройствами с удалённым доступом через API."),
    (1, "Data Science", "Прогнозирование спроса с помощью машинного обучения",
     "Сравнение моделей временных рядов на реальных данных продаж."),
    (1, "NLP", "Чат-бот для поддержки студентов университета",
     "Бот отвечает на вопросы по расписанию, документам и дедлайнам."),
    (1, "Data Science", "Рекомендательная система учебных курсов",
     "Подбор курсов по интересам и успеваемости студента."),
    (1, "NLP", "Анализ тональности отзывов на казахском и русском языках",
     "Классификация отзывов и выявление основных тем."),
    (1, "Информационные системы", "Информационная система учёта успеваемости",
     "Журнал оценок, аналитика по группам и отчёты для деканата."),
    (2, "Медицинские информационные системы", "Электронная медицинская карта пациента",
     "Хранение истории обращений, назначений и результатов анализов."),
    (2, "Медицинские информационные системы", "Система записи к врачу и управления очередью",
     "Онлайн-запись, расписание врачей и напоминания пациентам."),
    (2, "Компьютерное зрение", "Классификация медицинских изображений нейросетью",
     "Обучение модели распознавать патологии на снимках."),
    (2, "Телемедицина", "Приложение для мониторинга хронических заболеваний",
     "Дневник показателей, графики и оповещения для врача."),
    (2, "Анализ данных", "Анализ данных пульса и сна с носимых устройств",
     "Выявление отклонений и построение рекомендаций."),
]


def _user(email: str, name: str, role: str, specialty_id: int | None = None) -> models.User:
    return models.User(email=email, full_name=name, role=role, specialty_id=specialty_id,
                       password_hash=hash_password(DEMO_PASSWORD))


def seed_demo() -> None:
    with SessionLocal() as db:
        if db.scalar(select(models.User)):
            return
        specs = [models.Specialty(name=n) for n in SPECIALTIES]
        db.add_all(specs)
        db.flush()

        admin = _user("admin@demo", "Координатор", "admin")
        teacher = _user("teacher@demo", "Руководитель", "supervisor")
        student = _user("student@demo", "Студент", "student", specs[0].id)
        student2 = _user("student2@demo", "Студент 2", "student", specs[1].id)
        db.add_all([admin, teacher, student, student2])
        db.flush()

        topics = []
        for spec_i, direction, title, description in TOPICS:
            t = models.Topic(title=title, description=description, direction=direction,
                             supervisor_id=teacher.id, specialty_id=specs[spec_i].id)
            db.add(t)
            topics.append(t)
        db.flush()

        # Студент 2 уже работает над темой и отстаёт от графика: светофор и прогноз видны сразу
        busy = topics[5]
        busy.status = "taken"
        thesis = models.Thesis(student_id=student2.id, topic_id=busy.id, supervisor_id=teacher.id,
                               status="active", created_at=models.now() - timedelta(days=50))
        db.add(thesis)
        db.flush()
        services.build_roadmap(db, thesis, start=date.today() - timedelta(days=50))
        db.flush()
        db.refresh(thesis)
        for m in thesis.milestones:
            if m.position in (1, 2):
                m.status = "accepted"
            elif m.position == 3:
                m.status = "revision"  # дедлайн прошёл: красный
        thesis.checklist[0].done = True
        for kind, text in [
            ("topic_selected", f"{student2.full_name} выбрал(а) тему «{busy.title}»"),
            ("approved", "Руководитель подтвердил закрепление, создана карта из 8 этапов"),
            ("comment", f"{teacher.full_name} вернул(а) на доработку этап «Глава 1»"),
        ]:
            services.log_event(db, thesis.id, student2.id if kind == "topic_selected" else teacher.id, kind, text)
        services.notify(db, teacher.id, "У студента 2 просрочен этап «Глава 1», ожидается доработка", thesis.id)
        services.notify(db, student2.id, "Руководитель вернул(а) на доработку этап «Глава 1»", thesis.id)
        db.commit()
