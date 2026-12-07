import { prisma } from "../../db";
import { assertPositiveInt } from "../../validators";
import { FacultyNotFoundError } from "./errors";

export async function listFacultyGroups(facultyId: number) {
  assertPositiveInt(facultyId, "facultyId");

  const faculty = await prisma.faculty.findUnique({
    where: { faculty_id: facultyId },
    select: { student_group: { orderBy: { name: "asc" } } },
  });
  if (!faculty) {
    throw new FacultyNotFoundError(facultyId);
  }

  return faculty.student_group;
}
