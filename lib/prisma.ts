import { PrismaClient } from "@prisma/client";

/**
 * Shared Prisma client. The global cache pattern prevents exhausting
 * connections during dev hot reloads and across serverless invocations.
 * Runtime uses the Supabase transaction pooler (DATABASE_URL, port 6543);
 * migrations use DIRECT_URL (session pooler, port 5432) via Prisma.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
