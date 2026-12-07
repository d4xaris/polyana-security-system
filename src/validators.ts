import { ValidationError } from "./errors";

export const MAX_FULL_NAME = 150;
export const MAX_VISIT_TYPE = 50;
export const DEFAULT_VISIT_TYPE = "Відпочинок";

export function normalizeFullName(value: string): string {
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length === 0) {
    throw new ValidationError("full_name не може бути порожнім");
  }
  if (name.length > MAX_FULL_NAME) {
    throw new ValidationError(`full_name довше за ${MAX_FULL_NAME} символів`);
  }
  return name;
}

export function normalizeVisitType(value: string | undefined): string {
  if (value === undefined) return DEFAULT_VISIT_TYPE;
  const type = value.trim();
  if (type.length === 0) {
    throw new ValidationError("visit_type не може бути порожнім");
  }
  if (type.length > MAX_VISIT_TYPE) {
    throw new ValidationError(`visit_type довше за ${MAX_VISIT_TYPE} символів`);
  }
  return type;
}

export function normalizeRequiredName(
  value: string,
  field: string,
  maxLength: number,
): string {
  const name = value.trim();
  if (name.length === 0) {
    throw new ValidationError(`${field} не може бути порожньою`);
  }
  if ([...name].length > maxLength) {
    throw new ValidationError(`${field} довша за ${maxLength} символів`);
  }
  return name;
}

export function assertPositiveInt(value: number, field: string): void {
  if (!Number.isInteger(value) || value <= 0) {
    throw new ValidationError(`${field} має бути додатним цілим числом`);
  }
}

export function assertValidDate(value: Date, field: string): void {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new ValidationError(`${field} має бути коректною датою`);
  }
}

export function assertEndedAfterStarted(startedAt: Date, endedAt: Date): void {
  if (endedAt.getTime() <= startedAt.getTime()) {
    throw new ValidationError("ended_at має бути пізніше за started_at");
  }
}

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

export interface PaginationInput {
  limit?: number;
  offset?: number;
}

export function normalizePagination(input: PaginationInput = {}): {
  limit: number;
  offset: number;
} {
  const limit = input.limit ?? DEFAULT_LIMIT;
  const offset = input.offset ?? 0;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw new ValidationError(
      `limit має бути цілим числом від 1 до ${MAX_LIMIT}`,
    );
  }
  if (!Number.isInteger(offset) || offset < 0) {
    throw new ValidationError("offset має бути цілим числом не менше 0");
  }
  return { limit, offset };
}
export function assertDateRange(from?: Date, to?: Date): void {
  if (from !== undefined) assertValidDate(from, "from");
  if (to !== undefined) assertValidDate(to, "to");
  if (from && to && from.getTime() >= to.getTime()) {
    throw new ValidationError("from має бути раніше за to");
  }
}
