import { prisma } from "../src/db";

export async function resetDb(): Promise<void> {
  const url = process.env.DATABASE_URL ?? "";
  if (!/test/i.test(url)) {
    throw new Error("Відмова: DATABASE_URL не схожий на тестову БД");
  }
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE incident_comment, incident_participant, incident, visit,
       student, student_group, faculty, security_employee,
       incident_type, incident_status, participant_role
     RESTART IDENTITY CASCADE`,
  );
}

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
