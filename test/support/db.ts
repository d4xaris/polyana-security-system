import { prisma } from "../../src/db";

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
