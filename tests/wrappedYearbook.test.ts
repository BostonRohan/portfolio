import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { expect, test } from "vitest";

import * as schema from "../src/db/schema.ts";
import {
  listSignatures,
  setSignatureStatus,
  signatureSchema,
  submitSignature,
} from "../src/utils/wrappedYearbook.ts";

test("a visitor signature stays private until approved and can be hidden again", async () => {
  const client = createClient({ url: ":memory:" });
  const db = drizzle(client, { schema });
  try {
    await migrate(db, {
      migrationsFolder: fileURLToPath(new URL("../drizzle/", import.meta.url)),
    });
    const signature = signatureSchema.parse({
      kind: "drawn",
      strokes: [
        [
          [20, 190],
          [80, 90],
          [140, 170],
        ],
      ],
    });
    const now = "2026-12-01T12:00:00.000Z";
    expect(
      await submitSignature(db, signature, "test-network-for-today", now),
    ).toBe("pending");
    expect((await listSignatures(db, "approved")).entries).toEqual([]);
    const [pending] = (await listSignatures(db, "pending")).entries;
    expect(pending.signature).toEqual(signature);

    expect(await setSignatureStatus(db, pending.id, "approved")).toBe(true);
    expect((await listSignatures(db, "approved")).entries).toEqual([pending]);
    expect((await listSignatures(db, "pending")).entries).toEqual([]);

    expect(await setSignatureStatus(db, pending.id, "rejected")).toBe(true);
    expect((await listSignatures(db, "approved")).entries).toEqual([]);

    const mint = signatureSchema.parse({
      kind: "typed",
      text: "Preview guest",
      ink: "mint",
    });
    const invalid = signatureSchema.safeParse({
      kind: "typed",
      text: "Preview guest",
      ink: "black",
    });
    expect(invalid.success).toBe(false);
    expect(await submitSignature(db, mint, "test-network-for-today", now)).toBe(
      "pending",
    );
    const [colored] = (await listSignatures(db, "pending")).entries;
    expect(await setSignatureStatus(db, colored.id, "approved")).toBe(true);
    expect((await listSignatures(db, "approved")).entries).toEqual([
      { id: colored.id, signature: mint },
    ]);

    for (let attempt = 0; attempt < 3; attempt++) {
      expect(
        await submitSignature(
          db,
          { kind: "typed", text: "Preview guest" },
          "test-network-for-today",
          now,
        ),
      ).toBe("pending");
    }
    expect(
      await submitSignature(db, signature, "test-network-for-today", now),
    ).toBe("rate-limited");
  } finally {
    client.close();
  }
});
