import { prisma } from "#app/db";
import { ConflictError, NotFoundError, ValidationError } from "#app/errors";
import { Prisma } from "#app/generated/prisma/client";
import { assertIncidentSeverity } from "#app/incident-severity";
import { assertPositiveInt, assertValidDate } from "#app/validators";
import {
  IncidentAlreadyResolvedError,
  IncidentNotFoundError,
  ReassignmentEmployeeNotFoundError,
} from "./errors";

const NEW_STATUS = "Новий";
const RESOLVED_STATUS = "Опрацьовано";

const employeeSummary = { employee_id: true, full_name: true, position: true };
const incidentDetails = {
  visit: true,
  incident_type: true,
  incident_status: true,
  security_employee: { select: employeeSummary },
  incident_participant: {
    include: { participant_role: true, visit: true },
    orderBy: { visit_id: "asc" },
  },
  incident_comment: {
    include: { security_employee: { select: employeeSummary } },
    orderBy: [{ created_at: "asc" }, { comment_id: "asc" }],
  },
} satisfies Prisma.incidentInclude;

interface CommentInput {
  employeeId: number;
  text: string;
}

export interface CreateIncidentInput {
  visitId: number;
  typeId: number;
  employeeId: number;
  severity: string;
  occurredAt: Date;
  participants: readonly { visitId: number; roleId: number }[];
  firstComment?: CommentInput;
}

export interface ResolveIncidentInput {
  incidentId: number;
  comment: CommentInput;
  resolvedAt?: Date;
}

export interface ReassignIncidentInput {
  incidentId: number;
  employeeId: number;
  comment: CommentInput;
}

function commentData(comment: CommentInput) {
  assertPositiveInt(comment.employeeId, "comment.employeeId");
  const text = comment.text.trim();
  if (!text) {
    throw new ValidationError("Коментар не може бути порожнім");
  }
  return { employee_id: comment.employeeId, text };
}

async function statusId(tx: Prisma.TransactionClient, name: string) {
  const status = await tx.incident_status.findUnique({
    where: { name },
    select: { status_id: true },
  });
  if (!status) {
    throw new NotFoundError(`У довіднику відсутній статус «${name}»`);
  }
  return status.status_id;
}

export async function createIncidentWithParticipants(
  input: CreateIncidentInput,
) {
  assertPositiveInt(input.visitId, "visitId");
  assertPositiveInt(input.typeId, "typeId");
  assertPositiveInt(input.employeeId, "employeeId");
  assertIncidentSeverity(input.severity);
  assertValidDate(input.occurredAt, "occurredAt");

  if (input.participants.length === 0) {
    throw new ValidationError("Потрібен хоча б один учасник інциденту");
  }
  const participantVisits = new Set<number>();
  for (const { visitId, roleId } of input.participants) {
    assertPositiveInt(visitId, "participants.visitId");
    assertPositiveInt(roleId, "participants.roleId");
    if (participantVisits.has(visitId)) {
      throw new ValidationError(
        `Візит ${visitId} повторюється у списку учасників`,
      );
    }
    participantVisits.add(visitId);
  }
  const firstComment = input.firstComment && commentData(input.firstComment);

  try {
    return await prisma.$transaction(async (tx) => {
      const visit = await tx.visit.findUnique({
        where: { visit_id: input.visitId },
        select: { visit_id: true },
      });
      if (!visit) {
        throw new NotFoundError(`Візит ${input.visitId} не знайдено`);
      }

      const incident = await tx.incident.create({
        data: {
          visit_id: input.visitId,
          type_id: input.typeId,
          employee_id: input.employeeId,
          status_id: await statusId(tx, NEW_STATUS),
          severity: input.severity,
          occurred_at: input.occurredAt,
        },
      });
      await tx.incident_participant.createMany({
        data: input.participants.map(({ visitId, roleId }) => ({
          incident_id: incident.incident_id,
          visit_id: visitId,
          role_id: roleId,
        })),
      });
      if (firstComment) {
        await tx.incident_comment.create({
          data: { incident_id: incident.incident_id, ...firstComment },
        });
      }

      return tx.incident.findUniqueOrThrow({
        where: { incident_id: incident.incident_id },
        include: incidentDetails,
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2003") {
        throw new NotFoundError(
          "Не знайдено пов'язаний візит, тип інциденту, працівника, статус або роль",
        );
      }
      if (error.code === "P2002") {
        throw new ConflictError("Учасник уже доданий до інциденту");
      }
    }
    throw error;
  }
}

export async function resolveIncident(input: ResolveIncidentInput) {
  assertPositiveInt(input.incidentId, "incidentId");
  const resolvedAt = input.resolvedAt ?? new Date();
  assertValidDate(resolvedAt, "resolvedAt");
  const comment = commentData(input.comment);

  try {
    return await prisma.$transaction(async (tx) => {
      const resolvedStatusId = await statusId(tx, RESOLVED_STATUS);
      const { count } = await tx.incident.updateMany({
        where: {
          incident_id: input.incidentId,
          resolved_at: null,
          status_id: { not: resolvedStatusId },
          occurred_at: { lte: resolvedAt },
        },
        data: { status_id: resolvedStatusId, resolved_at: resolvedAt },
      });
      const where = { incident_id: input.incidentId };
      if (count === 0) {
        const current = await tx.incident.findUnique({ where });
        if (!current) {
          throw new IncidentNotFoundError(input.incidentId);
        }
        if (
          current.resolved_at !== null ||
          current.status_id === resolvedStatusId
        ) {
          throw new IncidentAlreadyResolvedError(input.incidentId);
        }
        throw new ValidationError(
          "resolvedAt не може бути раніше за occurred_at",
        );
      }

      await tx.incident_comment.create({
        data: { incident_id: input.incidentId, ...comment },
      });
      return tx.incident.findUniqueOrThrow({ where, include: incidentDetails });
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2003"
    ) {
      throw new NotFoundError(
        "Не знайдено автора коментаря або статус інциденту",
      );
    }
    throw error;
  }
}

export async function reassignIncident(input: ReassignIncidentInput) {
  assertPositiveInt(input.incidentId, "incidentId");
  assertPositiveInt(input.employeeId, "employeeId");
  const comment = commentData(input.comment);
  const where = { incident_id: input.incidentId };

  try {
    return await prisma.$transaction(async (tx) => {
      const resolvedStatusId = await statusId(tx, RESOLVED_STATUS);
      const { count } = await tx.incident.updateMany({
        where: {
          ...where,
          resolved_at: null,
          status_id: { not: resolvedStatusId },
        },
        data: { employee_id: input.employeeId },
      });
      if (count === 0) {
        const incident = await tx.incident.findUnique({
          where,
          select: { incident_id: true },
        });
        if (!incident) {
          throw new IncidentNotFoundError(input.incidentId);
        }
        throw new IncidentAlreadyResolvedError(input.incidentId);
      }

      await tx.incident_comment.create({ data: { ...where, ...comment } });
      return tx.incident.findUniqueOrThrow({ where, include: incidentDetails });
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2003"
    ) {
      throw new ReassignmentEmployeeNotFoundError();
    }
    throw error;
  }
}

export async function deleteIncident(incidentId: number) {
  assertPositiveInt(incidentId, "incidentId");
  return prisma.$transaction(async (tx) => {
    // Блокуємо батьківський рядок: вставки з FK не обійдуть ручний каскад.
    const rows = await tx.$queryRaw<{ incident_id: number }[]>`
      SELECT incident_id
      FROM incident
      WHERE incident_id = ${incidentId}
      FOR UPDATE`;
    if (rows.length === 0) {
      throw new IncidentNotFoundError(incidentId);
    }

    const where = { incident_id: incidentId };
    await tx.incident_participant.deleteMany({ where });
    await tx.incident_comment.deleteMany({ where });
    return tx.incident.delete({ where });
  });
}
