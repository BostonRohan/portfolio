import { and, count, desc, eq, lt } from "drizzle-orm";
import { z } from "zod";

import { yearbookSignatures } from "../db/schema.ts";
import type { WrappedDatabase } from "../db/wrappedDatabase.ts";
import {
  MAX_SIGNATURE_POINTS,
  MAX_SIGNATURE_STROKES,
  MAX_TYPED_SIGNATURE_LENGTH,
  SIGNATURE_HEIGHT,
  SIGNATURE_INKS,
  SIGNATURE_WIDTH,
  YEARBOOK_YEAR,
  type Signature,
  type SignaturePage,
  type SignatureStatus,
} from "./yearbookSignature.ts";

const point = z.tuple([
  z.number().int().min(0).max(SIGNATURE_WIDTH),
  z.number().int().min(0).max(SIGNATURE_HEIGHT),
]);

const ink = z.enum(SIGNATURE_INKS.map(({ id }) => id)).optional();

export const signatureSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("drawn"),
    ink,
    strokes: z
      .array(z.array(point).min(1).max(MAX_SIGNATURE_POINTS))
      .min(1)
      .max(MAX_SIGNATURE_STROKES)
      .refine(
        (strokes) =>
          strokes.reduce((total, stroke) => total + stroke.length, 0) <=
            MAX_SIGNATURE_POINTS &&
          strokes.some((stroke) =>
            stroke.some(([x, y]) => x !== stroke[0][0] || y !== stroke[0][1]),
          ),
      ),
  }),
  z.object({
    kind: z.literal("typed"),
    ink,
    text: z
      .string()
      .trim()
      .min(1)
      .max(MAX_TYPED_SIGNATURE_LENGTH)
      .refine((text) => !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(text)),
  }),
]);

const PAGE_SIZE = 24;
const DAILY_SUBMISSION_LIMIT = 5;
const PENDING_QUEUE_LIMIT = 150;
const currentYear = eq(yearbookSignatures.year, YEARBOOK_YEAR);

export async function listSignatures(
  db: WrappedDatabase,
  status: SignatureStatus,
  before?: number,
): Promise<SignaturePage> {
  const rows = await db
    .select({
      id: yearbookSignatures.id,
      data: yearbookSignatures.signature,
    })
    .from(yearbookSignatures)
    .where(
      and(
        currentYear,
        eq(yearbookSignatures.status, status),
        before === undefined ? undefined : lt(yearbookSignatures.id, before),
      ),
    )
    .orderBy(desc(yearbookSignatures.id))
    .limit(PAGE_SIZE + 1);

  return {
    entries: rows.slice(0, PAGE_SIZE).map(({ id, data }) => ({
      id,
      signature: signatureSchema.parse(JSON.parse(data)),
    })),
    next: rows.length > PAGE_SIZE ? rows[PAGE_SIZE - 1].id : null,
  };
}

export async function submitSignature(
  db: WrappedDatabase,
  signature: Signature,
  rateKey: string,
  submittedAt: string,
): Promise<"pending" | "rate-limited" | "queue-full"> {
  return db.transaction(async (tx) => {
    const [daily] = await tx
      .select({ count: count() })
      .from(yearbookSignatures)
      .where(and(currentYear, eq(yearbookSignatures.rateKey, rateKey)));
    if (daily.count >= DAILY_SUBMISSION_LIMIT) return "rate-limited";

    const [pending] = await tx
      .select({ count: count() })
      .from(yearbookSignatures)
      .where(and(currentYear, eq(yearbookSignatures.status, "pending")));
    if (pending.count >= PENDING_QUEUE_LIMIT) return "queue-full";

    await tx.insert(yearbookSignatures).values({
      year: YEARBOOK_YEAR,
      signature: JSON.stringify(signature),
      rateKey,
      submittedAt,
    });
    return "pending";
  });
}

export async function setSignatureStatus(
  db: WrappedDatabase,
  id: number,
  status: SignatureStatus,
): Promise<boolean> {
  const updated = await db
    .update(yearbookSignatures)
    .set({ status })
    .where(and(currentYear, eq(yearbookSignatures.id, id)))
    .returning({ id: yearbookSignatures.id });
  return updated.length > 0;
}
