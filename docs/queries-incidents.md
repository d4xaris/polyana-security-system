# d4xaris

# Аналітичні запити

Реалізація SQL для інцидентів: [`src/services/incident/queries.ts`](../src/services/incident/queries.ts).
Prisma передає аргументи як параметри PostgreSQL. Значення `COUNT(*)` і `ROW_NUMBER()` повертаються як `bigint` у TypeScript.

## Кількість інцидентів за типом і місяцем

**Бізнес-питання:** які типи інцидентів повторюються в конкретному місяці?
`countIncidentsByTypeAndMonth(minCount = 1)` приймає мінімальну кількість інцидентів у групі (`$1`).

```sql
SELECT t.type_id, t.name AS type_name,
       DATE_TRUNC('month', i.occurred_at) AS month,
       COUNT(*) AS incident_count
FROM incident i
JOIN incident_type t ON t.type_id = i.type_id
GROUP BY t.type_id, t.name, DATE_TRUNC('month', i.occurred_at)
HAVING COUNT(*) >= $1
ORDER BY month DESC, incident_count DESC, t.type_id;
```

`DATE_TRUNC` зводить час події до початку календарного місяця. `HAVING`
відсіює вже згруповані рядки з кількістю менше потрібної. Порожні місяці не повертаються.

Приклад для `minCount = 2` (`month` показано як дату):

| type_id | type_name | month      | incident_count |
| ------- | --------- | ---------- | -------------- |
| 1       | Конфлікт  | 2026-11-01 | 2              |

## Топ працівників за кількістю призначених інцидентів

**Бізнес-питання:** на кого припадає найбільше призначених інцидентів кожного типу?
`rankEmployeesByIncidentType(topPerType = 3)` повертає до `$1` працівників
окремо для кожного типу за весь час.

```sql
WITH employee_counts AS (
  SELECT i.type_id, i.employee_id, COUNT(*) AS incident_count
  FROM incident i
  GROUP BY i.type_id, i.employee_id
), ranked AS (
  SELECT type_id, employee_id, incident_count,
         ROW_NUMBER() OVER (
           PARTITION BY type_id
           ORDER BY incident_count DESC, employee_id
         ) AS rank
  FROM employee_counts
)
SELECT r.type_id, t.name AS type_name, r.employee_id,
       e.full_name, r.incident_count, r.rank
FROM ranked r
JOIN incident_type t ON t.type_id = r.type_id
JOIN security_employee e ON e.employee_id = r.employee_id
WHERE r.rank <= $1
ORDER BY r.type_id, r.rank;
```

Перший CTE рахує інциденти для кожної пари «тип — відповідальний працівник».
`ROW_NUMBER()` починається з 1 у кожному типі; за однакової кількості нижчий
`employee_id` отримує вище місце. Рейтинг показує обсяг призначень, включно
з відкритими інцидентами. Авторство коментарів у розрахунку не використовується.

Приклад для `topPerType = 1`:

| type_id | type_name   | employee_id | full_name          | incident_count | rank |
| ------- | ----------- | ----------- | ------------------ | -------------- | ---- |
| 1       | Конфлікт    | 1           | Тестовий охоронець | 1              | 1    |
| 2       | Пошкодження | 2           | Інший охоронець    | 2              | 1    |
