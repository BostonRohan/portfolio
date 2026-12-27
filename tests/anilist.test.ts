import { afterEach, expect, it, vi } from "vitest";

import { fetchAnilistYear } from "../src/utils/anilist.js";

afterEach(() => vi.unstubAllGlobals());

it("counts dated anime completions across pages, without capping the total at three highlights", async () => {
  const entry = (mediaId: number, year: number) => ({
    mediaId,
    completedAt: { year },
    media: { title: { english: `Anime ${mediaId}` } },
  });
  const response = (
    mediaList: ReturnType<typeof entry>[],
    hasNextPage: boolean,
  ) =>
    Response.json({ data: { Page: { mediaList, pageInfo: { hasNextPage } } } });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(response([entry(1, 2026), entry(2, 2026)], true))
    .mockResolvedValueOnce(
      response(
        [entry(2, 2026), entry(3, 2026), entry(4, 2026), entry(5, 2025)],
        false,
      ),
    );
  vi.stubGlobal("fetch", fetch);

  const result = await fetchAnilistYear("example", 2026);

  expect(result?.total).toBe(4);
  expect(result?.highlights.map(({ title }) => title)).toEqual([
    "Anime 1",
    "Anime 2",
    "Anime 3",
  ]);
  expect(JSON.parse(fetch.mock.calls[1][1].body).variables).toEqual({
    userName: "example",
    date: "2026%",
    page: 2,
  });
});
