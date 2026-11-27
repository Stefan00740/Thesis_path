# Диаграммы ThesisPath (Mermaid, рендерятся на GitHub)

## Use Case
```mermaid
flowchart LR
  S([Студент]) --> U1(Выбрать тему)
  S --> U2(Загрузить версию)
  S --> U3(Смотреть карту и индекс готовности)
  S --> U4(Читать комментарии)
  T([Руководитель]) --> V1(Опубликовать тему)
  T --> V2(Подтвердить закрепление)
  T --> V3(Добавить этап и дедлайн)
  T --> V4(Вынести вердикт)
  T --> V5(Отметить чек-лист)
  T --> V6(Подтвердить готовность к защите)
  A([Админ]) --> W1(Управлять темами)
  A --> W2(Смотреть все дипломы)
```

## Activity: цикл работы над этапом
```mermaid
flowchart TD
  A([Старт]) --> B[Студент выбирает тему]
  B --> C{Решение руководителя}
  C -- отклонить с причиной --> B
  C -- подтвердить --> D[Создаётся карта из 8 этапов]
  D --> E[Студент загружает версию]
  E --> F[Этап: на проверке]
  F --> G{Вердикт}
  G -- исправить --> H[Этап: доработка] --> E
  G -- принято --> I[Этап: принят]
  I --> J[Пересчитать индекс готовности]
  M[Изменился чек-лист или срок] --> J
  J --> K{Индекс хотя бы 90?}
  K -- нет --> N[Продолжить работу над картой]
  N --> E
  N --> M
  K -- да --> P{Есть подтверждение руководителя?}
  P -- да --> L([Допуск к защите])
  P -- нет --> Q[Ожидать решения руководителя]
  Q --> P
```

## Class
```mermaid
classDiagram
  class User{+id +email +full_name +role}
  class Topic{+id +title +direction +status}
  class Thesis{+id +status +supervisor_confirmed}
  class Milestone{+id +title +position +deadline +status}
  class FileVersion{+id +version_no +filename}
  class Comment{+id +text +verdict}
  class ChecklistItem{+id +item +done}
  class Event{+id +kind +text +created_at}
  class Notification{+id +text +read}
  class Specialty{+id +name}
  User "1" --> "0..*" Topic : публикует
  User "1" --> "0..1" Thesis : студент
  Topic "1" --> "0..1" Thesis
  Thesis "1" *-- "many" Milestone
  Thesis "1" *-- "many" ChecklistItem
  Thesis "1" *-- "many" Event
  User "1" --> "many" Notification
  Specialty "1" --> "many" Topic
  Specialty "1" --> "many" User
  Milestone "1" *-- "many" FileVersion
  FileVersion "1" *-- "many" Comment
```

## ER
```mermaid
erDiagram
  users ||--o{ topics : supervisor_id
  users ||--o| theses : student_id
  users ||--o{ theses : supervisor_id
  topics ||--o| theses : topic_id
  theses ||--o{ milestones : has
  theses ||--o{ defense_checklist : has
  milestones ||--o{ file_versions : has
  file_versions ||--o{ comments : has
  users ||--o{ comments : author_id
  theses ||--o{ events : log
  users ||--o{ notifications : user_id
  users |o--o{ topics : proposed_by_id
  specialties |o--o{ topics : specialty_id
  specialties |o--o{ users : specialty_id
  users ||--o{ events : actor_id
```

## Component
```mermaid
flowchart LR
  Browser[Дашборд HTML/JS + Swagger UI] --> API[FastAPI: routers]
  API --> SVC[services: индекс готовности, светофор, переходы]
  API --> DB[(PostgreSQL)]
  API --> FS[(Файловое хранилище)]
```

## Deployment
```mermaid
flowchart LR
  U[Браузер / Postman]
  subgraph DC[Docker Compose]
    API["api · Uvicorn и FastAPI"] --> DB[("db · PostgreSQL 16")]
    DB --> P[(volume pgdata)]
    API --> V[(volume: uploads)]
  end
  U --> API
  GH[GitHub Actions] --> CI[Проверка кода и тесты на PostgreSQL]
  CI --> IM[Сборка образа в CI]
```
