import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";

import * as schema from "./schema.ts";

export type WrappedDatabase = LibSQLDatabase<typeof schema>;
let database: WrappedDatabase | undefined;

export function getWrappedDatabase(): WrappedDatabase | null {
  const url = import.meta.env.TURSO_WRAPPED_DATABASE_URL;
  if (!url) return null;

  const isLocalFile = url.startsWith("file:");
  if (import.meta.env.DEV !== isLocalFile) return null;

  const authToken = isLocalFile
    ? undefined
    : import.meta.env.TURSO_WRAPPED_AUTH_TOKEN;
  if (!isLocalFile && !authToken) return null;

  database ??= drizzle(createClient({ url, authToken }), { schema });
  return database;
}
