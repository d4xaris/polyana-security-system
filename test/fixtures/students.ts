import { prisma } from "../../src/db";

export async function createGroupWithFaculty(
  groupName = "ТЕСТ-01",
  facultyName = "Тестовий факультет",
) {
  const faculty = await prisma.faculty.create({ data: { name: facultyName } });
  return prisma.student_group.create({
    data: { name: groupName, faculty_id: faculty.faculty_id },
  });
}

export function createStudent(groupId: number, fullName = "Тест Тестович") {
  return prisma.student.create({
    data: { group_id: groupId, full_name: fullName },
  });
}

export function createVisit(
  studentId: number,
  startedAt: Date,
  endedAt: Date | null = null,
) {
  return prisma.visit.create({
    data: { student_id: studentId, started_at: startedAt, ended_at: endedAt },
  });
}
