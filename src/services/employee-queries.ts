import { prisma } from "../db";
import { Prisma } from "../generated/prisma/client";
import {
  normalizeFullName,
  normalizePagination,
  type PaginationInput,
} from "../validators";

interface EmployeeSummary {
  employee_id: number;
  full_name: string;
  position: string;
}

const employeeSelect = { employee_id: true, full_name: true, position: true };

export async function searchEmployees(
  name: string,
  options: PaginationInput = {},
) {
  const { limit, offset } = normalizePagination(options);
  const contains = normalizeFullName(name).replace(/[\\%_]/g, "\\$&");
  const where = { full_name: { contains } };

  const [items, total] = await prisma.$transaction(
    [
      prisma.security_employee.findMany({
        where,
        select: employeeSelect,
        orderBy: [{ full_name: "asc" }, { employee_id: "asc" }],
        take: limit,
        skip: offset,
      }),
      prisma.security_employee.count({ where }),
    ],
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );

  return { items, total, limit, offset };
}

interface EmployeeWorkloadRow extends EmployeeSummary {
  incident_count: number;
  average_incident_count: number;
  difference_from_average: number;
}

export async function getEmployeeWorkload() {
  return prisma.$queryRaw<EmployeeWorkloadRow[]>`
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
    ORDER BY incident_count DESC, employee_id`;
}

export async function listEmployeesWithoutIncidents() {
  return prisma.security_employee.findMany({
    where: { incident: { none: {} } },
    select: employeeSelect,
    orderBy: [{ full_name: "asc" }, { employee_id: "asc" }],
  });
}
