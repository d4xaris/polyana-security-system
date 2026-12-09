# Запити до працівників охорони

Реалізація: [`src/services/employee-queries.ts`](../src/services/employee-queries.ts).
Пошук `searchEmployees` фільтрує за частиною ПІБ (Prisma `contains`),
повертає `total`, сторінки `LIMIT/OFFSET`, сортує за ПІБ та ID.
Спеціальні символи `LIKE` екрануються; `items` і `total` читаються
в транзакції з `REPEATABLE READ`.

## Сценарії виконання

- **Створення:** `createFacultyWithGroups` атомарно додає факультет і його групи; якщо назва групи вже зайнята, усі вставки відкочуються.
- **Оновлення:** `reassignIncident` змінює відповідального за відкритий інцидент і в тій самій транзакції записує коментар.
- **Видалення:** `deleteGroup` фізично видаляє порожню групу, а зовнішній ключ блокує видалення, якщо в групі є студенти, зокрема архівовані.
- **Простий SELECT 1:** `searchEmployees` шукає працівників за частиною ПІБ і повертає відсортовану сторінку результатів.
- **Простий SELECT 2:** `listFacultyGroups` повертає групи вибраного факультету, відсортовані за назвою.
- **Аналітика:** `getEmployeeWorkload` порівнює навантаження кожного працівника із середнім по команді, а `listEmployeesWithoutIncidents` знаходить працівників без призначених інцидентів.

## Навантаження порівняно із середнім

**Бізнес-питання:** кому призначено більше/менше інцидентів, ніж у
середньому по команді, включно з працівниками без інцидентів?

```sql
WITH employee_counts AS (
  SELECT e.employee_id, e.full_name, e.position,
         COUNT(i.incident_id)::int AS incident_count
  FROM security_employee e
  LEFT JOIN incident i ON i.employee_id = e.employee_id
  GROUP BY e.employee_id
)
SELECT employee_id, full_name, position, incident_count,
       (AVG(incident_count) OVER ())::float8 AS average_incident_count,
       (incident_count - AVG(incident_count) OVER ())::float8 AS difference_from_average
FROM employee_counts
ORDER BY incident_count DESC, employee_id;
```

`LEFT JOIN` зберігає працівників із нулем інцидентів; CTE підсумовує
призначення, віконне `AVG` порівнює кожного із середнім по всіх.
Коментарі не вважаються призначеннями.

| full_name | incident_count | average_incident_count | difference_from_average |
| --- | ---: | ---: | ---: |
| Перший охоронець | 2 | 1 | 1 |
| Другий охоронець | 0 | 1 | -1 |

## Працівники без інцидентів

**Бізнес-питання:** хто ще не був відповідальним за жоден інцидент?

Реалізовано Prisma `where: { incident: { none: {} } }` (семантика
`NOT EXISTS` для пов'язаних інцидентів), із сортуванням за ПІБ та ID.
Працівник, що тільки залишав коментарі, також входить у цей список.
