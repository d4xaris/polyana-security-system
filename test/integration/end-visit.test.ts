import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { prisma } from "../../src/db";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "../../src/errors";
import { endVisit } from "../../src/services/visit-service";
import {
  createGroupWithFaculty,
  createStudent,
  createVisit,
} from "../fixtures/students";
import { resetDb } from "../support/db";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const START = new Date("2026-11-01T10:00:00Z");
const END = new Date("2026-11-01T12:00:00Z");

async function openVisit() {
  const group = await createGroupWithFaculty();
  const student = await createStudent(group.group_id);
  return createVisit(student.student_id, START);
}

describe("endVisit", () => {
  test("завершує відкритий візит і повертає його зі студентом", async () => {
    const visit = await openVisit();

    const result = await endVisit(visit.visit_id, END);

    expect(result.ended_at).toEqual(END);
    expect(result.student.full_name).toBe("Тест Тестович");
  });

  test("повертає NotFoundError для неіснуючого візиту", async () => {
    await expect(endVisit(999, END)).rejects.toBeInstanceOf(NotFoundError);
  });

  test("відхиляє повторне завершення і не змінює ended_at", async () => {
    const visit = await openVisit();
    await endVisit(visit.visit_id, END);

    await expect(
      endVisit(visit.visit_id, new Date("2026-11-01T15:00:00Z")),
    ).rejects.toBeInstanceOf(ConflictError);

    const stored = await prisma.visit.findUniqueOrThrow({
      where: { visit_id: visit.visit_id },
    });
    expect(stored.ended_at).toEqual(END);
  });

  test("відхиляє ended_at, не пізніший за started_at", async () => {
    const visit = await openVisit();

    await expect(endVisit(visit.visit_id, START)).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(
      endVisit(visit.visit_id, new Date("2026-11-01T09:00:00Z")),
    ).rejects.toBeInstanceOf(ValidationError);

    const stored = await prisma.visit.findUniqueOrThrow({
      where: { visit_id: visit.visit_id },
    });
    expect(stored.ended_at).toBeNull();
  });

  test("відхиляє некоректний visitId", async () => {
    await expect(endVisit(0, END)).rejects.toBeInstanceOf(ValidationError);
  });

  test("два одночасні виклики, успішний лише один", async () => {
    const visit = await openVisit();
    const endA = new Date("2026-11-01T12:00:00Z");
    const endB = new Date("2026-11-01T13:00:00Z");

    const results = await Promise.allSettled([
      endVisit(visit.visit_id, endA),
      endVisit(visit.visit_id, endB),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(
      ConflictError,
    );

    const stored = await prisma.visit.findUniqueOrThrow({
      where: { visit_id: visit.visit_id },
    });
    expect(stored.ended_at).toEqual(
      (fulfilled[0] as PromiseFulfilledResult<{ ended_at: Date | null }>).value
        .ended_at,
    );
  });
});
