import type { APIRoute } from "astro";
import * as Sentry from "@sentry/astro";
import { z } from "zod";

import { getWrappedDatabase } from "../../../db/wrappedDatabase.ts";
import { isAuthorized, jsonResponse } from "../../../utils/syncApi.ts";
import {
  listSignatures,
  setSignatureStatus,
} from "../../../utils/wrappedYearbook.ts";
import {
  readSignatureCursor,
  readYearbookJson,
} from "../../../utils/yearbookApi.ts";

export const prerender = false;

export const GET: APIRoute = async ({ request, url }) => {
  if (!isAuthorized(request, import.meta.env.WRAPPED_YEARBOOK_MODERATION_TOKEN))
    return jsonResponse({ error: "Invalid moderation key." }, 401);
  const status = url.searchParams.get("status") ?? "pending";
  if (status !== "pending" && status !== "approved")
    return jsonResponse({ error: "Invalid signature status." }, 400);

  try {
    const before = readSignatureCursor(url);
    const db = getWrappedDatabase();
    if (!db)
      return jsonResponse({ error: "The yearbook is unavailable." }, 503);
    return jsonResponse(await listSignatures(db, status, before));
  } catch (error) {
    if (error instanceof Response) return error;
    Sentry.captureMessage("Yearbook moderation list failed", "error");
    return jsonResponse({ error: "Couldn't load signatures." }, 503);
  }
};

const moderation = z.object({
  id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  status: z.enum(["pending", "approved", "rejected"]),
});

export const PATCH: APIRoute = async ({ request, url }) => {
  if (!isAuthorized(request, import.meta.env.WRAPPED_YEARBOOK_MODERATION_TOKEN))
    return jsonResponse({ error: "Invalid moderation key." }, 401);
  if (request.headers.get("origin") !== url.origin)
    return jsonResponse(
      { error: "Open the moderation page on this site." },
      403,
    );

  try {
    const parsed = moderation.safeParse(await readYearbookJson(request));
    if (!parsed.success)
      return jsonResponse({ error: "Invalid moderation action." }, 400);
    const db = getWrappedDatabase();
    if (!db)
      return jsonResponse({ error: "The yearbook is unavailable." }, 503);
    const changed = await setSignatureStatus(
      db,
      parsed.data.id,
      parsed.data.status,
    );
    return changed
      ? jsonResponse({ ok: true })
      : jsonResponse({ error: "Signature not found." }, 404);
  } catch (error) {
    if (error instanceof Response) return error;
    Sentry.captureMessage("Yearbook moderation update failed", "error");
    return jsonResponse({ error: "Couldn't update the signature." }, 503);
  }
};
