# HTTP API для демонстрації сценаріїв

Адреса за замовчуванням — `http://localhost:3000`. JSON у запитах і
відповідях; дати передавайте у ISO 8601 з часовим поясом (`Z` або `+02:00`).
`GET /health` перевіряє доступність БД. Успішне створення повертає `201`,
інші успішні відповіді — `200`; помилки мають вигляд
`{"error":"...","code":"VALIDATION_ERROR|NOT_FOUND|CONFLICT"}` і коди
`400`, `404`, `409`. Неочікувана помилка дає `500` без деталей БД.
Великі цілі значення SQL (`bigint`) в JSON представлені рядками.

| Метод і маршрут | Призначення й параметри |
| --- | --- |
| `POST /api/faculties` | `{ "name": "ФІОТ", "groupNames": ["ІМ-67"] }`: факультет і групи атомарно |
| `GET /api/faculties/{id}/groups` | Групи за назвою; з `limit` або `offset` повертає `{ items, total, limit, offset }`, інакше — масив усіх груп факультету |
| `DELETE /api/groups/{id}` | Видалити порожню групу, для зайнятої — `409` |
| `GET /api/groups/{id}?limit=20&offset=0` | Активні студенти групи разом із факультетом |
| `POST /api/students` | `{ "fullName": "Марія Коваль", "groupId": 1, "visitType": "Відпочинок", "startedAt": "2026-11-01T10:00:00Z" }`; останні два поля необов'язкові |
| `DELETE /api/students/{id}` | Soft delete; відкритий візит перешкоджає видаленню |
| `GET /api/students/{id}/visits?order=desc&limit=20&offset=0` | Історія візитів активного студента |
| `POST /api/visits/{id}/end` | `{ "endedAt": "2026-11-01T12:00:00Z" }`; поле необов'язкове (поточний час) |
| `POST /api/incidents` | Див. приклад нижче |
| `GET /api/incidents?severity=Високий&statusId=1&limit=20&offset=0` | Фільтр, стабільна пагінація |
| `GET /api/incidents/{id}/comments?limit=20&offset=0` | Коментарі з авторами |
| `POST /api/incidents/{id}/resolve` | `{ "comment": { "employeeId": 1, "text": "Закрито" }, "resolvedAt": "2026-11-01T12:00:00Z" }`; `resolvedAt` необов'язкове |
| `POST /api/incidents/{id}/reassign` | `{ "employeeId": 2, "comment": { "employeeId": 1, "text": "Передано" } }` |
| `DELETE /api/incidents/{id}` | Hard delete разом з учасниками й коментарями в транзакції |
| `GET /api/employees?name=Іван&limit=20&offset=0` | Пошук за частиною імені |
| `GET /api/analytics/visits-by-faculty?from=...&to=...&minVisits=1` | Візити за факультетом/місяцем; `to` не включно |
| `GET /api/analytics/visit-durations` | Середня, мін/макс тривалість за типом |
| `GET /api/analytics/top-students?limit=10` | Рейтинг студентів |
| `GET /api/analytics/incidents-by-month?minCount=1` | Частота типів інцидентів |
| `GET /api/analytics/employee-rank?topPerType=3` | Працівники за типом інциденту |
| `GET /api/analytics/employee-workload` | Навантаження відносно середнього |
| `GET /api/analytics/employees-without-incidents` | Працівники без призначених інцидентів |

`limit` — 1–100, `offset` — невід'ємне число. Перед демонстрацією
інцидентів заповніть довідники й працівників командою `bun run seed`
**лише на порожній або одноразовій демо-БД** (seed видаляє попередні дані).
Приклад створення з ID із демо-даних:

```bash
curl -X POST http://localhost:3000/api/incidents \
  -H "Content-Type: application/json" \
  -d '{"visitId":1,"typeId":1,"employeeId":1,"severity":"Середній","occurredAt":"2026-10-05T15:00:00Z","participants":[{"visitId":1,"roleId":3}],"firstComment":{"employeeId":1,"text":"Зафіксовано"}}'
```

Транзакція створює інцидент, учасників і необов'язковий коментар; відсутній
FK або недійсне значення скасовує всі вставки. Довідникові статуси «Новий»
та «Опрацьовано» потрібні для створення й завершення інцидентів.
