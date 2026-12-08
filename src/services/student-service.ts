import { prisma } from "../db";
import { ConflictError, NotFoundError } from "../errors";
import { Prisma } from "../generated/prisma/client";
import {
  assertPositiveInt,
  assertValidDate,
  normalizeFullName,
  normalizePagination,
  normalizeVisitType,
  type PaginationInput,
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
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === "P2003") {
        throw new NotFoundError(`Групу ${input.groupId} не знайдено`);
      }
      if (e.code === "P2002") {
        throw new ConflictError(
          "Студент з таким ім'ям уже зареєстрований у цій групі",
        );
      }
    }
    throw e;
  }
}
export async function softDeleteStudent(
  studentId: number,
  deletedAt: Date = new Date(),
) {
  assertPositiveInt(studentId, "studentId");
  assertValidDate(deletedAt, "deletedAt");

  return prisma.$transaction(async (tx) => {
    const student = await tx.student.findFirst({
      where: { student_id: studentId, deleted_at: null },
      include: { visit: { where: { ended_at: null }, take: 1 } },
    });
    if (!student) {
      throw new NotFoundError(
        `Студента ${studentId} не знайдено або вже видалено`,
      );
    }
    if (student.visit.length > 0) {
      throw new ConflictError(
        `Студент ${studentId} має відкритий візит (visit_id=${student.visit[0]!.visit_id})`,
      );
    }

    const { count } = await tx.student.updateMany({
      where: { student_id: studentId, deleted_at: null },
      data: { deleted_at: deletedAt },
    });
    if (count === 0) {
      throw new ConflictError(
        `Студента ${studentId} уже видалено іншим запитом`,
      );
    }

    return tx.student.findUniqueOrThrow({ where: { student_id: studentId } });
  });
}
export interface GroupStudentRow {
  student_id: number;
  full_name: string;
  group_name: string;
  faculty_name: string;
}

export async function listGroupStudents(
  groupId: number,
  options: PaginationInput = {},
) {
  assertPositiveInt(groupId, "groupId");
  const { limit, offset } = normalizePagination(options);

  const group = await prisma.student_group.findUnique({
    where: { group_id: groupId },
  });
  if (!group) {
    throw new NotFoundError(`Групу ${groupId} не знайдено`);
  }

  const [items, total] = await Promise.all([
    prisma.$queryRaw<GroupStudentRow[]>`
      SELECT s.student_id, s.full_name,
             g.name AS group_name, f.name AS faculty_name
      FROM student s
      JOIN student_group g ON g.group_id = s.group_id
      JOIN faculty f       ON f.faculty_id = g.faculty_id
      WHERE s.group_id = ${groupId}
        AND s.deleted_at IS NULL
      ORDER BY s.full_name, s.student_id
      LIMIT ${limit} OFFSET ${offset}`,
    prisma.student.count({ where: { group_id: groupId, deleted_at: null } }),
  ]);

  return { items, total, limit, offset };
}
