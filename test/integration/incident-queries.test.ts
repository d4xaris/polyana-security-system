import { afterAll, beforeEach, expect, test } from "bun:test";
import { prisma } from "#app/db";
import { ValidationError } from "#app/errors";
import { Prisma } from "#app/generated/prisma/client";
import {
  countIncidentsByTypeAndMonth,
  listIncidentComments,
  listIncidents,
  rankEmployeesByIncidentType,
} from "#app/services/incident/queries";
import { createIncidentFixtures, INCIDENT_DATE } from "../fixtures/incidents";
import { resetDb } from "../support/db";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

type IncidentOverrides = Partial<Prisma.incidentUncheckedCreateInput>;

async function queryFixtures() {
  const { visit, employee, type, open, resolved } =
    await createIncidentFixtures();
  const otherEmployee = await prisma.security_employee.create({
    data: {
      full_name: "Інший охоронець",
      position: "Старший зміни",
      phone: "+380501234502",
    },
  });
  const otherType = await prisma.incident_type.create({
    data: { name: "Пошкодження" },
  });

  function addIncident(overrides: IncidentOverrides = {}) {
    return prisma.incident.create({
      data: {
        visit_id: visit.visit_id,
        type_id: type.type_id,
        employee_id: employee.employee_id,
        status_id: open.status_id,
        severity: "Високий",
        occurred_at: INCIDENT_DATE,
        ...overrides,
      },
    });
  }

  return {
    addIncident,
    employee,
    otherEmployee,
    type,
    otherType,
    open,
    resolved,
  };
}

test("фільтрує за severity і статусом, сортує та повертає сторінку", async () => {
  const { addIncident, open, resolved } = await queryFixtures();
  const older = await addIncident({
    occurred_at: new Date("2026-10-31T23:59:59Z"),
  });
  const first = await addIncident();
  const second = await addIncident();
  await addIncident({ severity: "Низький" });
  await addIncident({
    status_id: resolved.status_id,
    resolved_at: INCIDENT_DATE,
  });
  const filters = { severity: "Високий", statusId: open.status_id };

  const page = await listIncidents({ ...filters, limit: 2 });
  expect(page).toMatchObject({ total: 3, limit: 2, offset: 0 });
  expect(page.items.map((row) => row.incident_id)).toEqual([
    second.incident_id,
    first.incident_id,
  ]);
  expect(await listIncidents({ ...filters, limit: 2, offset: 2 })).toEqual({
    items: [older],
    total: 3,
    limit: 2,
    offset: 2,
  });
  expect(await listIncidents({ ...filters, offset: 20 })).toMatchObject({
    items: [],
    total: 3,
  });
});

test("вибирає коментарі потрібного інциденту з авторами та стабільним порядком", async () => {
  const { addIncident, employee, otherEmployee } = await queryFixtures();
  const target = await addIncident();
  const other = await addIncident();
  const unrelated = {
    incident_id: other.incident_id,
    employee_id: employee.employee_id,
  };
  const first = await prisma.incident_comment.create({
    data: {
      incident_id: target.incident_id,
      employee_id: employee.employee_id,
      text: "Перший",
      created_at: INCIDENT_DATE,
    },
  });
  const second = await prisma.incident_comment.create({
    data: {
      incident_id: target.incident_id,
      employee_id: otherEmployee.employee_id,
      text: "Другий",
      created_at: INCIDENT_DATE,
    },
  });
  await prisma.incident_comment.create({
    data: { ...unrelated, text: "Інший інцидент" },
  });

  expect(await listIncidentComments(target.incident_id)).toEqual([
    {
      comment_id: first.comment_id,
      text: "Перший",
      created_at: INCIDENT_DATE,
      employee_id: employee.employee_id,
      author_name: employee.full_name,
      author_position: employee.position,
    },
    {
      comment_id: second.comment_id,
      text: "Другий",
      created_at: INCIDENT_DATE,
      employee_id: otherEmployee.employee_id,
      author_name: otherEmployee.full_name,
      author_position: otherEmployee.position,
    },
  ]);
  expect(
    await listIncidentComments(target.incident_id, { limit: 1, offset: 1 }),
  ).toMatchObject([{ comment_id: second.comment_id }]);
  expect(await listIncidentComments(999)).toEqual([]);
});

test("групує за календарним місяцем і типом та відкидає групи нижче порога", async () => {
  const { addIncident, type, otherType } = await queryFixtures();
  const endOfOctober = new Date("2026-10-31T23:59:59Z");
  const startOfNovember = new Date("2026-11-01T00:00:00Z");
  await addIncident({ occurred_at: endOfOctober });
  await addIncident({ occurred_at: startOfNovember });
  await addIncident();
  await addIncident({ type_id: otherType.type_id });

  expect(await countIncidentsByTypeAndMonth(2)).toEqual([
    {
      type_id: type.type_id,
      type_name: type.name,
      month: startOfNovember,
      incident_count: 2n,
    },
  ]);
  const rows = await countIncidentsByTypeAndMonth();
  expect(
    rows.map(({ type_id, month, incident_count }) => [
      type_id,
      month,
      incident_count,
    ]),
  ).toEqual([
    [type.type_id, startOfNovember, 2n],
    [otherType.type_id, startOfNovember, 1n],
    [type.type_id, new Date("2026-10-01T00:00:00Z"), 1n],
  ]);
});

test("ранжує в межах типу, розв'язує нічию за employee_id та обмежує кожну групу", async () => {
  const { addIncident, employee, otherEmployee, type, otherType } =
    await queryFixtures();
  await addIncident();
  await addIncident({ employee_id: otherEmployee.employee_id });
  await addIncident({ type_id: otherType.type_id });
  await addIncident({
    type_id: otherType.type_id,
    employee_id: otherEmployee.employee_id,
  });
  await addIncident({
    type_id: otherType.type_id,
    employee_id: otherEmployee.employee_id,
  });

  expect(await rankEmployeesByIncidentType(1)).toEqual([
    {
      type_id: type.type_id,
      type_name: type.name,
      employee_id: employee.employee_id,
      full_name: employee.full_name,
      incident_count: 1n,
      rank: 1n,
    },
    {
      type_id: otherType.type_id,
      type_name: otherType.name,
      employee_id: otherEmployee.employee_id,
      full_name: otherEmployee.full_name,
      incident_count: 2n,
      rank: 1n,
    },
  ]);
  const rows = await rankEmployeesByIncidentType();
  expect(rows.map(({ employee_id, rank }) => [employee_id, rank])).toEqual([
    [employee.employee_id, 1n],
    [otherEmployee.employee_id, 2n],
    [otherEmployee.employee_id, 1n],
    [employee.employee_id, 2n],
  ]);
});

test("валідує фільтри, пагінацію і параметри аналітики", async () => {
  await expect(
    listIncidents({ severity: "невідомий", statusId: 1 }),
  ).rejects.toBeInstanceOf(ValidationError);
  await expect(
    listIncidents({ severity: "Високий", statusId: 0 }),
  ).rejects.toBeInstanceOf(ValidationError);
  await expect(
    listIncidents({ severity: "Високий", statusId: 1, limit: 0 }),
  ).rejects.toBeInstanceOf(ValidationError);
  await expect(listIncidentComments(0)).rejects.toBeInstanceOf(ValidationError);
  await expect(listIncidentComments(1, { offset: -1 })).rejects.toBeInstanceOf(
    ValidationError,
  );
  await expect(countIncidentsByTypeAndMonth(0)).rejects.toBeInstanceOf(
    ValidationError,
  );
  await expect(rankEmployeesByIncidentType(1.5)).rejects.toBeInstanceOf(
    ValidationError,
  );
});
