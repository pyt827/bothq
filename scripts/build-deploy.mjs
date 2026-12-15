import "dotenv/config";
import { execSync } from "node:child_process";

function run(command) {
  console.log(`\n[build-deploy] Running: ${command}`);
  execSync(command, { stdio: "inherit", env: process.env });
}

function resolveMigrationUrl(env = process.env) {
  const candidates = [
    env.DATABASE_URL_UNPOOLED,
    env.DIRECT_URL,
    env.DATABASE_URL,
  ];

  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (!trimmed) continue;
    if (/placeholder/i.test(trimmed)) continue;
    return trimmed;
  }

  return null;
}

function main() {
  run("npx prisma generate");

  const migrationUrl = resolveMigrationUrl(process.env);
  if (migrationUrl) {
    console.log(
      "[build-deploy] Database URL detected — running idempotent `prisma migrate deploy`..."
    );
    run("npx prisma migrate deploy");
  } else {
    console.log(
      "[build-deploy] No live database URL configured (or placeholder detected) — skipping `prisma migrate deploy`."
    );
  }

  run("npx next build");
}

main();
