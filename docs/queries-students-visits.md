# setlors

# Запити

## Сценарії виконання

- **Створення:** `registerStudentWithVisit` в одній транзакції реєструє студента в наявній групі та відкриває його перший візит.
- **Оновлення:** `endVisit` записує `ended_at` лише для відкритого візиту, якщо час завершення пізніший за початок.
- **Видалення:** `softDeleteStudent` встановлює `deleted_at`, якщо студент не має відкритого візиту, і зберігає його історію.
- **Простий SELECT 1:** `getStudentVisits` повертає відсортовану сторінку візитів активного студента.
- **Простий SELECT 2:** `listGroupStudents` через два `JOIN` повертає активних студентів групи разом із назвами групи й факультету.
- **Аналітика:** `getVisitsByFacultyAndMonth`, `getVisitDurationStats` і `getTopStudentsByVisits` показують відповідно відвідуваність факультетів за місяцями, тривалість завершених візитів за типом і рейтинг активних студентів.

## Прості SELECT

### 1. Візити студента: `getStudentVisits` (`visit-service.ts`)

```sql
SELECT * FROM visit
WHERE student_id = $1
ORDER BY started_at DESC, visit_id DESC
LIMIT $2 OFFSET $3;
```

- сортування за часом (`asc`/`desc`), `visit_id` робить порядок стабільним;
- пагінація (за замовчуванням 20, максимум 100) і окремий `total`;
- видалений або неіснуючий студент дає `NotFoundError`.

### 2. Студенти групи: `listGroupStudents` (`student-service.ts`)

```sql
SELECT s.student_id, s.full_name, g.name AS group_name, f.name AS faculty_name
FROM student s
JOIN student_group g ON g.group_id = s.group_id
JOIN faculty f ON f.faculty_id = g.faculty_id
WHERE s.group_id = $1 AND s.deleted_at IS NULL
ORDER BY s.full_name, s.student_id
LIMIT $2 OFFSET $3;
```

- два JOIN (студент → група → факультет), `deleted_at IS NULL` ховає видалених.

## Аналітичні запити

### 1. Візити по факультетах за місяцями: `getVisitsByFacultyAndMonth`

Питання: як змінюється відвідуваність факультетів по місяцях?

```sql
SELECT f.name AS faculty_name,
       to_char(date_trunc('month', v.started_at), 'YYYY-MM') AS month,
       COUNT(*)::int AS visits_count,
       COUNT(DISTINCT v.student_id)::int AS unique_students
FROM visit v
JOIN student s ON s.student_id = v.student_id
JOIN student_group g ON g.group_id = s.group_id
JOIN faculty f ON f.faculty_id = g.faculty_id
WHERE TRUE
  AND v.started_at >= $1  -- умова додається лише за наявності from
  AND v.started_at < $2   -- умова додається лише за наявності to
GROUP BY f.name, date_trunc('month', v.started_at)
HAVING COUNT(*) >= $3
ORDER BY month, f.name;
```

- 4 таблиці, `GROUP BY` за факультетом і місяцем, `HAVING` відсікає малі групи;
- візити видалених студентів рахуються: soft delete зберігає історію для аналітики.

| faculty_name | month   | visits_count | unique_students |
| ------------ | ------- | ------------ | --------------- |
| ФІОТ         | 2026-10 | 12           | 12              |
| ФПМ          | 2026-11 | 3            | 3               |

### 2. Тривалість візитів за типом (CTE): `getVisitDurationStats`

Питання: скільки часу тривають візити різних типів і чим вони відрізняються від середнього?

```sql
WITH finished AS (
  SELECT v.visit_id, v.visit_type,
         EXTRACT(EPOCH FROM (v.ended_at - v.started_at)) / 60.0 AS minutes
  FROM visit v WHERE v.ended_at IS NOT NULL
),
overall AS (SELECT AVG(minutes) AS overall_avg FROM finished)
SELECT f.visit_type, COUNT(*)::int AS visits_count,
       ROUND(AVG(f.minutes)::numeric, 1)::float8 AS avg_minutes,
       ROUND(MIN(f.minutes)::numeric, 1)::float8 AS min_minutes,
       ROUND(MAX(f.minutes)::numeric, 1)::float8 AS max_minutes,
       ROUND((AVG(f.minutes) - o.overall_avg)::numeric, 1)::float8 AS diff_from_overall
FROM finished f CROSS JOIN overall o
GROUP BY f.visit_type, o.overall_avg
ORDER BY AVG(f.minutes) DESC, f.visit_type;
```

- CTE `finished` відкидає відкриті візити, `overall` дає одну загальну середню для порівняння.

| visit_type | visits_count | avg_minutes | min_minutes | max_minutes | diff_from_overall |
| --- | ---: | ---: | ---: | ---: | ---: |
| Відпочинок | 3 | 80 | 60 | 120 | 2 |
| Культурний захід | 2 | 75 | 30 | 120 | -3 |

### 3. Топ студентів за відвідуваністю: `getTopStudentsByVisits`

Питання: хто відвідує найчастіше і яке його місце на своєму факультеті?

```sql
WITH student_stats AS (
  SELECT s.student_id, s.full_name, f.name AS faculty_name,
          COUNT(v.visit_id) AS visits_count,
          COALESCE(SUM(EXTRACT(EPOCH FROM (v.ended_at - v.started_at))), 0) / 60.0 AS total_minutes
  FROM student s
  JOIN student_group g ON g.group_id = s.group_id
  JOIN faculty f ON f.faculty_id = g.faculty_id
  JOIN visit v ON v.student_id = s.student_id
  WHERE s.deleted_at IS NULL
  GROUP BY s.student_id, s.full_name, f.name
),
ranked AS (
  SELECT *,
          ROW_NUMBER() OVER (ORDER BY visits_count DESC, full_name, student_id) AS place,
         RANK() OVER (PARTITION BY faculty_name ORDER BY visits_count DESC) AS rank_in_faculty
  FROM student_stats
)
SELECT student_id, full_name, faculty_name,
       visits_count::int AS visits_count,
       ROUND(total_minutes::numeric, 1)::float8 AS total_minutes,
       place::int AS place, rank_in_faculty::int AS rank_in_faculty
FROM ranked WHERE place <= $1 ORDER BY place;
```

- `ROW_NUMBER()` дає наскрізне місце, `RANK() ... PARTITION BY` місце на факультеті;
- видалені студенти в рейтинг не потрапляють.

| full_name | faculty_name | visits_count | total_minutes | place | rank_in_faculty |
| --- | --- | ---: | ---: | ---: | ---: |
| Руднікова Вероніка | ФІОТ | 3 | 210 | 1 | 1 |
| Стеблевець Олександр | ФІОТ | 2 | 60 | 2 | 2 |
