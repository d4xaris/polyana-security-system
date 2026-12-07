import { prisma } from "#app/db";
import { Prisma } from "#app/generated/prisma/client";
import { assertIncidentSeverity } from "#app/incident-severity";
import {
  assertPositiveInt,
  normalizePagination,
  type PaginationInput,
} from "#app/validators";

export async function listIncidents(
  filters: PaginationInput & { severity: string; statusId: number },
) {
  assertIncidentSeverity(filters.severity);
  assertPositiveInt(filters.statusId, "statusId");
  const { limit, offset } = normalizePagination(filters);
  const where = { severity: filters.severity, status_id: filters.statusId };

  const [items, total] = await prisma.$transaction(
    [
      prisma.incident.findMany({
        where,
        orderBy: [{ occurred_at: "desc" }, { incident_id: "desc" }],
        take: limit,
        skip: offset,
      }),
      prisma.incident.count({ where }),
    ],
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );

  return { items, total, limit, offset };
}

interface IncidentCommentRow {
  comment_id: number;
  text: string;
  created_at: Date;
  employee_id: number;
  author_name: string;
  author_position: string;
}

export async function listIncidentComments(
  incidentId: number,
  options: PaginationInput = {},
) {
  assertPositiveInt(incidentId, "incidentId");
  const { limit, offset } = normalizePagination(options);

  return prisma.$queryRaw<IncidentCommentRow[]>`
    SELECT c.comment_id, c.text, c.created_at, e.employee_id,
           e.full_name AS author_name, e.position AS author_position
    FROM incident_comment c
    JOIN security_employee e ON e.employee_id = c.employee_id
    WHERE c.incident_id = ${incidentId}
    ORDER BY c.created_at, c.comment_id
    LIMIT ${limit} OFFSET ${offset}`;
}

interface MonthlyIncidentRow {
  type_id: number;
  type_name: string;
  month: Date;
  incident_count: bigint;
}

export async function countIncidentsByTypeAndMonth(minCount = 1) {
  assertPositiveInt(minCount, "minCount");

  return prisma.$queryRaw<MonthlyIncidentRow[]>`
    SELECT t.type_id, t.name AS type_name,
           DATE_TRUNC('month', i.occurred_at) AS month,
           COUNT(*) AS incident_count
    FROM incident i
    JOIN incident_type t ON t.type_id = i.type_id
    GROUP BY t.type_id, t.name, DATE_TRUNC('month', i.occurred_at)
    HAVING COUNT(*) >= ${minCount}
    ORDER BY month DESC, incident_count DESC, t.type_id`;
}

interface EmployeeRankRow {
  type_id: number;
  type_name: string;
  employee_id: number;
  full_name: string;
  incident_count: bigint;
  rank: bigint;
}

export async function rankEmployeesByIncidentType(topPerType = 3) {
  assertPositiveInt(topPerType, "topPerType");

  return prisma.$queryRaw<EmployeeRankRow[]>`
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
    WHERE r.rank <= ${topPerType}
    ORDER BY r.type_id, r.rank`;
}
