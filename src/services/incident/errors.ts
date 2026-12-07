import { ConflictError, NotFoundError } from "../../errors";

export class IncidentNotFoundError extends NotFoundError {
  constructor(incidentId: number) {
    super(`Інцидент ${incidentId} не знайдено`);
  }
}

export class IncidentAlreadyResolvedError extends ConflictError {
  constructor(incidentId: number) {
    super(`Інцидент ${incidentId} уже опрацьовано`);
  }
}

export class ReassignmentEmployeeNotFoundError extends NotFoundError {
  constructor() {
    super("Не знайдено нового відповідального або автора коментаря");
  }
}
