-- CreateTable
CREATE TABLE "AgentClient" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "scopes" TEXT[],
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentClient_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AgentClient_keyHash_key" ON "AgentClient"("keyHash");

-- CreateIndex
CREATE INDEX "AgentClient_revokedAt_idx" ON "AgentClient"("revokedAt");
