import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";

export class DatabaseUnconfiguredError extends Error {
  constructor(
    message = "DATABASE_URL is not configured. Set DATABASE_URL in your environment to connect PostgreSQL."
  ) {
    super(message);
    this.name = "DatabaseUnconfiguredError";
  }
}

export type EnvRecord = Record<string, string | undefined>;

export function getRuntimeDatabaseUrl(
  env: EnvRecord = process.env
): string | null {
  const url = env.DATABASE_URL?.trim();
  if (!url || /placeholder/i.test(url)) {
    return null;
  }
  return url;
}

const globalForPrisma = globalThis as unknown as {
  bothqPgPool?: Pool;
  bothqPrisma?: PrismaClient;
  bothqPrismaUrl?: string;
};

export function getDb(env: EnvRecord = process.env): PrismaClient {
  const connectionString = getRuntimeDatabaseUrl(env);
  if (!connectionString) {
    throw new DatabaseUnconfiguredError();
  }

  if (
    globalForPrisma.bothqPrisma &&
    globalForPrisma.bothqPrismaUrl === connectionString
  ) {
    return globalForPrisma.bothqPrisma;
  }

  const pool =
    globalForPrisma.bothqPgPool &&
    globalForPrisma.bothqPrismaUrl === connectionString
      ? globalForPrisma.bothqPgPool
      : new Pool({ connectionString });

  const adapter = new PrismaPg(pool);
  const client = new PrismaClient({ adapter });

  globalForPrisma.bothqPgPool = pool;
  globalForPrisma.bothqPrisma = client;
  globalForPrisma.bothqPrismaUrl = connectionString;

  return client;
}
