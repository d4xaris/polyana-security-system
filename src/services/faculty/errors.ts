import { ConflictError, NotFoundError } from "../../errors";

export class FacultyCreationConflictError extends ConflictError {
  constructor() {
    super("Назва факультету або однієї з груп дублюється");
  }
}

export class FacultyNotFoundError extends NotFoundError {
  constructor(facultyId: number) {
    super(`Факультет ${facultyId} не знайдено`);
  }
}
