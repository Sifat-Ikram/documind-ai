-- AlterEnum
ALTER TYPE "AiFeature" ADD VALUE 'AGENT';

-- CreateEnum
CREATE TYPE "AgentKind" AS ENUM ('DOCUMENT_ANALYSIS', 'RESEARCH', 'DATA_EXTRACTION', 'DOCUMENT_COMPARISON', 'REPORT_GENERATION');

-- CreateTable
CREATE TABLE "AgentRun" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "instruction" TEXT NOT NULL,
    "agentKinds" "AgentKind"[],
    "documentIds" TEXT[],
    "plan" JSONB,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgentRun_userId_createdAt_idx" ON "AgentRun"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "AgentRun" ADD CONSTRAINT "AgentRun_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
