import { afterAll, beforeEach, expect, test } from "bun:test";
import { prisma } from "#app/db";
import { createIncidentFixtures, INCIDENT_DATE } from "../fixtures/incidents";
import {
  createGroupWithFaculty,
  createStudent,
  createVisit,
} from "../fixtures/students";
import { resetDb } from "../support/db";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

test("chk_incident_severity відхиляє недопустиму тяжкість без зміни запису", async () => {
  const { visit, employee, type, open } = await createIncidentFixtures();
  const incident = await prisma.incident.create({
    data: {
      visit_id: visit.visit_id,
      employee_id: employee.employee_id,
      type_id: type.type_id,
      status_id: open.status_id,
      severity: "Високий",
      occurred_at: INCIDENT_DATE,
    },
  });

  await expect(
    Promise.resolve(prisma.$executeRaw`
    UPDATE incident SET severity = ${"Невідомий"} WHERE incident_id = ${incident.incident_id}
  `),
  ).rejects.toThrow("chk_incident_severity");
  expect(
    await prisma.incident.findUnique({
      where: { incident_id: incident.incident_id },
    }),
  ).toEqual(incident);
});

test("chk_visit_dates дозволяє відкриті візити, але вимагає додатну тривалість", async () => {
  const group = await createGroupWithFaculty();
  const student = await createStudent(group.group_id, "Тестовий студент");
  const startedAt = new Date("2026-11-01T10:00:00Z");
  const visit = await createVisit(student.student_id, startedAt);
  expect(visit.ended_at).toBeNull();

  const where = { visit_id: visit.visit_id };
  await expect(
    Promise.resolve(
      prisma.visit.update({ where, data: { ended_at: startedAt } }),
    ),
  ).rejects.toThrow("chk_visit_dates");

  await expect(
    Promise.resolve(prisma.$executeRaw`
    UPDATE visit SET ended_at = ${new Date("2026-11-01T09:59:59Z")}
    WHERE visit_id = ${visit.visit_id}
  `),
  ).rejects.toThrow("chk_visit_dates");
  expect((await prisma.visit.findUnique({ where }))?.ended_at).toBeNull();
});

test("частковий унікальний індекс не допускає дублікат активного студента, але дозволяє архівного", async () => {
  const group = await createGroupWithFaculty();
  const data = { group_id: group.group_id, full_name: "Марія Коваль" };
  const first = await prisma.student.create({ data });
  await expect(
    Promise.resolve(prisma.student.create({ data })),
  ).rejects.toThrow();
  await prisma.student.update({
    where: { student_id: first.student_id },
    data: { deleted_at: new Date("2026-11-01T12:00:00Z") },
  });
  expect((await prisma.student.create({ data })).student_id).not.toBe(
    first.student_id,
  );
});
