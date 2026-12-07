import { ConflictError, NotFoundError } from "../../errors";

export class GroupNotFoundError extends NotFoundError {
  constructor(groupId: number) {
    super(`Групу ${groupId} не знайдено`);
  }
}

export class GroupHasStudentsError extends ConflictError {
  constructor(groupId: number) {
    super(`Групу ${groupId} не можна видалити, бо до неї прив'язані студенти`);
  }
}
