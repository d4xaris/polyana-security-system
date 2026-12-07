import { prisma } from "#app/db";
import { createGroupWithFaculty, createStudent, createVisit } from "./students";

export const INCIDENT_DATE = new Date("2026-11-01T11:00:00Z");

export async function createIncidentFixtures() {
  const group = await createGroupWithFaculty();
  const student = await createStudent(group.group_id);
  const startedAt = new Date("2026-11-01T10:00:00Z");
  const visit = await createVisit(student.student_id, startedAt);
  const witness = await createStudent(group.group_id, "Свідок Свідкович");
  const witnessVisit = await createVisit(witness.student_id, startedAt);
  const employee = await prisma.security_employee.create({
    data: {
      full_name: "Тестовий охоронець",
      position: "Охоронець",
      phone: "+380501234501",
    },
  });
  const type = await prisma.incident_type.create({
    data: { name: "Конфлікт" },
  });
  const role = await prisma.participant_role.create({
    data: { name: "Свідок" },
  });
  // Статус «Новий» навмисно не має id=1.
  const resolved = await prisma.incident_status.create({
    data: { name: "Опрацьовано" },
  });
  const open = await prisma.incident_status.create({ data: { name: "Новий" } });

  return { visit, witnessVisit, employee, type, role, open, resolved };
}
