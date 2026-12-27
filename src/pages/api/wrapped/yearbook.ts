import { createHmac } from "node:crypto";
import type { APIRoute } from "astro";
import * as Sentry from "@sentry/astro";

import { getWrappedDatabase } from "../../../db/wrappedDatabase.ts";
import { jsonResponse } from "../../../utils/syncApi.ts";
import {
  listSignatures,
  signatureSchema,
  submitSignature,
} from "../../../utils/wrappedYearbook.ts";
import {
  readSignatureCursor,
  readYearbookJson,
} from "../../../utils/yearbookApi.ts";

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  try {
    const before = readSignatureCursor(url);
    const db = getWrappedDatabase();
    if (!db)
      return jsonResponse({ error: "The yearbook is unavailable." }, 503);
    return jsonResponse(await listSignatures(db, "approved", before));
  } catch (error) {
    if (error instanceof Response) return error;
    Sentry.captureMessage("Yearbook gallery could not be loaded", "error");
    return jsonResponse({ error: "The signatures couldn't be loaded." }, 503);
  }
};

export const POST: APIRoute = async (context) => {
  const { request, url } = context;
  if (request.headers.get("origin") !== url.origin)
    return jsonResponse({ error: "Sign the yearbook from the site." }, 403);

  const key = import.meta.env.WRAPPED_YEARBOOK_MODERATION_TOKEN;
  if (!key)
    return jsonResponse(
      { error: "The yearbook isn't open for signing yet." },
      503,
    );

  try {
    const parsed = signatureSchema.safeParse(await readYearbookJson(request));
    if (!parsed.success)
      return jsonResponse(
        { error: "Draw a signature or type a short one on the line." },
        400,
      );
    const db = getWrappedDatabase();
    if (!db)
      return jsonResponse({ error: "The yearbook is unavailable." }, 503);
    const now = new Date().toISOString();
    const rateKey = createHmac("sha256", key)
      .update(`yearbook:${now.slice(0, 10)}:${context.clientAddress}`)
      .digest("hex");
    const status = await submitSignature(db, parsed.data, rateKey, now);
    if (status === "rate-limited")
      return jsonResponse(
        { error: "You've sent several signatures today. Try again tomorrow." },
        429,
      );
    if (status === "queue-full")
      return jsonResponse(
        { error: "The yearbook is full for now. Try again later." },
        503,
      );
    return jsonResponse({ status: "pending" }, 202);
  } catch (error) {
    if (error instanceof Response) return error;
    Sentry.captureMessage("Yearbook signature could not be saved", "error");
    return jsonResponse(
      { error: "The signature couldn't be saved. Try again." },
      503,
    );
  }
};
