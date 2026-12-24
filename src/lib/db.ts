import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// SQLite allows one writer at a time; a single connection queues transactions
// instead of letting them fail as "database is busy".
const url = process.env.DATABASE_URL ?? "";

export const db =
  globalForPrisma.prisma ??
  new PrismaClient(url.startsWith("file:") ? { datasourceUrl: `${url}?connection_limit=1` } : undefined);

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
