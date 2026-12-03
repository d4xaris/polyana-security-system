import { describe, expect, test } from "bun:test";
import { ValidationError } from "../../src/errors";
import {
  DEFAULT_LIMIT,
  DEFAULT_VISIT_TYPE,
  MAX_LIMIT,
  assertDateRange,
  assertEndedAfterStarted,
  assertPositiveInt,
  assertValidDate,
  normalizeFullName,
  normalizePagination,
  normalizeVisitType,
} from "../../src/validators";

describe("normalizeFullName", () => {
  test("обрізає пробіли та стискає повтори", () => {
    expect(normalizeFullName("  Іван   Петренко ")).toBe("Іван Петренко");
  });

  test("відхиляє порожній і надто довгий рядок", () => {
    expect(() => normalizeFullName("   ")).toThrow(ValidationError);
    expect(() => normalizeFullName("а".repeat(151))).toThrow(ValidationError);
  });
});

describe("normalizeVisitType", () => {
  test("повертає значення за замовчуванням", () => {
    expect(normalizeVisitType(undefined)).toBe(DEFAULT_VISIT_TYPE);
  });

  test("відхиляє порожній і надто довгий рядок", () => {
    expect(() => normalizeVisitType(" ")).toThrow(ValidationError);
    expect(() => normalizeVisitType("а".repeat(51))).toThrow(ValidationError);
  });
});

describe("assertPositiveInt / assertValidDate", () => {
  test("приймає коректні значення", () => {
    expect(() => assertPositiveInt(1, "id")).not.toThrow();
    expect(() => assertValidDate(new Date(), "date")).not.toThrow();
  });

  test("відхиляє некоректні значення", () => {
    expect(() => assertPositiveInt(0, "id")).toThrow(ValidationError);
    expect(() => assertPositiveInt(1.5, "id")).toThrow(ValidationError);
    expect(() => assertValidDate(new Date("abc"), "date")).toThrow(
      ValidationError,
    );
  });
});

describe("assertEndedAfterStarted", () => {
  const start = new Date("2026-11-01T10:00:00Z");

  test("приймає пізніший кінець", () => {
    expect(() =>
      assertEndedAfterStarted(start, new Date("2026-11-01T11:00:00Z")),
    ).not.toThrow();
  });

  test("відхиляє рівний або ранішій кінець", () => {
    expect(() => assertEndedAfterStarted(start, start)).toThrow(
      ValidationError,
    );
    expect(() =>
      assertEndedAfterStarted(start, new Date("2026-11-01T09:00:00Z")),
    ).toThrow(ValidationError);
  });
});
describe("normalizePagination", () => {
  test("повертає значення за замовчуванням", () => {
    expect(normalizePagination()).toEqual({ limit: DEFAULT_LIMIT, offset: 0 });
  });

  test("приймає коректні значення", () => {
    expect(normalizePagination({ limit: MAX_LIMIT, offset: 40 })).toEqual({
      limit: MAX_LIMIT,
      offset: 40,
    });
  });

  test("відхиляє некоректний limit", () => {
    expect(() => normalizePagination({ limit: 0 })).toThrow(ValidationError);
    expect(() => normalizePagination({ limit: MAX_LIMIT + 1 })).toThrow(
      ValidationError,
    );
    expect(() => normalizePagination({ limit: 2.5 })).toThrow(ValidationError);
  });

  test("відхиляє некоректний offset", () => {
    expect(() => normalizePagination({ offset: -1 })).toThrow(ValidationError);
    expect(() => normalizePagination({ offset: 1.5 })).toThrow(ValidationError);
  });
});

describe("assertDateRange", () => {
  const a = new Date("2026-11-01T00:00:00Z");
  const b = new Date("2026-12-01T00:00:00Z");

  test("приймає відсутні межі та коректний діапазон", () => {
    expect(() => assertDateRange()).not.toThrow();
    expect(() => assertDateRange(a)).not.toThrow();
    expect(() => assertDateRange(undefined, b)).not.toThrow();
    expect(() => assertDateRange(a, b)).not.toThrow();
  });

  test("відхиляє from, що не раніший за to", () => {
    expect(() => assertDateRange(b, a)).toThrow(ValidationError);
    expect(() => assertDateRange(a, a)).toThrow(ValidationError);
  });

  test("відхиляє некоректну дату", () => {
    expect(() => assertDateRange(new Date("abc"), b)).toThrow(ValidationError);
  });
});
