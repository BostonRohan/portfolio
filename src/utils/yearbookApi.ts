import { jsonResponse } from "./syncApi.ts";

const MAX_BODY_BYTES = 16_384;

export async function readYearbookJson(request: Request): Promise<unknown> {
  if (
    request.headers.get("content-type")?.split(";")[0].trim() !==
    "application/json"
  )
    throw jsonResponse({ error: "Send a JSON signature." }, 415);
  const reader = request.body?.getReader();
  if (!reader) throw jsonResponse({ error: "The request is empty." }, 400);

  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => {});
        throw jsonResponse({ error: "That signature is too large." }, 413);
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch (error) {
    if (error instanceof Response) throw error;
    throw jsonResponse({ error: "The request was unreadable." }, 400);
  } finally {
    reader.releaseLock();
  }
}

export function readSignatureCursor(url: URL): number | undefined {
  const value = url.searchParams.get("before");
  if (value === null) return undefined;
  const cursor = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(cursor) || cursor < 1)
    throw jsonResponse({ error: "Invalid page." }, 400);
  return cursor;
}
