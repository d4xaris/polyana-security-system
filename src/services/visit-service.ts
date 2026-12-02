import { prisma } from "../db";
import { ConflictError, NotFoundError } from "../errors";
import {
  assertEndedAfterStarted,
  assertPositiveInt,
  assertValidDate,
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
