import { describe, expect, test } from "bun:test";
import { ValidationError } from "../../src/errors";
import {
  DEFAULT_VISIT_TYPE,
  assertEndedAfterStarted,
  assertPositiveInt,
  assertValidDate,
  normalizeFullName,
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
