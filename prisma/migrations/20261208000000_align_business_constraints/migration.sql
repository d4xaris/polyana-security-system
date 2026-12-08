-- Active students must be unique within a group, but archived students
-- remain in the history and must not block a new registration.
CREATE UNIQUE INDEX "student_active_group_name_key"
  ON "student" ("group_id", "full_name")
  WHERE "deleted_at" IS NULL;

ALTER TABLE "visit" DROP CONSTRAINT "chk_visit_dates";
ALTER TABLE "visit"
  ADD CONSTRAINT "chk_visit_dates"
  CHECK ("ended_at" IS NULL OR "ended_at" > "started_at");

-- The application looks up the initial status by name; a numeric default
-- would silently depend on the order in which reference data was inserted.
ALTER TABLE "incident" ALTER COLUMN "status_id" DROP DEFAULT;
