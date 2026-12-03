-- CreateIndex
CREATE INDEX "incident_severity_status_occurred_idx" ON "incident"("severity", "status_id", "occurred_at" DESC, "incident_id" DESC);

-- CreateIndex
CREATE INDEX "incident_comment_incident_created_idx" ON "incident_comment"("incident_id", "created_at", "comment_id");
