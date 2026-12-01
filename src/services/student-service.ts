import { prisma } from "../db";
import { ConflictError, NotFoundError } from "../errors";
import { Prisma } from "../generated/prisma/client";
import {
  assertPositiveInt,
  assertValidDate,
  normalizeFullName,
  normalizeVisitType,
} from "../validators";

export interface RegisterStudentInput {
  fullName: string;
  groupId: number;
  visitType?: string;
  startedAt?: Date;
}

export async function registerStudentWithVisit(input: RegisterStudentInput) {
  const fullName = normalizeFullName(input.fullName);
  const visitType = normalizeVisitType(input.visitType);
  assertPositiveInt(input.groupId, "groupId");
  const startedAt = input.startedAt ?? new Date();
  assertValidDate(startedAt, "startedAt");

  try {
    return await prisma.$transaction(async (tx) => {
      const group = await tx.student_group.findUnique({
        where: { group_id: input.groupId },
      });
      if (!group) {
        throw new NotFoundError(`Групу ${input.groupId} не знайдено`);
      }

      const existing = await tx.student.findFirst({
        where: {
          full_name: fullName,
          group_id: group.group_id,
          deleted_at: null,
        },
        include: { visit: { where: { ended_at: null }, take: 1 } },
      });
      if (existing) {
        throw new ConflictError(
          existing.visit.length > 0
            ? `Студент уже зареєстрований і має відкритий візит (visit_id=${existing.visit[0]!.visit_id})`
            : "Студент з таким ім'ям уже зареєстрований у цій групі",
        );
      }

      const student = await tx.student.create({
        data: { full_name: fullName, group_id: group.group_id },
      });
      await tx.visit.create({
        data: {
          student_id: student.student_id,
          visit_type: visitType,
          started_at: startedAt,
        },
      });

      return tx.student.findUniqueOrThrow({
        where: { student_id: student.student_id },
        include: { student_group: { include: { faculty: true } }, visit: true },
      });
    });
  } catch (e) {
    // група могла зникнути між перевіркою і вставкою
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === "P2003"
    ) {
      throw new NotFoundError(`Групу ${input.groupId} не знайдено`);
    }
    throw e;
  }
}
