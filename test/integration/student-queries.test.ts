import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { prisma } from "../../src/db";
import { NotFoundError, ValidationError } from "../../src/errors";
import { listGroupStudents } from "../../src/services/student-service";
import { getStudentVisits } from "../../src/services/visit-service";
import {
  createGroupWithFaculty,
  createStudent,
  createVisit,
} from "../fixtures/students";
import { resetDb } from "../support/db";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const T1 = new Date("2026-11-01T10:00:00Z");
const T2 = new Date("2026-11-02T10:00:00Z");
const T3 = new Date("2026-11-03T10:00:00Z");

async function studentWithThreeVisits() {
  const group = await createGroupWithFaculty();
  const student = await createStudent(group.group_id);
  await createVisit(student.student_id, T2, new Date("2026-11-02T11:00:00Z"));
  await createVisit(student.student_id, T1, new Date("2026-11-01T11:00:00Z"));
  await createVisit(student.student_id, T3, null);
  return student;
}

describe("getStudentVisits", () => {
  test("за замовчуванням сортує від новіших до старіших", async () => {
    const student = await studentWithThreeVisits();

    const result = await getStudentVisits(student.student_id);

    expect(result.total).toBe(3);
    expect(result.items.map((v) => v.started_at)).toEqual([T3, T2, T1]);
  });

  test("підтримує порядок asc", async () => {
    const student = await studentWithThreeVisits();

    const result = await getStudentVisits(student.student_id, { order: "asc" });

    expect(result.items.map((v) => v.started_at)).toEqual([T1, T2, T3]);
  });

  test("пагінація: limit і offset, total лишається повним", async () => {
    const student = await studentWithThreeVisits();

    const page = await getStudentVisits(student.student_id, {
      limit: 1,
      offset: 1,
      order: "asc",
    });

    expect(page.items).toHaveLength(1);
    expect(page.items[0]!.started_at).toEqual(T2);
    expect(page.total).toBe(3);
  });

  test("повертає лише візити цього студента", async () => {
    const student = await studentWithThreeVisits();
    const other = await createStudent(
      (await prisma.student_group.findFirstOrThrow()).group_id,
      "Інший Студент",
    );
    await createVisit(other.student_id, T1, null);

    const result = await getStudentVisits(student.student_id);

    expect(result.total).toBe(3);
    expect(result.items.every((v) => v.student_id === student.student_id)).toBe(
      true,
    );
  });

  test("студент без візитів: порожній список", async () => {
    const group = await createGroupWithFaculty();
    const student = await createStudent(group.group_id);

    const result = await getStudentVisits(student.student_id);

    expect(result.items).toEqual([]);
    expect(result.total).toBe(0);
  });

  test("NotFoundError для неіснуючого студента", async () => {
    await expect(getStudentVisits(999)).rejects.toBeInstanceOf(NotFoundError);
  });

  test("відхиляє некоректні limit, offset і order", async () => {
    const student = await studentWithThreeVisits();

    await expect(
      getStudentVisits(student.student_id, { limit: 0 }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      getStudentVisits(student.student_id, { offset: -1 }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      getStudentVisits(student.student_id, { order: "up" as "asc" }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("listGroupStudents", () => {
  async function groupWithStudents() {
    const group = await createGroupWithFaculty("ТЕСТ-01", "Тестовий факультет");
    await createStudent(group.group_id, "Яхновська Катерина");
    await createStudent(group.group_id, "Руднікова Вероніка");
    await createStudent(group.group_id, "Патронович Пес");
    return group;
  }

  test("повертає студентів за алфавітом разом з групою та факультетом", async () => {
    const group = await groupWithStudents();

    const result = await listGroupStudents(group.group_id);

    expect(result.total).toBe(3);
    expect(result.items.map((s) => s.full_name)).toEqual([
      "Патронович Пес",
      "Руднікова Вероніка",
      "Яхновська Катерина",
    ]);
    expect(result.items[0]!.group_name).toBe("ТЕСТ-01");
    expect(result.items[0]!.faculty_name).toBe("Тестовий факультет");
  });

  test("пагінація: limit і offset, total лишається повним", async () => {
    const group = await groupWithStudents();

    const page = await listGroupStudents(group.group_id, {
      limit: 2,
      offset: 2,
    });

    expect(page.items.map((s) => s.full_name)).toEqual(["Яхновська Катерина"]);
    expect(page.total).toBe(3);
  });

  test("не показує студентів інших груп", async () => {
    const group = await groupWithStudents();
    const other = await prisma.student_group.create({
      data: { name: "ТЕСТ-02", faculty_id: group.faculty_id },
    });
    await createStudent(other.group_id, "Дарниця Оксана");

    const result = await listGroupStudents(group.group_id);

    expect(result.total).toBe(3);
    expect(result.items.some((s) => s.full_name === "Дарниця Оксана")).toBe(
      false,
    );
  });

  test("порожня група: порожній список", async () => {
    const group = await createGroupWithFaculty();

    const result = await listGroupStudents(group.group_id);

    expect(result.items).toEqual([]);
    expect(result.total).toBe(0);
  });

  test("NotFoundError для неіснуючої групи", async () => {
    await expect(listGroupStudents(999)).rejects.toBeInstanceOf(NotFoundError);
  });

  test("відхиляє некоректний limit", async () => {
    const group = await groupWithStudents();
    await expect(
      listGroupStudents(group.group_id, { limit: 1000 }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
