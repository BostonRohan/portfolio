import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";

// Credentials must be injected by the deployment or caller; no env files are read.
const isBuild = process.argv.includes("--build");
const useSafeErrors = process.argv.includes("--safe-errors");

async function fetchForMigration(request, options) {
  const response = await fetch(request, options);
  if (response.status === 401 || response.status === 403) {
    await response.body?.cancel().catch(() => {});
    throw Object.assign(new Error("Turso rejected the migration request"), {
      status: response.status,
    });
  }
  return response;
}

function safeMigrationExitCode(error, fallbackCode) {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    if (
      [
        "SQLITE_AUTH",
        "AUTHORIZATION_FAILED",
        "UNAUTHORIZED",
        "FORBIDDEN",
      ].includes(cause.code) ||
      [401, 403].includes(cause.status)
    )
      return 20;
    if (
      typeof cause.code === "string" &&
      cause.code.startsWith("SQLITE_CONSTRAINT")
    )
      return 21;
    if (
      ["CONNECTION_FAILED", "ECONNREFUSED", "ENOTFOUND", "ETIMEDOUT"].includes(
        cause.code,
      )
    )
      return 22;
    if (cause.code === "SQLITE_ERROR") return 25;
    if (["URL_INVALID", "URL_SCHEME_NOT_SUPPORTED"].includes(cause.code))
      return 24;
  }
  return fallbackCode;
}
const {
  VERCEL,
  VERCEL_ENV,
  TURSO_WRAPPED_DATABASE_URL: url,
  TURSO_WRAPPED_AUTH_TOKEN: runtimeToken,
  TURSO_MIGRATION_AUTH_TOKEN: migrationToken,
  TURSO_MIGRATIONS_MANAGED_EXTERNALLY,
} = process.env;

if (isBuild && (!VERCEL || VERCEL_ENV === "development")) {
  console.info("[turso] skipping migrations during local builds");
} else if (isBuild && VERCEL_ENV === "production") {
  if (TURSO_MIGRATIONS_MANAGED_EXTERNALLY !== "1") {
    throw new Error(
      "Production migrations must run in the release job. Set TURSO_MIGRATIONS_MANAGED_EXTERNALLY=1 on the serving project once the job is configured.",
    );
  }
  if (!url || url.startsWith("file:") || !runtimeToken) {
    throw new Error(
      "Production requires a remote TURSO_WRAPPED_DATABASE_URL and TURSO_WRAPPED_AUTH_TOKEN.",
    );
  }
  console.info("[turso] migrations are managed by the release workflow");
} else if (isBuild && TURSO_MIGRATIONS_MANAGED_EXTERNALLY === "1") {
  console.info("[turso] migrations are managed by the release workflow");
} else if (isBuild && VERCEL_ENV === "preview" && !url && !migrationToken) {
  console.info("[turso] skipping migrations for a preview without a database");
} else {
  if (!url) {
    throw new Error("TURSO_WRAPPED_DATABASE_URL is required for migrations");
  }
  const isLocalFile = url.startsWith("file:");
  if (isBuild && isLocalFile) {
    throw new Error("Vercel deployments require a remote Turso database URL");
  }
  if (!isLocalFile && !migrationToken) {
    throw new Error(
      "TURSO_MIGRATION_AUTH_TOKEN is required for remote migrations",
    );
  }
  let client;
  let fallbackCode = 24;
  let phase = "migration journal";
  try {
    client = createClient({
      url,
      authToken: isLocalFile ? undefined : migrationToken,
      fetch: useSafeErrors && !isLocalFile ? fetchForMigration : undefined,
    });
    if (useSafeErrors && !isLocalFile) {
      fallbackCode = 23;
      await client.execute("SELECT 1");
    }
    fallbackCode = 26;
    if (useSafeErrors && !isLocalFile) {
      const runBatch = client.migrate.bind(client);
      client.migrate = (statements) => {
        phase = "migration batch";
        return runBatch(statements);
      };
    }
    await migrate(drizzle(client), {
      migrationsFolder: fileURLToPath(
        new URL("../../drizzle/", import.meta.url),
      ),
    });
    console.info("[turso] Drizzle migrations applied");
  } catch (error) {
    if (!useSafeErrors) throw error;
    const exitCode = safeMigrationExitCode(error, fallbackCode);
    if (fallbackCode === 26 && exitCode === 20) {
      const index = error?.statementIndex;
      console.info(
        Number.isSafeInteger(index) && index >= 0
          ? `${phase}, statement ${index + 1}`
          : phase,
      );
    }
    process.exitCode = fallbackCode === 23 && exitCode === 20 ? 27 : exitCode;
  } finally {
    client?.close();
  }
}
