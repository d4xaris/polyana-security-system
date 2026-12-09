import { prisma } from "#app/db";
import { Prisma } from "#app/generated/prisma/client";
import { ValidationError } from "#app/errors";
import {
  assertPositiveInt,
  normalizePagination,
  normalizeRequiredName,
  type PaginationInput,
} from "#app/validators";
import { FacultyCreationConflictError, FacultyNotFoundError } from "./errors";

interface CreateFacultyInput {
  name: string;
  groupNames: readonly string[];
}

export async function createFacultyWithGroups(input: CreateFacultyInput) {
  if (input.groupNames.length === 0) {
    throw new ValidationError("Потрібна хоча б одна група факультету");
  }
  const name = normalizeRequiredName(input.name, "Назва факультету", 150);
  const groups = input.groupNames.map((groupName) => ({
    name: normalizeRequiredName(groupName, "Назва групи", 50),
  }));

  try {
    return await prisma.faculty.create({
      data: { name, student_group: { create: groups } },
      include: { student_group: true },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new FacultyCreationConflictError();
    }
    throw error;
  }
}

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

export async function listFacultyGroupsPage(
  facultyId: number,
  options: PaginationInput,
) {
  assertPositiveInt(facultyId, "facultyId");
  const { limit, offset } = normalizePagination(options);

  const [faculty, items] = await prisma.$transaction(
    [
      prisma.faculty.findUnique({
        where: { faculty_id: facultyId },
        select: { _count: { select: { student_group: true } } },
      }),
      prisma.student_group.findMany({
        where: { faculty_id: facultyId },
        orderBy: { name: "asc" },
        take: limit,
        skip: offset,
      }),
    ],
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
  if (!faculty) {
    throw new FacultyNotFoundError(facultyId);
  }

  return { items, total: faculty._count.student_group, limit, offset };
}
