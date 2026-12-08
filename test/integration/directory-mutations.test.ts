import { afterAll, beforeEach, expect, test } from "bun:test";
import { prisma } from "#app/db";
import { ValidationError } from "#app/errors";
import { FacultyCreationConflictError } from "#app/services/faculty/errors";
import { createFacultyWithGroups } from "#app/services/faculty/service";
import {
  GroupHasStudentsError,
  GroupNotFoundError,
} from "#app/services/group/errors";
import { deleteGroup } from "#app/services/group/service";
import { createGroupWithFaculty, createStudent } from "../fixtures/students";
import { resetDb } from "../support/db";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

test("створює факультет разом із двома групами", async () => {
  const faculty = await createFacultyWithGroups({
    name: " Тестовий факультет ",
    groupNames: [" ТЕСТ-01 ", "ТЕСТ-02"],
  });

  expect(faculty.name).toBe("Тестовий факультет");
  expect(faculty.student_group).toHaveLength(2);
  expect(
    await prisma.student_group.findMany({
      where: { faculty_id: faculty.faculty_id },
      orderBy: { name: "asc" },
      select: { name: true },
    }),
  ).toEqual([{ name: "ТЕСТ-01" }, { name: "ТЕСТ-02" }]);
});

test("не створює факультет без груп", async () => {
  await expect(
    createFacultyWithGroups({ name: "Порожній", groupNames: [] }),
  ).rejects.toBeInstanceOf(ValidationError);
  expect(await prisma.faculty.count()).toBe(0);
});

test("відкочує створення факультету та груп, якщо одна назва зайнята", async () => {
  const existing = await createGroupWithFaculty();
  const name = "Інший тестовий факультет";

  await expect(
    createFacultyWithGroups({ name, groupNames: ["ТЕСТ-02", existing.name] }),
  ).rejects.toBeInstanceOf(FacultyCreationConflictError);

  expect(await prisma.faculty.findUnique({ where: { name } })).toBeNull();
  expect(await prisma.student_group.findMany()).toEqual([existing]);
});

test("фізично видаляє порожню групу та відхиляє повторне видалення", async () => {
  const group = await createGroupWithFaculty();

  expect(await deleteGroup(group.group_id)).toEqual(group);
  expect(
    await prisma.student_group.findUnique({
      where: { group_id: group.group_id },
    }),
  ).toBeNull();
  await expect(deleteGroup(group.group_id)).rejects.toBeInstanceOf(
    GroupNotFoundError,
  );
});

test("не видаляє групу, на яку посилається активний або м’яко видалений студент", async () => {
  const group = await createGroupWithFaculty();
  const student = await createStudent(group.group_id, "Тестовий студент");

  await expect(deleteGroup(group.group_id)).rejects.toBeInstanceOf(
    GroupHasStudentsError,
  );

  const where = { student_id: student.student_id };
  await prisma.student.update({
    where,
    data: { deleted_at: new Date("2026-11-01T12:00:00Z") },
  });
  await expect(deleteGroup(group.group_id)).rejects.toBeInstanceOf(
    GroupHasStudentsError,
  );

  expect(
    await prisma.student_group.findUnique({
      where: { group_id: group.group_id },
    }),
  ).toEqual(group);
  expect((await prisma.student.findUniqueOrThrow({ where })).group_id).toBe(
    group.group_id,
  );
});
