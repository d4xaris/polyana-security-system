import { afterAll, beforeEach, expect, test } from "bun:test";
import { prisma } from "#app/db";
import { handleRequest } from "#app/http";
import { createIncidentFixtures, INCIDENT_DATE } from "../fixtures/incidents";
import { resetDb } from "../support/db";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

function call(path: string, method = "GET", data?: unknown) {
  return handleRequest(
    new Request(`http://localhost:3000${path}`, {
      method,
      ...(data === undefined
        ? {}
        : {
            headers: { "content-type": "application/json" },
            body: JSON.stringify(data),
          }),
    }),
  );
}

test("HTTP: створення факультету, студента, візиту, завершення і звіт", async () => {
  const facultyResponse = await call("/api/faculties", "POST", {
    name: "ФІОТ",
    groupNames: ["ІМ-67"],
  });
  expect(facultyResponse.status).toBe(201);
  const faculty = (await facultyResponse.json()) as {
    student_group: { group_id: number }[];
  };
  const groupId = faculty.student_group[0]!.group_id;

  const start = "2026-11-01T10:00:00Z";
  const studentResponse = await call("/api/students", "POST", {
    groupId,
    fullName: "Марія Коваль",
    startedAt: start,
  });
  expect(studentResponse.status).toBe(201);
  const student = (await studentResponse.json()) as {
    student_id: number;
    visit: { visit_id: number }[];
  };
  const visitId = student.visit[0]!.visit_id;
  expect(
    ((await (await call(`/api/groups/${groupId}`)).json()) as { total: number })
      .total,
  ).toBe(1);
  expect(
    (
      (await (
        await call(`/api/students/${student.student_id}/visits`)
      ).json()) as {
        total: number;
      }
    ).total,
  ).toBe(1);

  const ended = await call(`/api/visits/${visitId}/end`, "POST", {
    endedAt: "2026-11-01T11:00:00Z",
  });
  expect(ended.status).toBe(200);
  expect(((await ended.json()) as { ended_at: string }).ended_at).toBe(
    "2026-11-01T11:00:00.000Z",
  );

  const report = await call("/api/analytics/visits-by-faculty");
  expect(await report.json()).toEqual([
    {
      faculty_name: "ФІОТ",
      month: "2026-11",
      visits_count: 1,
      unique_students: 1,
    },
  ]);
});

test("HTTP: коректні коди для помилок, порожніх значень та конфліктів", async () => {
  expect((await call("/wrong")).status).toBe(404);
  expect((await call("/api/groups/abc")).status).toBe(400);
  expect((await call("/api/students", "POST", {})).status).toBe(400);
  expect(
    (await call("/api/students", "POST", { groupId: 999, fullName: "Марія" }))
      .status,
  ).toBe(404);
  expect(
    (await call("/api/analytics/incidents-by-month?minCount=0")).status,
  ).toBe(400);

  const group = await prisma.faculty.create({
    data: { name: "ФІОТ", student_group: { create: [{ name: "ІМ-67" }] } },
    include: { student_group: true },
  });
  const input = {
    groupId: group.student_group[0]!.group_id,
    fullName: "Марія Коваль",
  };
  expect((await call("/api/students", "POST", input)).status).toBe(201);
  const duplicate = await call("/api/students", "POST", input);
  expect(duplicate.status).toBe(409);
  expect(((await duplicate.json()) as { code: string }).code).toBe("CONFLICT");
});

test("HTTP: інцидент, коментар, аналітика з bigint, закриття й каскадне видалення", async () => {
  const { visit, employee, type, role, open, resolved } =
    await createIncidentFixtures();
  const created = await call("/api/incidents", "POST", {
    visitId: visit.visit_id,
    typeId: type.type_id,
    employeeId: employee.employee_id,
    severity: "Високий",
    occurredAt: INCIDENT_DATE.toISOString(),
    participants: [{ visitId: visit.visit_id, roleId: role.role_id }],
    firstComment: { employeeId: employee.employee_id, text: "Зафіксовано" },
  });
  expect(created.status).toBe(201);
  const incident = (await created.json()) as { incident_id: number };
  expect(
    (
      (await (
        await call(`/api/incidents?severity=Високий&statusId=${open.status_id}`)
      ).json()) as { total: number }
    ).total,
  ).toBe(1);
  const monthly = (await (
    await call("/api/analytics/incidents-by-month")
  ).json()) as {
    incident_count: string;
  }[];
  expect(monthly[0]?.incident_count).toBe("1");
  const comments = (await (
    await call(`/api/incidents/${incident.incident_id}/comments`)
  ).json()) as unknown[];
  expect(comments).toHaveLength(1);

  const closed = await call(
    `/api/incidents/${incident.incident_id}/resolve`,
    "POST",
    {
      resolvedAt: "2026-11-01T12:00:00Z",
      comment: { employeeId: employee.employee_id, text: "Опрацьовано" },
    },
  );
  expect(closed.status).toBe(200);
  expect(((await closed.json()) as { status_id: number }).status_id).toBe(
    resolved.status_id,
  );
  expect(
    (
      await call(`/api/incidents/${incident.incident_id}/resolve`, "POST", {
        comment: { employeeId: employee.employee_id, text: "Ще раз" },
      })
    ).status,
  ).toBe(409);
  expect(
    (await call(`/api/incidents/${incident.incident_id}`, "DELETE")).status,
  ).toBe(200);
  expect(await prisma.incident_comment.count()).toBe(0);
  expect(await prisma.incident_participant.count()).toBe(0);
});

test("HTTP: некоректний JSON повертає 400, невідомі маршрути — 404", async () => {
  const invalid = await handleRequest(
    new Request("http://localhost/api/students", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{bad",
    }),
  );
  expect(invalid.status).toBe(400);
  expect((await call("/api/unknown")).status).toBe(404);
});
