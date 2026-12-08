import { prisma } from "#app/db";

export async function resetDb(): Promise<void> {
  const database = new URL(
    process.env.DATABASE_URL ?? "postgresql://localhost/",
  ).pathname
    .slice(1)
    .toLowerCase();
  if (!database.endsWith("_test")) {
    throw new Error(
      "Відмова: назва тестової БД повинна закінчуватися на _test",
    );
  }
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE incident_comment, incident_participant, incident, visit,
       student, student_group, faculty, security_employee,
       incident_type, incident_status, participant_role
     RESTART IDENTITY CASCADE`,
  );
}
