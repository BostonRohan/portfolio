import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const { TURSO_PLATFORM_API_TOKEN, TURSO_ORG_SLUG, TURSO_WRAPPED_DATABASE_URL } =
  process.env;

const isPreview = process.argv.includes("--preview");
const productionDatabase = "portfolio-wrapped";
const database = isPreview
  ? process.env.TURSO_PREVIEW_DATABASE_NAME
  : productionDatabase;
const target = isPreview ? "Preview" : "production";

if (isPreview && (!database || database === productionDatabase)) {
  throw new Error(
    "Set TURSO_PREVIEW_DATABASE_NAME to the dedicated Preview database name.",
  );
}

if (
  !TURSO_PLATFORM_API_TOKEN ||
  !TURSO_ORG_SLUG ||
  !TURSO_WRAPPED_DATABASE_URL?.startsWith("libsql://")
) {
  throw new Error(
    `Configure the Turso platform token, organization slug, and ${target} libsql URL in GitHub.`,
  );
}

const org = encodeURIComponent(TURSO_ORG_SLUG);
const endpoint = new URL(
  `https://api.turso.tech/v1/organizations/${org}/databases/${encodeURIComponent(database)}/auth/tokens`,
);
endpoint.searchParams.set("expiration", "30m");

// Match the fine-grained token request used by the Turso CLI.
const response = await fetch(endpoint, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${TURSO_PLATFORM_API_TOKEN}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    fine_grained_permissions: [
      // SQLite creates this internal table for the first AUTOINCREMENT column.
      ...(isPreview ? [{ t: ["sqlite_sequence"], a: ["schema_add"] }] : []),
      {
        t: ["__drizzle_migrations"],
        a: ["schema_add", "data_read", "data_add"],
      },
      {
        t: ["wrapped_ai_days", "wrapped_fitness_days"],
        // SQLite reads primary-key columns when creating their implicit indexes.
        a: isPreview ? ["schema_add", "data_read"] : ["schema_add"],
      },
      {
        t: [
          "wrapped_events",
          "wrapped_workouts",
          "wrapped_yearbook_signatures",
        ],
        a: ["schema_add", "data_read"],
      },
    ],
  }),
  redirect: "error",
  signal: AbortSignal.timeout(30_000),
}).catch(() => null);
if (!response?.ok) {
  throw new Error(
    `Turso token minting failed (HTTP ${response?.status ?? "unavailable"}).`,
  );
}

const result = await response.json().catch(() => null);
if (
  typeof result?.jwt !== "string" ||
  !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(result.jwt)
) {
  throw new Error("Turso did not return a database token.");
}

const env = { ...process.env, TURSO_MIGRATION_AUTH_TOKEN: result.jwt };
delete env.TURSO_PLATFORM_API_TOKEN;
const migration = spawnSync(
  process.execPath,
  [fileURLToPath(new URL("./migrate.mjs", import.meta.url)), "--safe-errors"],
  { env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
);
if (migration.status !== 0) {
  const stage = migration.stdout?.trim() ?? "";
  const deniedStage =
    /^(migration journal|migration batch(?:, statement [1-9][0-9]*)?)$/.test(
      stage,
    )
      ? ` (${stage})`
      : "";
  const diagnostics = new Map([
    [
      20,
      `Turso denied SQL during the Drizzle migration${deniedStage}. Check the minted token's schema and migration journal grants.`,
    ],
    [
      27,
      `Turso rejected the minted token before Drizzle ran. Verify the GitHub database URL points to ${database} in the configured Turso organization.`,
    ],
    [
      21,
      "The migration hit a database constraint. Check the existing Wrapped schema and data.",
    ],
    [
      22,
      "The migration could not connect to the Wrapped database. Check the database URL and network access.",
    ],
    [
      23,
      `The minted token could not complete a read-only connection check. Verify the GitHub database URL targets ${database}.`,
    ],
    [
      24,
      "The migration could not initialize the database client. Verify the format of the GitHub database URL.",
    ],
    [
      25,
      "SQLite rejected migration SQL. Verify the existing Wrapped tables and columns match the baseline.",
    ],
    [
      26,
      "The read-only connection check passed. Drizzle then failed while accessing its journal or applying the baseline migration.",
    ],
  ]);
  throw new Error(
    diagnostics.get(migration.status) ??
      "Turso issued a token, but Drizzle could not complete the production migration. Check the database configuration and schema.",
  );
}
