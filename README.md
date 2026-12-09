<img width="1281" height="239" alt="1 (1)" src="https://github.com/user-attachments/assets/56091c75-8928-441d-b344-bfe3127d2ca7" />
<img width="1281" height="157" alt="1 (3)" src="https://github.com/user-attachments/assets/95c1dc86-cfd3-49cb-91a8-520b72b90c34" />

---

<div align="center">
   
✨ **Made by**  
   
[@d4xaris](https://github.com/d4xaris) · [@setlors](https://github.com/setlors) · [@tevarindol](https://github.com/tevarindol)

</div>

## Огляд

Документація курсової: [схема й ERD](docs/schema.md) ·
[SQL і бізнес-питання](docs/queries.md) · [внески команди](CONTRIBUTIONS.md).

Код аналітичних запитів: [візити](src/services/analytics-service.ts) ·
[інциденти](src/services/incident/queries.ts) · [працівники](src/services/employee-queries.ts).

Це backend-система обліку візитів студентів та інцидентів для служби охорони.
HTTP API обгортає транзакційні сценарії, запити й аналітику на базі PostgreSQL.
Фронтенд за умовами курсової не потрібен. Compose запускає застосунок,
PostgreSQL і допоміжний pgAdmin; окремий профіль запускає інтеграційні тести
на ізольованій БД.

**Стек:** TypeScript 7, Bun 1.4+, Prisma 7 (адаптер `pg`), PostgreSQL 18,
Bun Test, Docker Compose. [Схема](prisma/schema.prisma) та
[міграції](prisma/migrations) зберігаються в репозиторії.

## Передумови

Перед початком роботи переконайтеся, що встановлено наступні інструменти:

- [Docker](https://www.docker.com/get-started)
- [Docker Compose](https://docs.docker.com/compose/install/)
- Для локального запуску без контейнера застосунку: [Bun](https://bun.sh/)

## Початок роботи

### Налаштування середовища

1. Клонуйте цей репозиторій:
   ```bash
   git clone https://github.com/d4xaris/polyana-security-system.git
   cd polyana-security-system
   ```

2. Скопіюйте `.env.example` до `.env` і запустіть контейнери (Docker Engine
   повинен працювати):
   ```bash
   cp .env.example .env
    docker compose up -d
    ```
   `app` дочекається готовності PostgreSQL, застосує міграції й запустить API.
   Перевірте `curl http://localhost:3000/health` (або порт `APP_PORT` з `.env`).
   За потреби перевірте логи: `docker compose logs -f app`.

3. Щоб зупинити контейнери виконайте:
   ```bash
   docker compose down
   ```

### Запуск тестів у Docker

```bash
docker compose run --build --rm test
```

Compose збирає образ через `Containerfile`, чекає на окрему тестову PostgreSQL,
застосовує міграції Prisma й запускає `bun test`. URL тестової бази задає
сервіс `test` у `compose.yml`. Тести очищають таблиці, тому
не запускайте кілька копій одночасно. Після тестів `docker compose --profile test stop test-db`
зупиняє тестову базу й очищає її дані.

Окремий файл: `docker compose run --build --rm test sh -ec 'bunx --bun prisma migrate deploy && bun test test/integration/http.test.ts'`.
Для локального запуску з Bun: `bun install --frozen-lockfile`,
`bunx --bun prisma generate`, `bun run typecheck`, `bun run format:check`,
`bun test test/unit/validators.test.ts`. Інтеграційні тести запускайте лише
з `DATABASE_URL` **окремої тестової БД**, яка містить `test` у назві:
вони очищають усі таблиці перед кожним тестом. Повний тестовий набір:
`bun test`; звіт покриття: `bun run test:coverage`.
На перевірці у Docker з PostgreSQL 18: 98 тестів, 96,64% рядків і 100%
функцій за звітом Bun (показник включає HTTP-шар та згенерований Prisma Client).
Після змін запускайте покриття повторно; CI друкує цей звіт.

### Локальний запуск API та демонстраційні дані

За наявності Bun і запущеної PostgreSQL (`docker compose up -d postgres`):

```bash
bun install --frozen-lockfile
bunx --bun prisma generate
bunx --bun prisma migrate deploy
bun run start
```

Локальні команди читають `DATABASE_URL` із `.env`. `POST /api/students` потребує
існуючу групу; її можна створити через API (`POST /api/faculties`), або
завантажити приклади командою `bun run seed`. **Увага: seed повністю очищає
основні таблиці (TRUNCATE) перед записом демо-даних. Не запускайте його на
БД з потрібними даними.**

### Приклади використання API

Для запитів у Bruno відкрийте колекцію [`bruno/`](bruno/) та дотримуйтесь
[інструкції](bruno/README.md). Вона містить приклади всіх HTTP-маршрутів.

```bash
curl -X POST http://localhost:3000/api/faculties -H "Content-Type: application/json" -d '{"name":"ФІОТ","groupNames":["ІМ-67"]}'
curl -X POST http://localhost:3000/api/students -H "Content-Type: application/json" -d '{"fullName":"Марія Коваль","groupId":1}'
curl http://localhost:3000/api/groups/1?limit=10
curl http://localhost:3000/api/analytics/visits-by-faculty
```

Другий запит поверне `visit[0].visit_id`. Завершити його можна через
`POST /api/visits/{visitId}/end` з JSON `{"endedAt":"2026-12-08T12:00:00Z"}`
(час має бути пізніше за `started_at`). Повний перелік маршрутів, параметри,
відповіді й сценарій інциденту: [docs/api.md](docs/api.md).
API — навчальне демо **без автентифікації**; порт застосунку Compose
прив'язано лише до `127.0.0.1`, як і порти БД та pgAdmin; його не слід
виставляти в інтернет. На вже заповненій БД нова міграція з унікальністю
активних студентів вимагатиме спершу усунути дублікати ПІБ у тій самій групі.

### Структура

- `src/services/` — сценарії CRUD, вибірки й аналітика; `src/http.ts` — HTTP-обгортка.
- `prisma/schema.prisma` та `prisma/migrations/` — модель і відтворювана схема.
- `test/unit/`, `test/integration/` — тести без БД та з реальною PostgreSQL.
- `docs/` — ERD, опис таблиць, SQL-запити й API.

## Сервіси

### PostgreSQL

- **Порт з хоста**: 5433
- **База, ім'я користувача й пароль**: `POSTGRES_DB`, `POSTGRES_USER` і `POSTGRES_PASSWORD` з `.env`
- **Схема**: `bunx --bun prisma migrate deploy` з хоста після `bun install`
- `app` застосовує міграції автоматично при запуску Compose.

### pgAdmin

- **URL**: http://localhost:5050 (порт можна змінити через `PGADMIN_PORT`)
- **Електронна пошта й пароль**: `PGADMIN_DEFAULT_EMAIL` і `PGADMIN_DEFAULT_PASSWORD` з `.env`

## Підключення до бази даних

### Використання pgAdmin

1. Відкрийте http://localhost:5050 у вашому браузері
2. Увійдіть, використовуючи вказані вище облікові дані
3. Додайте новий сервер з наступними налаштуваннями:
   - Назва: Будь-яка назва на ваш вибір
   - Хост: postgres
   - Порт: 5432
   - Ім'я користувача: `POSTGRES_USER` з `.env`
   - Пароль: `POSTGRES_PASSWORD` з `.env`

### Використання командного рядка

```bash
docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```
---

<img width="1281" height="157" alt="1 (2)" src="https://github.com/user-attachments/assets/f7a9d5d3-b45a-4932-a56c-f996b2f4893e" />

## Лабораторні
- [Лабораторна 1 - ER діаграми](https://github.com/d4xaris/polyana-security-system-labs/blob/master/labs/1%20-%20ER%20Diagram/%D0%9B%D0%B0%D0%B1%D0%BE%D1%80%D0%B0%D1%82%D0%BE%D1%80%D0%BD%D0%B0_1_%D0%97%D0%B1%D1%96%D1%80_%D0%B2%D0%B8%D0%BC%D0%BE%D0%B3_%D1%82%D0%B0_%D1%80%D0%BE%D0%B7%D1%80%D0%BE%D0%B1%D0%BA%D0%B0_%D1%81%D1%85%D0%B5%D0%BC%D0%B8_ER.docx)
- [Лабораторна 2 - DDL](https://github.com/d4xaris/polyana-security-system-labs/blob/master/labs/2%20-%20DDL/%D0%9B%D0%B0%D0%B1%D0%BE%D1%80%D0%B0%D1%82%D0%BE%D1%80%D0%BD%D0%B0_2_%D0%97%D0%B2%D1%96%D1%82.docx)
- [Лабораторна 3 - OLTP](https://github.com/d4xaris/polyana-security-system-labs/blob/master/labs/3%20-%20OLTP/%D0%9B%D0%B0%D0%B1%D0%BE%D1%80%D0%B0%D1%82%D0%BE%D1%80%D0%BD%D0%B0_3_%D0%97%D0%B2%D1%96%D1%82.docx)
- [Лабораторна 4 - OLAP](https://github.com/d4xaris/polyana-security-system-labs/blob/master/labs/4%20-%20OLAP/%D0%9B%D0%B0%D0%B1%D0%BE%D1%80%D0%B0%D1%82%D0%BE%D1%80%D0%BD%D0%B0_4_%D0%97%D0%B2%D1%96%D1%82.docx)
- [Лабораторна 5 - Нормалізація](https://github.com/d4xaris/polyana-security-system-labs/blob/lab-5/labs/5%20-%20Normalization/%D0%9B%D0%B0%D0%B1%D0%BE%D1%80%D0%B0%D1%82%D0%BE%D1%80%D0%BD%D0%B0_5_%D0%97%D0%B2%D1%96%D1%82.docx)
- [Лабораторна 6 - Міграції](https://github.com/d4xaris/polyana-security-system-labs/blob/lab-6/labs/6%20-%20Migrations/migration-notes.md)

[Коротенький довідник по матеріалам](https://github.com/d4xaris/polyana-security-system-labs/blob/master/sql-cheat-sheet.md)  
[Словничок термінів](https://github.com/d4xaris/polyana-security-system-labs/blob/master/glossary.md)



## Збереження даних

Дані бази даних зберігаються в Docker volume:
- `postgres_data`: Дані PostgreSQL 18, змонтовані в `/var/lib/postgresql`
- `pgadmin_data`: Конфігурація pgAdmin
