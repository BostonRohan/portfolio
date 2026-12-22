import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const { TURSO_PLATFORM_API_TOKEN, TURSO_ORG_SLUG, TURSO_WRAPPED_DATABASE_URL } =
  process.env;

if (
  !TURSO_PLATFORM_API_TOKEN ||
  !TURSO_ORG_SLUG ||
  !TURSO_WRAPPED_DATABASE_URL?.startsWith("libsql://")
) {
  throw new Error(
    "Configure the Turso platform token, organization slug, and production libsql URL in GitHub.",
  );
}

const database = "prod-portfolio-wrapped-bostonrohancom";
const org = encodeURIComponent(TURSO_ORG_SLUG);
const endpoint = new URL(
  `https://api.turso.tech/v1/organizations/${org}/databases/${database}/auth/tokens`,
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
      {
        t: ["__drizzle_migrations"],
        a: ["schema_add", "data_read", "data_add"],
      },
      {
        t: [
          "wrapped_ai_days",
          "wrapped_events",
          "wrapped_fitness_days",
          "wrapped_workouts",
        ],
        a: ["schema_add"],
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
  [fileURLToPath(new URL("./migrate.mjs", import.meta.url))],
  { env, stdio: "ignore" },
);
if (migration.status !== 0) {
  throw new Error(
    "Production migration failed. Check the database URL, permissions, and pending migrations against staging.",
  );
}
