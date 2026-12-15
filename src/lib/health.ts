import {
  DatabaseUnconfiguredError,
  type EnvRecord,
  getDb,
  getRuntimeDatabaseUrl,
} from "@/lib/db";

export const EXPECTED_TABLES_COUNT = 8;

export type AppMode = "selfhost" | "cloud";
export type DatabaseHealthState = "connected" | "unconfigured" | "error";

export interface HealthStatus {
  ok: true;
  app: "bothq";
  mode: AppMode;
  db: DatabaseHealthState;
  tablesCount: number;
  timestamp: string;
}

export interface HealthCheckDeps {
  env?: EnvRecord;
  now?: () => Date;
  queryTablesCount?: () => Promise<number>;
}

export function resolveAppMode(env: EnvRecord = process.env): AppMode {
  const raw = env.APP_MODE?.trim().toLowerCase();
  return raw === "cloud" ? "cloud" : "selfhost";
}

async function defaultQueryTablesCount(env: EnvRecord): Promise<number> {
  const db = getDb(env);
  const rows = await db.$queryRaw<Array<{ count: number | bigint | string }>>`
    SELECT COUNT(*)::int AS count
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
      AND table_name <> '_prisma_migrations'
  `;
  const count = Number(rows[0]?.count ?? 0);
  return Number.isFinite(count) ? count : 0;
}

export async function getHealthStatus(
  deps: HealthCheckDeps = {}
): Promise<HealthStatus> {
  const env = deps.env ?? process.env;
  const now = deps.now ?? (() => new Date());
  const mode = resolveAppMode(env);
  const timestamp = now().toISOString();

  if (!deps.queryTablesCount && !getRuntimeDatabaseUrl(env)) {
    return {
      ok: true,
      app: "bothq",
      mode,
      db: "unconfigured",
      tablesCount: 0,
      timestamp,
    };
  }

  try {
    const tablesCount = deps.queryTablesCount
      ? await deps.queryTablesCount()
      : await defaultQueryTablesCount(env);

    return {
      ok: true,
      app: "bothq",
      mode,
      db: "connected",
      tablesCount,
      timestamp,
    };
  } catch (error) {
    if (error instanceof DatabaseUnconfiguredError) {
      return {
        ok: true,
        app: "bothq",
        mode,
        db: "unconfigured",
        tablesCount: 0,
        timestamp,
      };
    }

    return {
      ok: true,
      app: "bothq",
      mode,
      db: "error",
      tablesCount: 0,
      timestamp,
    };
  }
}
