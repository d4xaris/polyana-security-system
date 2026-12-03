import { prisma } from "../db";
import { Prisma } from "../generated/prisma/client";
import {
  assertDateRange,
  assertPositiveInt,
  normalizePagination,
} from "../validators";

export interface FacultyMonthRow {
  faculty_name: string;
  month: string;
  visits_count: number;
  unique_students: number;
}

export interface FacultyMonthOptions {
  from?: Date; // включно
  to?: Date; // не включно
  minVisits?: number;
}

/*
   - візити по факультетах за місяцями
   - таблиці visit, student, student_group, faculty
   - візити видалених студентів теж рахуються (soft delete зберігає історію для аналітики)
 */
export async function getVisitsByFacultyAndMonth(
  options: FacultyMonthOptions = {},
) {
  const { from, to } = options;
  const minVisits = options.minVisits ?? 1;
  assertDateRange(from, to);
  assertPositiveInt(minVisits, "minVisits");

  const fromFilter = from
    ? Prisma.sql`AND v.started_at >= ${from.toISOString()}::timestamp`
    : Prisma.empty;
  const toFilter = to
    ? Prisma.sql`AND v.started_at < ${to.toISOString()}::timestamp`
    : Prisma.empty;

  return prisma.$queryRaw<FacultyMonthRow[]>`
    SELECT f.name                                          AS faculty_name,
           to_char(date_trunc('month', v.started_at), 'YYYY-MM') AS month,
           COUNT(*)::int                                   AS visits_count,
           COUNT(DISTINCT v.student_id)::int               AS unique_students
    FROM visit v
    JOIN student s       ON s.student_id = v.student_id
    JOIN student_group g ON g.group_id   = s.group_id
    JOIN faculty f       ON f.faculty_id = g.faculty_id
    WHERE TRUE ${fromFilter} ${toFilter}
    GROUP BY f.name, date_trunc('month', v.started_at)
    HAVING COUNT(*) >= ${minVisits}
    ORDER BY month, f.name`;
}

export interface VisitDurationRow {
  visit_type: string;
  visits_count: number;
  avg_minutes: number;
  min_minutes: number;
  max_minutes: number;
  diff_from_overall: number;
}

/*
   - тривалість завершених візитів за типом (CTE) і відхилення від середньої по всіх
   - відкриті візити не враховуються
 */

export async function getVisitDurationStats() {
  return prisma.$queryRaw<VisitDurationRow[]>`
    WITH finished AS (
      SELECT v.visit_id,
             v.visit_type,
             EXTRACT(EPOCH FROM (v.ended_at - v.started_at)) / 60.0 AS minutes
      FROM visit v
      WHERE v.ended_at IS NOT NULL
    ),
    overall AS (
      SELECT AVG(minutes) AS overall_avg FROM finished
    )
    SELECT f.visit_type,
           COUNT(*)::int                                              AS visits_count,
           ROUND(AVG(f.minutes)::numeric, 1)::float8                  AS avg_minutes,
           ROUND(MIN(f.minutes)::numeric, 1)::float8                  AS min_minutes,
           ROUND(MAX(f.minutes)::numeric, 1)::float8                  AS max_minutes,
           ROUND((AVG(f.minutes) - o.overall_avg)::numeric, 1)::float8 AS diff_from_overall
    FROM finished f
    CROSS JOIN overall o
    GROUP BY f.visit_type, o.overall_avg
    ORDER BY AVG(f.minutes) DESC, f.visit_type`;
}

export interface TopStudentRow {
  student_id: number;
  full_name: string;
  faculty_name: string;
  visits_count: number;
  total_minutes: number;
  place: number;
  rank_in_faculty: number;
}

/*
   - топ студентів за кількістю візитів із рангом у межах факультету
   - CTE + віконні функції ROW_NUMBER (загальне місце) та RANK ... PARTITION BY (місце на факультеті)
   - видалені студенти в рейтинг не потрапляють
 */

export async function getTopStudentsByVisits(options: { limit?: number } = {}) {
  const { limit } = normalizePagination({ limit: options.limit ?? 10 });

  return prisma.$queryRaw<TopStudentRow[]>`
    WITH student_stats AS (
      SELECT s.student_id,
             s.full_name,
             f.name AS faculty_name,
             COUNT(v.visit_id) AS visits_count,
             COALESCE(SUM(EXTRACT(EPOCH FROM (v.ended_at - v.started_at))), 0) / 60.0 AS total_minutes
      FROM student s
      JOIN student_group g ON g.group_id   = s.group_id
      JOIN faculty f       ON f.faculty_id = g.faculty_id
      JOIN visit v         ON v.student_id = s.student_id
      WHERE s.deleted_at IS NULL
      GROUP BY s.student_id, s.full_name, f.name
    ),
    ranked AS (
      SELECT ss.*,
             ROW_NUMBER() OVER (ORDER BY ss.visits_count DESC, ss.full_name, ss.student_id) AS place,
             RANK() OVER (PARTITION BY ss.faculty_name ORDER BY ss.visits_count DESC)       AS rank_in_faculty
      FROM student_stats ss
    )
    SELECT student_id,
           full_name,
           faculty_name,
           visits_count::int                          AS visits_count,
           ROUND(total_minutes::numeric, 1)::float8   AS total_minutes,
           place::int                                 AS place,
           rank_in_faculty::int                       AS rank_in_faculty
    FROM ranked
    WHERE place <= ${limit}
    ORDER BY place`;
}
