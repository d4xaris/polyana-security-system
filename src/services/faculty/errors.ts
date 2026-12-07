import { NotFoundError } from "../../errors";

export class FacultyNotFoundError extends NotFoundError {
  constructor(facultyId: number) {
    super(`Факультет ${facultyId} не знайдено`);
  }
}
