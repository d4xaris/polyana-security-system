import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { prisma } from "../../src/db";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "../../src/errors";
import {
  listGroupStudents,
  registerStudentWithVisit,
  softDeleteStudent,
} from "../../src/services/student-service";
import { getStudentVisits } from "../../src/services/visit-service";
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

describe("softDeleteStudent", () => {
  test("ставить deleted_at, але лишає рядок і візити в БД", async () => {
    const group = await createGroupWithFaculty();
    const student = await createStudent(group.group_id);
    await createVisit(student.student_id, START, END);
    const when = new Date("2026-11-20T09:00:00Z");

    const result = await softDeleteStudent(student.student_id, when);

    expect(result.deleted_at).toEqual(when);
    expect(await prisma.student.count()).toBe(1);
    expect(await prisma.visit.count()).toBe(1);
  });

  test("повертає NotFoundError для неіснуючого студента", async () => {
    await expect(softDeleteStudent(999)).rejects.toBeInstanceOf(NotFoundError);
  });

  test("повторне видалення дає NotFoundError і не змінює deleted_at", async () => {
    const group = await createGroupWithFaculty();
    const student = await createStudent(group.group_id);
    const first = new Date("2026-11-20T09:00:00Z");
    await softDeleteStudent(student.student_id, first);

    await expect(
      softDeleteStudent(student.student_id, new Date("2026-11-21T09:00:00Z")),
    ).rejects.toBeInstanceOf(NotFoundError);

    const stored = await prisma.student.findUniqueOrThrow({
      where: { student_id: student.student_id },
    });
    expect(stored.deleted_at).toEqual(first);
  });

  test("відхиляє видалення студента з відкритим візитом", async () => {
    const group = await createGroupWithFaculty();
    const student = await createStudent(group.group_id);
    await createVisit(student.student_id, START, null);

    await expect(softDeleteStudent(student.student_id)).rejects.toBeInstanceOf(
      ConflictError,
    );

    const stored = await prisma.student.findUniqueOrThrow({
      where: { student_id: student.student_id },
    });
    expect(stored.deleted_at).toBeNull();
  });

  test("відхиляє некоректний studentId", async () => {
    await expect(softDeleteStudent(0)).rejects.toBeInstanceOf(ValidationError);
  });

  test("видалений студент зникає зі звичайних запитів", async () => {
    const group = await createGroupWithFaculty();
    const keep = await createStudent(group.group_id, "Андрійчук Іван");
    const gone = await createStudent(group.group_id, "Борисенко Марія");
    await createVisit(gone.student_id, START, END);
    await softDeleteStudent(gone.student_id);

    const list = await listGroupStudents(group.group_id);
    expect(list.total).toBe(1);
    expect(list.items.map((s) => s.student_id)).toEqual([keep.student_id]);

    await expect(getStudentVisits(gone.student_id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  test("після видалення можна зареєструвати студента з таким самим ім'ям", async () => {
    const group = await createGroupWithFaculty();
    const registered = await registerStudentWithVisit({
      fullName: "Олександр Стеблевець",
      groupId: group.group_id,
    });
    await prisma.visit.updateMany({
      where: { student_id: registered.student_id },
      data: { ended_at: new Date(Date.now() + 60_000) },
    });
    await softDeleteStudent(registered.student_id);

    const again = await registerStudentWithVisit({
      fullName: "Олександр Стеблевець",
      groupId: group.group_id,
    });

    expect(again.student_id).not.toBe(registered.student_id);
    expect(await prisma.student.count()).toBe(2);
  });

  test("два одночасні видалення, успішне лише одне", async () => {
    const group = await createGroupWithFaculty();
    const student = await createStudent(group.group_id);

    const results = await Promise.allSettled([
      softDeleteStudent(student.student_id),
      softDeleteStudent(student.student_id),
    ]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter(
      (r) => r.status === "rejected",
    ) as PromiseRejectedResult[];
    expect(rejected).toHaveLength(1);
    expect(
      rejected[0]!.reason instanceof NotFoundError ||
        rejected[0]!.reason instanceof ConflictError,
    ).toBe(true);

    const stored = await prisma.student.findUniqueOrThrow({
      where: { student_id: student.student_id },
    });
    expect(stored.deleted_at).not.toBeNull();
  });
});
