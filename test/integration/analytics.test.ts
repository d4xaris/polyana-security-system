import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { prisma } from "../../src/db";
import { ValidationError } from "../../src/errors";
import {
  getTopStudentsByVisits,
  getVisitDurationStats,
  getVisitsByFacultyAndMonth,
} from "../../src/services/analytics-service";
import { createStudent } from "../fixtures/students";
import { resetDb } from "../support/db";

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

function addVisit(
  studentId: number,
  type: string,
  start: string,
  end: string | null,
) {
  return prisma.visit.create({
    data: {
      student_id: studentId,
      visit_type: type,
      started_at: new Date(start),
      ended_at: end ? new Date(end) : null,
    },
  });
}

async function seedAnalytics() {
  const fice = await prisma.faculty.create({ data: { name: "ФІОТ" } });
  const iasa = await prisma.faculty.create({ data: { name: "ІПСА" } });
  const groupFice = await prisma.student_group.create({
    data: { name: "ІМ-67", faculty_id: fice.faculty_id },
  });
  const groupIasa = await prisma.student_group.create({
    data: { name: "КА-67", faculty_id: iasa.faculty_id },
  });
  const a1 = await createStudent(groupFice.group_id, "Руднікова Вероніка");
  const a2 = await createStudent(groupFice.group_id, "Стеблевець Олександр");
  const b1 = await createStudent(groupIasa.group_id, "Яхновська Катерина");

  await addVisit(
    a1.student_id,
    "Відпочинок",
    "2026-10-05T10:00:00Z",
    "2026-10-05T12:00:00Z",
  );
  await addVisit(
    a1.student_id,
    "Відпочинок",
    "2026-10-06T10:00:00Z",
    "2026-10-06T11:00:00Z",
  );
  await addVisit(
    a1.student_id,
    "Культурний захід",
    "2026-11-02T10:00:00Z",
    "2026-11-02T10:30:00Z",
  );
  await addVisit(
    a2.student_id,
    "Відпочинок",
    "2026-10-07T09:00:00Z",
    "2026-10-07T10:00:00Z",
  );
  await addVisit(a2.student_id, "Відпочинок", "2026-11-03T09:00:00Z", null);
  await addVisit(
    b1.student_id,
    "Культурний захід",
    "2026-11-04T12:00:00Z",
    "2026-11-04T14:00:00Z",
  );

  return { a1, a2, b1 };
}

describe("getVisitsByFacultyAndMonth", () => {
  test("рахує візити та унікальних студентів по факультетах і місяцях", async () => {
    await seedAnalytics();

    const rows = await getVisitsByFacultyAndMonth();

    expect(rows).toEqual([
      {
        faculty_name: "ФІОТ",
        month: "2026-10",
        visits_count: 3,
        unique_students: 2,
      },
      {
        faculty_name: "ІПСА",
        month: "2026-11",
        visits_count: 1,
        unique_students: 1,
      },
      {
        faculty_name: "ФІОТ",
        month: "2026-11",
        visits_count: 2,
        unique_students: 2,
      },
    ]);
  });

  test("HAVING: minVisits відсікає малі групи", async () => {
    await seedAnalytics();

    const rows = await getVisitsByFacultyAndMonth({ minVisits: 3 });

    expect(rows).toEqual([
      {
        faculty_name: "ФІОТ",
        month: "2026-10",
        visits_count: 3,
        unique_students: 2,
      },
    ]);
  });

  test("фільтр from (включно) лишає лише листопад", async () => {
    await seedAnalytics();

    const rows = await getVisitsByFacultyAndMonth({
      from: new Date("2026-11-01T00:00:00Z"),
    });

    expect(rows.map((r) => r.month)).toEqual(["2026-11", "2026-11"]);
  });

  test("фільтр to (не включно) лишає лише жовтень", async () => {
    await seedAnalytics();

    const rows = await getVisitsByFacultyAndMonth({
      to: new Date("2026-11-01T00:00:00Z"),
    });

    expect(rows).toHaveLength(1);
    expect(rows[0]!.month).toBe("2026-10");
  });

  test("візити видаленого студента лишаються в аналітиці", async () => {
    const { a1 } = await seedAnalytics();
    await prisma.student.update({
      where: { student_id: a1.student_id },
      data: { deleted_at: new Date() },
    });

    const rows = await getVisitsByFacultyAndMonth();

    expect(rows[0]).toEqual({
      faculty_name: "ФІОТ",
      month: "2026-10",
      visits_count: 3,
      unique_students: 2,
    });
  });

  test("порожня БД: порожній результат", async () => {
    expect(await getVisitsByFacultyAndMonth()).toEqual([]);
  });

  test("відхиляє некоректні параметри", async () => {
    await expect(
      getVisitsByFacultyAndMonth({
        from: new Date("2026-12-01T00:00:00Z"),
        to: new Date("2026-11-01T00:00:00Z"),
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      getVisitsByFacultyAndMonth({ minVisits: 0 }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      getVisitsByFacultyAndMonth({ from: new Date("abc") }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("getVisitDurationStats", () => {
  test("середня, мін, макс тривалість і відхилення від загальної середньої", async () => {
    await seedAnalytics();

    const rows = await getVisitDurationStats();

    // завершені візити: 120, 60, 60 (Відпочинок) та 30, 120 (Культурний захід); загальна середня 78 хв
    expect(rows).toEqual([
      {
        visit_type: "Відпочинок",
        visits_count: 3,
        avg_minutes: 80,
        min_minutes: 60,
        max_minutes: 120,
        diff_from_overall: 2,
      },
      {
        visit_type: "Культурний захід",
        visits_count: 2,
        avg_minutes: 75,
        min_minutes: 30,
        max_minutes: 120,
        diff_from_overall: -3,
      },
    ]);
  });

  test("відкриті візити не враховуються", async () => {
    await seedAnalytics();

    const rows = await getVisitDurationStats();
    const total = rows.reduce((sum, r) => sum + r.visits_count, 0);

    expect(total).toBe(5); // 6 візитів, один відкритий
  });

  test("порожня БД: порожній результат", async () => {
    expect(await getVisitDurationStats()).toEqual([]);
  });
});

describe("getTopStudentsByVisits", () => {
  test("рейтинг за кількістю візитів з рангом у межах факультету", async () => {
    const { a1, a2, b1 } = await seedAnalytics();

    const rows = await getTopStudentsByVisits();

    expect(rows).toEqual([
      {
        student_id: a1.student_id,
        full_name: "Руднікова Вероніка",
        faculty_name: "ФІОТ",
        visits_count: 3,
        total_minutes: 210,
        place: 1,
        rank_in_faculty: 1,
      },
      {
        student_id: a2.student_id,
        full_name: "Стеблевець Олександр",
        faculty_name: "ФІОТ",
        visits_count: 2,
        total_minutes: 60, // відкритий візит у суму не входить
        place: 2,
        rank_in_faculty: 2,
      },
      {
        student_id: b1.student_id,
        full_name: "Яхновська Катерина",
        faculty_name: "ІПСА",
        visits_count: 1,
        total_minutes: 120,
        place: 3,
        rank_in_faculty: 1,
      },
    ]);
  });

  test("limit обмежує кількість рядків", async () => {
    await seedAnalytics();

    const rows = await getTopStudentsByVisits({ limit: 2 });

    expect(rows.map((r) => r.place)).toEqual([1, 2]);
  });

  test("видалений студент не потрапляє в рейтинг", async () => {
    const { a1, a2, b1 } = await seedAnalytics();
    await prisma.student.update({
      where: { student_id: a1.student_id },
      data: { deleted_at: new Date() },
    });

    const rows = await getTopStudentsByVisits();

    expect(rows.map((r) => r.student_id)).toEqual([
      a2.student_id,
      b1.student_id,
    ]);
    expect(rows[0]!.rank_in_faculty).toBe(1);
  });

  test("рівна кількість візитів: однаковий rank_in_faculty, місце за ім'ям", async () => {
    const faculty = await prisma.faculty.create({
      data: { name: "ФІОТ" },
    });
    const group = await prisma.student_group.create({
      data: { name: "ІМ-67", faculty_id: faculty.faculty_id },
    });
    const first = await createStudent(group.group_id, "Руднікова Вероніка");
    const second = await createStudent(group.group_id, "Стеблевець Олександр");
    await addVisit(
      second.student_id,
      "Відпочинок",
      "2026-11-01T10:00:00Z",
      "2026-11-01T11:00:00Z",
    );
    await addVisit(
      first.student_id,
      "Відпочинок",
      "2026-11-02T10:00:00Z",
      "2026-11-02T11:00:00Z",
    );

    const rows = await getTopStudentsByVisits();

    expect(rows.map((r) => [r.student_id, r.place, r.rank_in_faculty])).toEqual(
      [
        [first.student_id, 1, 1],
        [second.student_id, 2, 1],
      ],
    );
  });

  test("студенти без візитів у рейтинг не потрапляють", async () => {
    const faculty = await prisma.faculty.create({
      data: { name: "ФІОТ" },
    });
    const group = await prisma.student_group.create({
      data: { name: "ІМ-67", faculty_id: faculty.faculty_id },
    });
    await createStudent(group.group_id, "Без Візитів");

    expect(await getTopStudentsByVisits()).toEqual([]);
  });

  test("відхиляє некоректний limit", async () => {
    await expect(getTopStudentsByVisits({ limit: 0 })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(getTopStudentsByVisits({ limit: 101 })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });
});
