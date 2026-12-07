BEGIN;

ALTER TABLE "incident"
  ADD CONSTRAINT "chk_incident_severity"
  CHECK ("severity" IN ('Низький', 'Середній', 'Високий'));

ALTER TABLE "visit"
  ADD CONSTRAINT "chk_visit_dates"
  CHECK ("ended_at" IS NULL OR "ended_at" >= "started_at");

COMMIT;
