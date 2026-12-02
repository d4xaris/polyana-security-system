import { prisma } from "../db";
import { ConflictError, NotFoundError, ValidationError } from "../errors";
import {
  assertEndedAfterStarted,
  assertPositiveInt,
  assertValidDate,
  normalizePagination,
  type PaginationInput,
} from "../validators";

export async function endVisit(visitId: number, endedAt: Date = new Date()) {
  assertPositiveInt(visitId, "visitId");
  assertValidDate(endedAt, "endedAt");

  return prisma.$transaction(async (tx) => {
    const visit = await tx.visit.findUnique({ where: { visit_id: visitId } });
    if (!visit) {
      throw new NotFoundError(`Візит ${visitId} не знайдено`);
    }
    if (visit.ended_at !== null) {
      throw new ConflictError(`Візит ${visitId} уже завершено`);
    }
    assertEndedAfterStarted(visit.started_at, endedAt);

    // оновлюєм тільки якщо візит досі відкритий, якщо інший запит встиг раніше count = 0.
    const { count } = await tx.visit.updateMany({
      where: { visit_id: visitId, ended_at: null },
      data: { ended_at: endedAt },
    });
    if (count === 0) {
      throw new ConflictError(`Візит ${visitId} уже завершено іншим запитом`);
    }

    return tx.visit.findUniqueOrThrow({
      where: { visit_id: visitId },
      include: { student: true },
    });
  });
}
export async function getStudentVisits(
  studentId: number,
  options: PaginationInput & { order?: "asc" | "desc" } = {},
) {
  assertPositiveInt(studentId, "studentId");
  const { limit, offset } = normalizePagination(options);
  const order = options.order ?? "desc";
  if (order !== "asc" && order !== "desc") {
    throw new ValidationError("order має бути asc або desc");
  }

  const student = await prisma.student.findFirst({
    where: { student_id: studentId, deleted_at: null },
    select: { student_id: true },
  });
  if (!student) {
    throw new NotFoundError(`Студента ${studentId} не знайдено`);
  }

  const [items, total] = await prisma.$transaction([
    prisma.visit.findMany({
      where: { student_id: studentId },
      orderBy: [{ started_at: order }, { visit_id: order }],
      skip: offset,
      take: limit,
    }),
    prisma.visit.count({ where: { student_id: studentId } }),
  ]);

  return { items, total, limit, offset };
}
