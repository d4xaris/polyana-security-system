# Схема бази даних

Система зберігає історію візитів студентів, інциденти під час візитів,
їхніх учасників і коментарі працівників охорони. Схема визначена в
[`prisma/schema.prisma`](../prisma/schema.prisma), а стан бази відтворюється
з [міграцій](../prisma/migrations).

## ERD

```mermaid
erDiagram
    FACULTY ||--o{ STUDENT_GROUP : "містить"
    STUDENT_GROUP ||--o{ STUDENT : "об'єднує"
    STUDENT ||--o{ VISIT : "здійснює"
    VISIT ||--o{ INCIDENT : "основний візит"
    INCIDENT_TYPE ||--o{ INCIDENT : "класифікує"
    INCIDENT_STATUS ||--o{ INCIDENT : "позначає стан"
    SECURITY_EMPLOYEE ||--o{ INCIDENT : "відповідає"
    INCIDENT ||--o{ INCIDENT_PARTICIPANT : "має учасників"
    VISIT ||--o{ INCIDENT_PARTICIPANT : "візит учасника"
    PARTICIPANT_ROLE ||--o{ INCIDENT_PARTICIPANT : "визначає роль"
    INCIDENT ||--o{ INCIDENT_COMMENT : "має коментарі"
    SECURITY_EMPLOYEE ||--o{ INCIDENT_COMMENT : "пише"

    FACULTY {
        int faculty_id PK
        varchar name UK
    }
    STUDENT_GROUP {
        int group_id PK
        int faculty_id FK
        varchar name UK
    }
    STUDENT {
        int student_id PK
        int group_id FK
        varchar full_name
        timestamp deleted_at
    }
    VISIT {
        int visit_id PK
        int student_id FK
        varchar visit_type
        timestamp started_at
        timestamp ended_at
    }
    SECURITY_EMPLOYEE {
        int employee_id PK
        varchar full_name
        varchar position
        varchar phone UK
        varchar email UK
    }
    INCIDENT_TYPE {
        int type_id PK
        varchar name UK
    }
    INCIDENT_STATUS {
        int status_id PK
        varchar name UK
    }
    PARTICIPANT_ROLE {
        int role_id PK
        varchar name UK
    }
    INCIDENT {
        int incident_id PK
        int visit_id FK
        int type_id FK
        int employee_id FK
        int status_id FK
        timestamp occurred_at
        varchar severity
        timestamp resolved_at
    }
    INCIDENT_PARTICIPANT {
        int incident_id PK, FK
        int visit_id PK, FK
        int role_id FK
    }
    INCIDENT_COMMENT {
        int comment_id PK
        int incident_id FK
        int employee_id FK
        text text
        timestamp created_at
    }
```

## Таблиці

Усі стовпці обов'язкові (`NOT NULL`), крім явно позначених `NULL`.
`SERIAL` — цілий ключ зі значенням від послідовності PostgreSQL.
Для всіх FK задано `ON DELETE NO ACTION` і `ON UPDATE NO ACTION`.
Стовпці `TIMESTAMP(6)` не містять часового поясу; дати й місячні зрізи
проєкту інтерпретуються в UTC.

### `faculty` — факультети

| Стовпець | Тип | Обмеження і призначення |
| --- | --- | --- |
| `faculty_id` | `SERIAL` | PK, ідентифікатор факультету |
| `name` | `VARCHAR(150)` | UNIQUE, назва факультету |

### `student_group` — академічні групи

| Стовпець | Тип | Обмеження і призначення |
| --- | --- | --- |
| `group_id` | `SERIAL` | PK, ідентифікатор групи |
| `faculty_id` | `INTEGER` | FK → `faculty.faculty_id` |
| `name` | `VARCHAR(50)` | UNIQUE, назва групи в межах усієї системи |

### `student` — студенти

| Стовпець | Тип | Обмеження і призначення |
| --- | --- | --- |
| `student_id` | `SERIAL` | PK, ідентифікатор студента |
| `group_id` | `INTEGER` | FK → `student_group.group_id` |
| `full_name` | `VARCHAR(150)` | ПІБ студента |
| `deleted_at` | `TIMESTAMP(6)` | NULL для активного студента; час м'якого видалення |

### `visit` — візити студентів

| Стовпець | Тип | Обмеження і призначення |
| --- | --- | --- |
| `visit_id` | `SERIAL` | PK, ідентифікатор візиту |
| `student_id` | `INTEGER` | FK → `student.student_id` |
| `visit_type` | `VARCHAR(50)` | Тип візиту; за замовчуванням `Відпочинок` |
| `started_at` | `TIMESTAMP(6)` | Початок візиту; за замовчуванням `CURRENT_TIMESTAMP` |
| `ended_at` | `TIMESTAMP(6)` | NULL для відкритого візиту; час завершення |

### `security_employee` — працівники охорони

| Стовпець | Тип | Обмеження і призначення |
| --- | --- | --- |
| `employee_id` | `SERIAL` | PK, ідентифікатор працівника |
| `full_name` | `VARCHAR(150)` | ПІБ працівника |
| `position` | `VARCHAR(100)` | Посада |
| `phone` | `VARCHAR(20)` | UNIQUE, телефон |
| `email` | `VARCHAR(150)` | NULL, UNIQUE для вказаних електронних адрес |

### Довідники

| Таблиця | PK (`SERIAL`) | `name` (UNIQUE) | Призначення |
| --- | --- | --- | --- |
| `incident_type` | `type_id` | `VARCHAR(100)` | Тип інциденту, наприклад конфлікт |
| `incident_status` | `status_id` | `VARCHAR(30)` | Стан інциденту, наприклад `Новий` або `Опрацьовано` |
| `participant_role` | `role_id` | `VARCHAR(50)` | Роль учасника, наприклад свідок |

### `incident` — інциденти

| Стовпець | Тип | Обмеження і призначення |
| --- | --- | --- |
| `incident_id` | `SERIAL` | PK, ідентифікатор інциденту |
| `visit_id` | `INTEGER` | FK → `visit.visit_id`, основний візит інциденту |
| `type_id` | `INTEGER` | FK → `incident_type.type_id` |
| `employee_id` | `INTEGER` | FK → `security_employee.employee_id`, відповідальний |
| `status_id` | `INTEGER` | FK → `incident_status.status_id`; сервіс знаходить початковий статус за назвою |
| `occurred_at` | `TIMESTAMP(6)` | Час події |
| `severity` | `VARCHAR(20)` | Тяжкість: `Низький`, `Середній` або `Високий` за валідацією сервісу |
| `resolved_at` | `TIMESTAMP(6)` | NULL до закриття; час опрацювання |

### `incident_participant` — учасники інциденту

| Стовпець | Тип | Обмеження і призначення |
| --- | --- | --- |
| `incident_id` | `INTEGER` | Частина PK, FK → `incident.incident_id` |
| `visit_id` | `INTEGER` | Частина PK, FK → `visit.visit_id`, візит учасника |
| `role_id` | `INTEGER` | FK → `participant_role.role_id` |

Складений PK `(incident_id, visit_id)` дозволяє лише один запис для того ж
візиту в межах інциденту.

### `incident_comment` — коментарі до інцидентів

| Стовпець | Тип | Обмеження і призначення |
| --- | --- | --- |
| `comment_id` | `SERIAL` | PK, ідентифікатор коментаря |
| `incident_id` | `INTEGER` | FK → `incident.incident_id` |
| `employee_id` | `INTEGER` | FK → `security_employee.employee_id`, автор |
| `text` | `TEXT` | Текст коментаря |
| `created_at` | `TIMESTAMP(6)` | Час створення; за замовчуванням `CURRENT_TIMESTAMP` |

## Індекси

| Індекс | Стовпці | Призначення |
| --- | --- | --- |
| `visit_student_id_idx` | `visit (student_id)` | Історія візитів за студентом |
| `incident_severity_status_occurred_idx` | `incident (severity, status_id, occurred_at DESC, incident_id DESC)` | Фільтр за тяжкістю й статусом та стабільний порядок сторінок |
| `incident_comment_incident_created_idx` | `incident_comment (incident_id, created_at, comment_id)` | Вибірка коментарів у хронологічному порядку та пошук рядків для ручного каскаду |
| `student_active_group_name_key` | `student (group_id, full_name) WHERE deleted_at IS NULL` | Не дозволяє двох активних студентів із тим самим ПІБ у групі навіть за одночасних запитів; архівні записи не заважають повторній реєстрації |

PK і UNIQUE також мають індекси, зокрема PK `incident_participant` починається
з `incident_id` і підтримує пошук учасників за інцидентом. Індекси відповідають
частим фільтрам; додатковий індекс коштує місця та роботи при зміні рядків.

## Рішення щодо дизайну

- **3НФ.** Дані про факультет залежать від `faculty_id`, тому студент
  посилається на групу, а факультет отримує через неї. В інциденті
  зберігаються ключі довідників, а ПІБ, телефон і посада — тільки в
  `security_employee`. У таблиці учасників роль залежить від повної пари
  «інцидент — візит».
- **Основний візит і учасники.** `incident.visit_id` задає контекст події,
  а `incident_participant.visit_id` вказує, під час якого візиту брав участь
  кожен учасник. Основний візит може також бути в списку учасників із роллю.
- **Видалення.** Студента позначають через `deleted_at`, тому його історичні
  візити та інциденти лишаються доступними для звітів. При видаленні інциденту
  сервіс блокує його рядок і в одній транзакції видаляє учасників, коментарі та
  сам інцидент. Зв'язані візити, працівники та довідники зберігаються.
- **Стан інциденту.** `status_id` відповідає за етап опрацювання, `resolved_at` —
  за момент закриття. Умовне оновлення ще відкритого інциденту та вставка
  коментаря відбуваються однією транзакцією.
- **Обмеження БД.** `chk_incident_severity` дозволяє лише три значення
  тяжкості; `chk_visit_dates` вимагає `ended_at > started_at` для завершеного
  візиту. Їх доповнює валідація сервісів. Частковий унікальний індекс для
  активних студентів визначено SQL-міграцією, оскільки Prisma-схема не
  описує індекси з умовою `WHERE`.
- **Час і контекст події.** Інцидент посилається на візит, але поточна
  модель не вимагає, щоб його час належав часовому проміжку цього візиту:
  подію можна зареєструвати після завершення візиту. Це свідомий компроміс
  для пізньої реєстрації; час події треба вказати фактичний.
