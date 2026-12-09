import { prisma } from "#app/db";
import { AppError, ValidationError } from "#app/errors";
import {
  getTopStudentsByVisits,
  getVisitDurationStats,
  getVisitsByFacultyAndMonth,
} from "#app/services/analytics-service";
import {
  getEmployeeWorkload,
  listEmployeesWithoutIncidents,
  searchEmployees,
} from "#app/services/employee-queries";
import {
  createFacultyWithGroups,
  listFacultyGroups,
  listFacultyGroupsPage,
} from "#app/services/faculty/service";
import { deleteGroup } from "#app/services/group/service";
import {
  countIncidentsByTypeAndMonth,
  listIncidentComments,
  listIncidents,
  rankEmployeesByIncidentType,
} from "#app/services/incident/queries";
import {
  createIncidentWithParticipants,
  deleteIncident,
  reassignIncident,
  resolveIncident,
} from "#app/services/incident/service";
import {
  listGroupStudents,
  registerStudentWithVisit,
  softDeleteStudent,
} from "#app/services/student-service";
import { endVisit, getStudentVisits } from "#app/services/visit-service";
import { assertPositiveInt } from "#app/validators";

type Input = Record<string, unknown>;

function object(value: unknown): Input {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ValidationError("Очікується JSON-об'єкт");
  }
  return value as Input;
}

async function body(request: Request): Promise<Input> {
  try {
    return object(await request.json());
  } catch (error) {
    if (error instanceof ValidationError) throw error;
    throw new ValidationError("Некоректний JSON");
  }
}

function string(value: unknown, field: string): string {
  if (typeof value !== "string") {
    throw new ValidationError(`${field} має бути рядком`);
  }
  return value;
}

function number(value: unknown, field: string): number {
  if (typeof value !== "number") {
    throw new ValidationError(`${field} має бути числом`);
  }
  assertPositiveInt(value, field);
  return value;
}

function integer(value: string | null, field: string): number | undefined {
  if (value === null) return undefined;
  const parsed = Number(value);
  if (!/^\d+$/.test(value)) {
    throw new ValidationError(`${field} має бути цілим числом`);
  }
  assertPositiveInt(parsed, field);
  return parsed;
}

function offset(value: string | null): number | undefined {
  if (value === null) return undefined;
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new ValidationError("offset має бути невід'ємним цілим числом");
  }
  return Number(value);
}

function date(value: unknown, field: string): Date {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value)
  ) {
    throw new ValidationError(
      `${field} має бути датою ISO 8601 з часовим поясом`,
    );
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new ValidationError(`${field} має бути коректною датою`);
  }
  return parsed;
}

function optionalDate(value: unknown, field: string): Date | undefined {
  return value === undefined ? undefined : date(value, field);
}

function comment(value: unknown) {
  const input = object(value);
  return {
    employeeId: number(input.employeeId, "employeeId"),
    text: string(input.text, "text"),
  };
}

function pagination(params: URLSearchParams) {
  return {
    limit: integer(params.get("limit"), "limit"),
    offset: offset(params.get("offset")),
  };
}

function json(value: unknown, status = 200): Response {
  return new Response(
    JSON.stringify(value, (_key, item: unknown) =>
      typeof item === "bigint" ? item.toString() : item,
    ),
    { status, headers: { "content-type": "application/json; charset=utf-8" } },
  );
}

function id(segment: string): number {
  const value = integer(segment, "id");
  if (value === undefined) throw new ValidationError("id обов'язковий");
  return value;
}

export async function handleRequest(request: Request): Promise<Response> {
  try {
    const { pathname, searchParams } = new URL(request.url);
    const method = request.method;
    const parts = pathname.split("/").filter(Boolean);
    if (pathname === "/health" && method === "GET") {
      await prisma.$queryRaw`SELECT 1`;
      return json({ status: "ok" });
    }
    if (parts[0] !== "api") return json({ error: "Маршрут не знайдено" }, 404);

    if (pathname === "/api/faculties" && method === "POST") {
      const input = await body(request);
      if (!Array.isArray(input.groupNames))
        throw new ValidationError("groupNames має бути масивом");
      const result = await createFacultyWithGroups({
        name: string(input.name, "name"),
        groupNames: input.groupNames.map((name) => string(name, "groupNames")),
      });
      return json(result, 201);
    }
    if (
      parts[1] === "faculties" &&
      parts.length === 4 &&
      parts[3] === "groups" &&
      method === "GET"
    ) {
      const facultyId = id(parts[2]!);
      if (searchParams.has("limit") || searchParams.has("offset")) {
        return json(
          await listFacultyGroupsPage(facultyId, pagination(searchParams)),
        );
      }
      return json(await listFacultyGroups(facultyId));
    }
    if (parts[1] === "groups" && parts.length === 3) {
      const groupId = id(parts[2]!);
      if (method === "DELETE") return json(await deleteGroup(groupId));
      if (method === "GET")
        return json(await listGroupStudents(groupId, pagination(searchParams)));
    }
    if (pathname === "/api/students" && method === "POST") {
      const input = await body(request);
      return json(
        await registerStudentWithVisit({
          fullName: string(input.fullName, "fullName"),
          groupId: number(input.groupId, "groupId"),
          visitType:
            input.visitType === undefined
              ? undefined
              : string(input.visitType, "visitType"),
          startedAt: optionalDate(input.startedAt, "startedAt"),
        }),
        201,
      );
    }
    if (parts[1] === "students" && parts.length === 3 && method === "DELETE") {
      return json(await softDeleteStudent(id(parts[2]!)));
    }
    if (
      parts[1] === "students" &&
      parts.length === 4 &&
      parts[3] === "visits" &&
      method === "GET"
    ) {
      const order = searchParams.get("order");
      if (order !== null && order !== "asc" && order !== "desc")
        throw new ValidationError("order має бути asc або desc");
      return json(
        await getStudentVisits(id(parts[2]!), {
          ...pagination(searchParams),
          order: order ?? undefined,
        }),
      );
    }
    if (
      parts[1] === "visits" &&
      parts.length === 4 &&
      parts[3] === "end" &&
      method === "POST"
    ) {
      const input = await body(request);
      return json(
        await endVisit(id(parts[2]!), optionalDate(input.endedAt, "endedAt")),
      );
    }
    if (pathname === "/api/incidents" && method === "POST") {
      const input = await body(request);
      if (!Array.isArray(input.participants))
        throw new ValidationError("participants має бути масивом");
      return json(
        await createIncidentWithParticipants({
          visitId: number(input.visitId, "visitId"),
          typeId: number(input.typeId, "typeId"),
          employeeId: number(input.employeeId, "employeeId"),
          severity: string(input.severity, "severity"),
          occurredAt: date(input.occurredAt, "occurredAt"),
          participants: input.participants.map((item) => {
            const participant = object(item);
            return {
              visitId: number(participant.visitId, "visitId"),
              roleId: number(participant.roleId, "roleId"),
            };
          }),
          firstComment:
            input.firstComment === undefined
              ? undefined
              : comment(input.firstComment),
        }),
        201,
      );
    }
    if (pathname === "/api/incidents" && method === "GET") {
      return json(
        await listIncidents({
          severity: string(searchParams.get("severity"), "severity"),
          statusId: integer(searchParams.get("statusId"), "statusId") ?? 0,
          ...pagination(searchParams),
        }),
      );
    }
    if (parts[1] === "incidents" && parts.length >= 3) {
      const incidentId = id(parts[2]!);
      if (parts.length === 3 && method === "DELETE")
        return json(await deleteIncident(incidentId));
      if (parts.length === 4 && parts[3] === "comments" && method === "GET") {
        return json(
          await listIncidentComments(incidentId, pagination(searchParams)),
        );
      }
      if (parts.length === 4 && parts[3] === "resolve" && method === "POST") {
        const input = await body(request);
        return json(
          await resolveIncident({
            incidentId,
            comment: comment(input.comment),
            resolvedAt: optionalDate(input.resolvedAt, "resolvedAt"),
          }),
        );
      }
      if (parts.length === 4 && parts[3] === "reassign" && method === "POST") {
        const input = await body(request);
        return json(
          await reassignIncident({
            incidentId,
            employeeId: number(input.employeeId, "employeeId"),
            comment: comment(input.comment),
          }),
        );
      }
    }
    if (pathname === "/api/employees" && method === "GET") {
      return json(
        await searchEmployees(
          string(searchParams.get("name"), "name"),
          pagination(searchParams),
        ),
      );
    }
    if (pathname === "/api/analytics/employee-workload" && method === "GET")
      return json(await getEmployeeWorkload());
    if (
      pathname === "/api/analytics/employees-without-incidents" &&
      method === "GET"
    )
      return json(await listEmployeesWithoutIncidents());
    if (pathname === "/api/analytics/incidents-by-month" && method === "GET")
      return json(
        await countIncidentsByTypeAndMonth(
          integer(searchParams.get("minCount"), "minCount"),
        ),
      );
    if (pathname === "/api/analytics/employee-rank" && method === "GET")
      return json(
        await rankEmployeesByIncidentType(
          integer(searchParams.get("topPerType"), "topPerType"),
        ),
      );
    if (pathname === "/api/analytics/visits-by-faculty" && method === "GET") {
      return json(
        await getVisitsByFacultyAndMonth({
          from: searchParams.has("from")
            ? date(searchParams.get("from"), "from")
            : undefined,
          to: searchParams.has("to")
            ? date(searchParams.get("to"), "to")
            : undefined,
          minVisits: integer(searchParams.get("minVisits"), "minVisits"),
        }),
      );
    }
    if (pathname === "/api/analytics/visit-durations" && method === "GET")
      return json(await getVisitDurationStats());
    if (pathname === "/api/analytics/top-students" && method === "GET")
      return json(
        await getTopStudentsByVisits({
          limit: integer(searchParams.get("limit"), "limit"),
        }),
      );
    return json({ error: "Маршрут не знайдено" }, 404);
  } catch (error) {
    if (error instanceof AppError) {
      const status =
        error.code === "VALIDATION_ERROR"
          ? 400
          : error.code === "NOT_FOUND"
            ? 404
            : 409;
      return json({ error: error.message, code: error.code }, status);
    }
    console.error(error);
    return json({ error: "Внутрішня помилка сервера" }, 500);
  }
}
