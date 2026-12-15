import { afterEach, describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";
import { DatabaseUnconfiguredError, getDb } from "@/lib/db";
import {
  EXPECTED_TABLES_COUNT,
  getHealthStatus,
  resolveAppMode,
} from "@/lib/health";

const FIXED_DATE = new Date("2026-12-15T10:00:00.000Z");

describe("BotHQ health check & DB fallback", () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;
  const originalAppMode = process.env.APP_MODE;

  afterEach(() => {
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
    if (originalAppMode === undefined) {
      delete process.env.APP_MODE;
    } else {
      process.env.APP_MODE = originalAppMode;
    }
  });

  it("degrades safely to db='unconfigured' when DATABASE_URL is missing or placeholder", async () => {
    const missingResult = await getHealthStatus({
      env: {},
      now: () => FIXED_DATE,
    });

    expect(missingResult).toEqual({
      ok: true,
      app: "bothq",
      mode: "selfhost",
      db: "unconfigured",
      tablesCount: 0,
      timestamp: FIXED_DATE.toISOString(),
    });

    const placeholderResult = await getHealthStatus({
      env: {
        DATABASE_URL: "postgresql://placeholder:placeholder@localhost:5432/bothq",
      },
      now: () => FIXED_DATE,
    });

    expect(placeholderResult.db).toBe("unconfigured");
    expect(placeholderResult.tablesCount).toBe(0);
    expect(() => getDb({})).toThrow(DatabaseUnconfiguredError);
  });

  it("reports db='connected' and expected business table count when DB query succeeds", async () => {
    const result = await getHealthStatus({
      env: {
        APP_MODE: "cloud",
        DATABASE_URL: "postgresql://neon:secret@ep-demo.neon.tech/bothq",
      },
      now: () => FIXED_DATE,
      queryTablesCount: async () => EXPECTED_TABLES_COUNT,
    });

    expect(result).toEqual({
      ok: true,
      app: "bothq",
      mode: "cloud",
      db: "connected",
      tablesCount: 8,
      timestamp: FIXED_DATE.toISOString(),
    });
    expect(resolveAppMode({ APP_MODE: "CLOUD" })).toBe("cloud");
    expect(resolveAppMode({})).toBe("selfhost");
  });

  it("degrades safely to db='error' when the database query throws", async () => {
    const result = await getHealthStatus({
      env: {
        APP_MODE: "selfhost",
        DATABASE_URL: "postgresql://neon:secret@unreachable.local/bothq",
      },
      now: () => FIXED_DATE,
      queryTablesCount: async () => {
        throw new Error("ECONNREFUSED");
      },
    });

    expect(result).toEqual({
      ok: true,
      app: "bothq",
      mode: "selfhost",
      db: "error",
      tablesCount: 0,
      timestamp: FIXED_DATE.toISOString(),
    });
  });

  it("serves HTTP 200 JSON from GET /api/health with safe fallback when unconfigured", async () => {
    delete process.env.DATABASE_URL;
    process.env.APP_MODE = "selfhost";

    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");

    const body = await response.json();
    expect(body).toMatchObject({
      ok: true,
      app: "bothq",
      mode: "selfhost",
      db: "unconfigured",
      tablesCount: 0,
    });
    expect(typeof body.timestamp).toBe("string");
  });
});
