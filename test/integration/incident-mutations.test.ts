import { afterAll, beforeEach, expect, test } from "bun:test";
import { prisma } from "#app/db";
import { ConflictError, NotFoundError, ValidationError } from "#app/errors";
import {
  IncidentAlreadyResolvedError,
  ReassignmentEmployeeNotFoundError,
} from "#app/services/incident/errors";
import {
  createIncidentWithParticipants,
  deleteIncident,
  reassignIncident,
  resolveIncident,
  type CreateIncidentInput,
} from "#app/services/incident/service";
import { createIncidentFixtures, INCIDENT_DATE } from "../fixtures/incidents";
import { resetDb } from "../support/db";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const RESOLVED_AT = new Date("2026-11-01T12:00:00Z");

async function incidentInput(): Promise<CreateIncidentInput> {
  const { visit, witnessVisit, employee, type, role } =
    await createIncidentFixtures();
  return {
    visitId: visit.visit_id,
    employeeId: employee.employee_id,
    typeId: type.type_id,
    severity: "Високий",
    occurredAt: INCIDENT_DATE,
    participants: [
      { visitId: visit.visit_id, roleId: role.role_id },
      { visitId: witnessVisit.visit_id, roleId: role.role_id },
    ],
  };
}

test("створює інцидент, учасників та перший коментар", async () => {
  const input = await incidentInput();
  const incident = await createIncidentWithParticipants({
    ...input,
    firstComment: { employeeId: input.employeeId, text: "  Зафіксовано  " },
  });

  expect(incident.incident_status.name).toBe("Новий");
  expect(incident.incident_type.name).toBe("Конфлікт");
  expect(incident.visit.visit_id).toBe(input.visitId);
  expect(incident.incident_participant.map((row) => row.visit_id)).toEqual(
    input.participants.map((row) => row.visitId),
  );
  expect(incident.incident_participant[0]?.participant_role.name).toBe(
    "Свідок",
  );
  expect(incident.incident_comment).toHaveLength(1);
  expect(incident.incident_comment[0]).toMatchObject({
    text: "Зафіксовано",
    security_employee: { employee_id: input.employeeId },
  });
});

test("відхиляє некоректні severity, візит та список учасників без запису", async () => {
  const input = await incidentInput();

  await expect(
    createIncidentWithParticipants({ ...input, severity: "невідомий" }),
  ).rejects.toBeInstanceOf(ValidationError);
  await expect(
    createIncidentWithParticipants({ ...input, visitId: 999 }),
  ).rejects.toBeInstanceOf(NotFoundError);
  await expect(
    createIncidentWithParticipants({ ...input, participants: [] }),
  ).rejects.toBeInstanceOf(ValidationError);
  await expect(
    createIncidentWithParticipants({
      ...input,
      participants: [
        input.participants[0]!,
        { visitId: input.visitId, roleId: 2 },
      ],
    }),
  ).rejects.toBeInstanceOf(ValidationError);
  expect(await prisma.incident.count()).toBe(0);
});

test("відкочує створення, якщо роль учасника не існує", async () => {
  const input = await incidentInput();
  await expect(
    createIncidentWithParticipants({
      ...input,
      participants: [{ visitId: input.visitId, roleId: 999 }],
    }),
  ).rejects.toBeInstanceOf(NotFoundError);

  expect(await prisma.incident.count()).toBe(0);
  expect(await prisma.incident_participant.count()).toBe(0);
});

test("відкочує інцидент та обох учасників, якщо не вдається створити коментар", async () => {
  const input = await incidentInput();
  await expect(
    createIncidentWithParticipants({
      ...input,
      firstComment: { employeeId: 999, text: "Коментар" },
    }),
  ).rejects.toBeInstanceOf(NotFoundError);

  expect(await prisma.incident.count()).toBe(0);
  expect(await prisma.incident_participant.count()).toBe(0);
  expect(await prisma.incident_comment.count()).toBe(0);
});

test("закриває інцидент і записує один коментар навіть за двох одночасних викликів", async () => {
  const input = await incidentInput();
  const incident = await createIncidentWithParticipants(input);
  expect(incident.incident_comment).toEqual([]);
  const request = { incidentId: incident.incident_id, resolvedAt: RESOLVED_AT };
  const attempts = await Promise.allSettled([
    resolveIncident({
      ...request,
      comment: { employeeId: input.employeeId, text: "Перший" },
    }),
    resolveIncident({
      ...request,
      comment: { employeeId: input.employeeId, text: "Другий" },
    }),
  ]);

  const success = attempts.filter((result) => result.status === "fulfilled");
  const failed = attempts.filter((result) => result.status === "rejected");
  expect(success).toHaveLength(1);
  expect(failed).toHaveLength(1);
  expect(failed[0]?.reason).toBeInstanceOf(ConflictError);
  expect(success[0]?.value.incident_status.name).toBe("Опрацьовано");
  expect(success[0]?.value.resolved_at).toEqual(RESOLVED_AT);
  const comments = await prisma.incident_comment.findMany();
  expect(comments).toHaveLength(1);
  expect(comments[0]?.comment_id).toBe(
    success[0]?.value.incident_comment[0]?.comment_id,
  );
});

test("перевіряє час, текст коментаря та існування інциденту", async () => {
  const input = await incidentInput();
  const incident = await createIncidentWithParticipants(input);
  const request = {
    incidentId: incident.incident_id,
    resolvedAt: RESOLVED_AT,
    comment: { employeeId: input.employeeId, text: "Закрито" },
  };
  await expect(
    resolveIncident({ ...request, resolvedAt: new Date(0) }),
  ).rejects.toBeInstanceOf(ValidationError);
  await expect(
    resolveIncident({ ...request, comment: { ...request.comment, text: " " } }),
  ).rejects.toBeInstanceOf(ValidationError);
  await expect(
    resolveIncident({ ...request, incidentId: 999 }),
  ).rejects.toBeInstanceOf(NotFoundError);
  expect(await prisma.incident_comment.count()).toBe(0);
});

test("відкочує зміну статусу й часу, якщо автор коментаря не існує", async () => {
  const incident = await createIncidentWithParticipants(await incidentInput());
  await expect(
    resolveIncident({
      incidentId: incident.incident_id,
      resolvedAt: RESOLVED_AT,
      comment: { employeeId: 999, text: "Закрито" },
    }),
  ).rejects.toBeInstanceOf(NotFoundError);

  expect(
    await prisma.incident.findUniqueOrThrow({
      where: { incident_id: incident.incident_id },
    }),
  ).toMatchObject({ status_id: incident.status_id, resolved_at: null });
  expect(await prisma.incident_comment.count()).toBe(0);
});

async function reassignmentInput() {
  const incident = await createIncidentWithParticipants(await incidentInput());
  const replacement = await prisma.security_employee.create({
    data: {
      full_name: "Інший тестовий працівник",
      position: "Тестова посада",
      phone: "001",
    },
  });
  const request = {
    incidentId: incident.incident_id,
    employeeId: replacement.employee_id,
    comment: { employeeId: incident.employee_id, text: "Тестовий коментар" },
  };
  return { incident, request };
}

test("перепризначає відкритий інцидент і зберігає коментар від його автора", async () => {
  const { incident, request } = await reassignmentInput();

  const updated = await reassignIncident(request);

  expect(updated).toMatchObject({
    employee_id: request.employeeId,
    status_id: incident.status_id,
    resolved_at: null,
    incident_comment: [
      { employee_id: request.comment.employeeId, text: request.comment.text },
    ],
  });
});

test("не перепризначає закритий інцидент і не додає коментар", async () => {
  const { incident, request } = await reassignmentInput();
  const closed = await resolveIncident({
    incidentId: request.incidentId,
    comment: request.comment,
    resolvedAt: RESOLVED_AT,
  });

  await expect(reassignIncident(request)).rejects.toBeInstanceOf(
    IncidentAlreadyResolvedError,
  );

  const where = { incident_id: request.incidentId };
  expect((await prisma.incident.findUniqueOrThrow({ where })).employee_id).toBe(
    incident.employee_id,
  );
  expect(await prisma.incident_comment.count({ where })).toBe(
    closed.incident_comment.length,
  );
});

test("відкочує перепризначення, якщо автор коментаря не існує", async () => {
  const { incident, request } = await reassignmentInput();

  await expect(
    reassignIncident({
      ...request,
      comment: { ...request.comment, employeeId: 999 },
    }),
  ).rejects.toBeInstanceOf(ReassignmentEmployeeNotFoundError);

  const where = { incident_id: request.incidentId };
  expect((await prisma.incident.findUniqueOrThrow({ where })).employee_id).toBe(
    incident.employee_id,
  );
  expect(await prisma.incident_comment.count({ where })).toBe(0);
});

test("видаляє інцидент та залежні рядки, зберігаючи інші інциденти і довідники", async () => {
  const input = await incidentInput();
  const withComment = {
    ...input,
    firstComment: { employeeId: input.employeeId, text: "Коментар" },
  };
  const target = await createIncidentWithParticipants(withComment);
  const other = await createIncidentWithParticipants(withComment);

  expect((await deleteIncident(target.incident_id)).incident_id).toBe(
    target.incident_id,
  );
  expect(
    await prisma.incident.findMany({ select: { incident_id: true } }),
  ).toEqual([{ incident_id: other.incident_id }]);
  expect(
    (await prisma.incident_participant.findMany()).map(
      (row) => row.incident_id,
    ),
  ).toEqual([other.incident_id, other.incident_id]);
  expect(
    (await prisma.incident_comment.findMany()).map((row) => row.incident_id),
  ).toEqual([other.incident_id]);
  expect(await prisma.visit.count()).toBe(2);
  expect(await prisma.security_employee.count()).toBe(1);
  await expect(deleteIncident(target.incident_id)).rejects.toBeInstanceOf(
    NotFoundError,
  );
});
