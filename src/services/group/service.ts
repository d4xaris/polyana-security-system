import { prisma } from "../../db";
import { Prisma } from "../../generated/prisma/client";
import { assertPositiveInt } from "../../validators";
import { GroupHasStudentsError, GroupNotFoundError } from "./errors";

export async function deleteGroup(groupId: number) {
  assertPositiveInt(groupId, "groupId");

  try {
    return await prisma.student_group.delete({ where: { group_id: groupId } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2025") {
        throw new GroupNotFoundError(groupId);
      }
      if (error.code === "P2003") {
        throw new GroupHasStudentsError(groupId);
      }
    }
    throw error;
  }
}
