-- CreateTable
CREATE TABLE "project_risk_feedback" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "riskKey" VARCHAR(120) NOT NULL,
    "state" VARCHAR(16) NOT NULL,
    "evidence" VARCHAR(64) NOT NULL,
    "until" TIMESTAMPTZ(3),
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_risk_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "project_risk_feedback_workspaceId_projectId_idx" ON "project_risk_feedback"("workspaceId", "projectId");

-- CreateIndex
CREATE UNIQUE INDEX "project_risk_feedback_projectId_riskKey_key" ON "project_risk_feedback"("projectId", "riskKey");

-- AddForeignKey
ALTER TABLE "project_risk_feedback" ADD CONSTRAINT "project_risk_feedback_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
