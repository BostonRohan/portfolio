import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchLastfmData, fetchLastfmNowPlaying } from "../src/utils/lastfm.js";

const options = { apiKey: "fixture-value", username: "listener" };

afterEach(() => vi.unstubAllGlobals());

describe("Last.fm", () => {
  it("keeps the recent track when another Last.fm method fails", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const method = new URL(url).searchParams.get("method");
      if (method === "user.getrecenttracks") {
        return Response.json({
          recenttracks: {
            track: [{ name: "Recent track", artist: { "#text": "Artist" } }],
          },
        });
      }
      if (method === "user.gettopartists")
        return new Response(null, { status: 503 });
      return Response.json({ topalbums: { album: [{ name: "Top album" }] } });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchLastfmData(options);
    expect(result.recentTracks[0]?.name).toBe("Recent track");
    expect(result.topAlbums[0]?.name).toBe("Top album");
    expect(result.error).toBe("Some Last.fm data is unavailable");
  });

  it("keeps the weekly ranking when the monthly ranking is unavailable", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const params = new URL(url).searchParams;
      return params.get("period") === "7day"
        ? Response.json({
            topartists: { artist: [{ name: "Weekly artist", playcount: "8" }] },
          })
        : Response.json({ error: 33 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchLastfmData({
      ...options,
      includeWeeklyArtists: true,
      recentTrackLimit: 0,
      topAlbumLimit: 0,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.weeklyTopArtists[0]).toMatchObject({
      name: "Weekly artist",
      playcount: "8",
    });
    expect(result.topArtists).toEqual([]);
    expect(result.error).toBe("Some Last.fm data is unavailable");
  });

  it("returns artwork and album details for live and last-played updates", async () => {
    const track = {
      name: "Fixture song",
      artist: { "#text": "Fixture artist" },
      album: { "#text": "Fixture album" },
      image: [{ "#text": "https://lastfm.freetls.fastly.net/cover.jpg" }],
    };
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({
            recenttracks: {
              track: [{ ...track, "@attr": { nowplaying: "true" } }],
            },
          }),
        )
        .mockResolvedValueOnce(
          Response.json({ recenttracks: { track: [track] } }),
        ),
    );

    const details = {
      name: "Fixture song",
      artist: "Fixture artist",
      album: "Fixture album",
      image: track.image[0]["#text"],
    };
    expect(await fetchLastfmNowPlaying(options)).toEqual({
      track: details,
      lastPlayed: null,
      error: null,
    });
    expect(await fetchLastfmNowPlaying(options)).toEqual({
      track: null,
      lastPlayed: details,
      error: null,
    });
  });

  it("treats a successful HTTP response with an API error as unavailable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          error: 10,
          message: "Untrusted provider response",
        }),
      ),
    );
    const result = await fetchLastfmNowPlaying(options);
    expect(result.track).toBeNull();
    expect(result.error).toBe(
      "Last.fm user.getrecenttracks returned API error 10",
    );
  });

  it("never reads the body of a failed HTTP response", async () => {
    const text = vi.fn();
    const json = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 403, text, json })),
    );
    const result = await fetchLastfmNowPlaying(options);
    expect(result.error).toBe("Last.fm user.getrecenttracks returned HTTP 403");
    expect(text).not.toHaveBeenCalled();
    expect(json).not.toHaveBeenCalled();
  });
});
