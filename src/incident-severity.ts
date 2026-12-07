import { ValidationError } from "./errors";

export type IncidentSeverity = "Низький" | "Середній" | "Високий";

export function assertIncidentSeverity(
  severity: string,
): asserts severity is IncidentSeverity {
  if (
    severity !== "Низький" &&
    severity !== "Середній" &&
    severity !== "Високий"
  ) {
    throw new ValidationError(
      "severity має бути Низький, Середній або Високий",
    );
  }
}
