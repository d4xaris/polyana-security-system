import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { prisma } from "#app/db";
import { ConflictError, NotFoundError, ValidationError } from "#app/errors";
import { registerStudentWithVisit } from "#app/services/student-service";
import { createGroupWithFaculty } from "../fixtures/students";
import { resetDb } from "../support/db";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

describe("registerStudentWithVisit", () => {
  test("створює студента і перший візит та повертає повну сутність", async () => {
    const group = await createGroupWithFaculty();

    const result = await registerStudentWithVisit({
      fullName: "Олександр Стеблевець",
      groupId: group.group_id,
      visitType: "Культурний захід",
    });

    expect(result.student_id).toBeGreaterThan(0);
    expect(result.full_name).toBe("Олександр Стеблевець");
    expect(result.student_group.faculty.name).toBe("Тестовий факультет");
    expect(result.visit).toHaveLength(1);
    expect(result.visit[0]!.visit_type).toBe("Культурний захід");
    expect(result.visit[0]!.ended_at).toBeNull();
  });

  test("використовує тип візиту за замовчуванням", async () => {
    const group = await createGroupWithFaculty();
    const result = await registerStudentWithVisit({
      fullName: "Марія Коваль",
      groupId: group.group_id,
    });
    expect(result.visit[0]!.visit_type).toBe("Відпочинок");
  });

  test("відхиляє неіснуючу групу без часткових записів", async () => {
    await expect(
      registerStudentWithVisit({
        fullName: "Олександр Стеблевець",
        groupId: 999,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);

    expect(await prisma.student.count()).toBe(0);
    expect(await prisma.visit.count()).toBe(0);
  });

  test("відхиляє порожнє ім'я", async () => {
    const group = await createGroupWithFaculty();
    await expect(
      registerStudentWithVisit({ fullName: "  ", groupId: group.group_id }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await prisma.student.count()).toBe(0);
  });

  test("відхиляє дублікат із відкритим візитом", async () => {
    const group = await createGroupWithFaculty();
    await registerStudentWithVisit({
      fullName: "Олександр Стеблевець",
      groupId: group.group_id,
    });

    await expect(
      registerStudentWithVisit({
        fullName: "Олександр Стеблевець",
        groupId: group.group_id,
      }),
    ).rejects.toBeInstanceOf(ConflictError);

    expect(await prisma.student.count()).toBe(1);
    expect(await prisma.visit.count()).toBe(1);
  });

  test("паралельна реєстрація того самого студента створює лише один візит", async () => {
    const group = await createGroupWithFaculty();
    const input = { fullName: "Олександр Стеблевець", groupId: group.group_id };
    const results = await Promise.allSettled([
      registerStudentWithVisit(input),
      registerStudentWithVisit(input),
    ]);
    expect(
      results.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(1);
    const failures = results.filter((result) => result.status === "rejected");
    expect(failures).toHaveLength(1);
    expect(failures[0]?.reason).toBeInstanceOf(ConflictError);
    expect(await prisma.student.count()).toBe(1);
    expect(await prisma.visit.count()).toBe(1);
  });

  test("дозволяє однакове ім'я в іншій групі", async () => {
    const g1 = await createGroupWithFaculty("ТЕСТ-01", "Факультет 1");
    const g2 = await prisma.student_group.create({
      data: { name: "ТЕСТ-02", faculty_id: g1.faculty_id },
    });
    await registerStudentWithVisit({
      fullName: "Олександр Стеблевець",
      groupId: g1.group_id,
    });
    await registerStudentWithVisit({
      fullName: "Олександр Стеблевець",
      groupId: g2.group_id,
    });
    expect(await prisma.student.count()).toBe(2);
  });

  test("rollback: збій на вставці візиту скасовує створеного студента", async () => {
    const group = await createGroupWithFaculty();

    // NUL-символ проходить наші валідатори, але Postgres його відхиляє, тому помилка виникає вже після вставки студента всередині транзакції
    await expect(
      registerStudentWithVisit({
        fullName: "Олександр Стеблевець",
        groupId: group.group_id,
        visitType: "bad\u0000type",
      }),
    ).rejects.toThrow();

    expect(await prisma.student.count()).toBe(0);
    expect(await prisma.visit.count()).toBe(0);
  });
});
