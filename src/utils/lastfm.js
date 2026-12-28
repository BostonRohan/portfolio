import * as Sentry from "@sentry/astro";

const LASTFM_API_BASE = "https://ws.audioscrobbler.com/2.0/";

function normalizeArray(value) {
  return Array.isArray(value) ? value : value ? [value] : [];
}

function createLastfmUrl(username) {
  return `https://www.last.fm/user/${username}`;
}

function mapTrack(track) {
  return {
    name: track?.name || "",
    artist: track?.artist?.["#text"] || "",
    album: track?.album?.["#text"] || "",
    image: normalizeArray(track?.image).at(-1)?.["#text"] || "",
    url: track?.url || "",
    nowPlaying: track?.["@attr"]?.nowplaying === "true",
    playedAt: track?.date?.["#text"] || "",
    playedAtTimestamp: Number(track?.date?.uts) || null,
  };
}

function mapArtists(response) {
  return normalizeArray(response?.topartists?.artist).map((artist) => ({
    name: artist?.name || "",
    playcount: artist?.playcount || "",
    url: artist?.url || "",
  }));
}

async function fetchLastfmMethod({
  apiKey,
  username,
  method,
  limit = 5,
  period,
}) {
  if (!apiKey || !username) {
    return null;
  }

  const searchParams = new URLSearchParams({
    method,
    user: username,
    api_key: apiKey,
    format: "json",
    limit: String(limit),
  });

  if (period) {
    searchParams.set("period", period);
  }

  let response;
  try {
    response = await fetch(`${LASTFM_API_BASE}?${searchParams}`, {
      signal: AbortSignal.timeout(4_000),
    });
  } catch (error) {
    const reason =
      error?.name === "TimeoutError" ? "timed out" : "could not connect";
    throw new Error(`Last.fm ${method} ${reason}`);
  }
  if (!response.ok) {
    throw new Error(`Last.fm ${method} returned HTTP ${response.status}`);
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error(`Last.fm ${method} returned invalid JSON`);
  }
  if (Number.isInteger(data?.error)) {
    throw new Error(`Last.fm ${method} returned API error ${data.error}`);
  }
  return data;
}

export async function fetchLastfmData({
  apiKey,
  username,
  recentTrackLimit = 5,
  topArtistLimit = 6,
  topAlbumLimit = 6,
  includeWeeklyArtists = false,
} = {}) {
  const emptyData = {
    username,
    profileUrl: username ? createLastfmUrl(username) : "",
    recentTracks: [],
    topArtists: [],
    weeklyTopArtists: [],
    topAlbums: [],
    error: null,
  };

  if (!apiKey || !username) {
    Sentry.captureMessage("Last.fm credentials are missing", {
      level: "warning",
      tags: { service: "lastfm", stage: "configuration" },
      extra: { hasApiKey: Boolean(apiKey), hasUsername: Boolean(username) },
    });
    return {
      ...emptyData,
      error: "Missing Last.fm credentials",
    };
  }

  try {
    const results = await Promise.allSettled([
      recentTrackLimit > 0
        ? fetchLastfmMethod({
            apiKey,
            username,
            method: "user.getrecenttracks",
            limit: recentTrackLimit,
          })
        : Promise.resolve(null),
      fetchLastfmMethod({
        apiKey,
        username,
        method: "user.gettopartists",
        period: "1month",
        limit: topArtistLimit,
      }),
      topAlbumLimit > 0
        ? fetchLastfmMethod({
            apiKey,
            username,
            method: "user.gettopalbums",
            period: "1month",
            limit: topAlbumLimit,
          })
        : Promise.resolve(null),
      includeWeeklyArtists
        ? fetchLastfmMethod({
            apiKey,
            username,
            method: "user.gettopartists",
            period: "7day",
            limit: topArtistLimit,
          })
        : Promise.resolve(null),
    ]);

    const [
      recentTracksResponse,
      topArtistsResponse,
      topAlbumsResponse,
      weeklyArtistsResponse,
    ] = results.map((result) =>
      result.status === "fulfilled" ? result.value : null,
    );
    const failures = results.filter((result) => result.status === "rejected");
    for (const failure of failures) {
      Sentry.captureException(failure.reason, {
        tags: { method: "fetchLastfmData" },
      });
    }

    return {
      ...emptyData,
      error: failures.length ? "Some Last.fm data is unavailable" : null,
      recentTracks: normalizeArray(
        recentTracksResponse?.recenttracks?.track,
      ).map(mapTrack),
      topArtists: mapArtists(topArtistsResponse),
      weeklyTopArtists: mapArtists(weeklyArtistsResponse),
      topAlbums: normalizeArray(topAlbumsResponse?.topalbums?.album).map(
        (album) => ({
          name: album?.name || "",
          artist:
            typeof album?.artist === "string"
              ? album.artist
              : album?.artist?.name || "",
          image: normalizeArray(album?.image).at(-1)?.["#text"] || "",
          playcount: album?.playcount || "",
          url: album?.url || "",
        }),
      ),
    };
  } catch (error) {
    Sentry.captureException(error, {
      tags: { method: "fetchLastfmData" },
      extra: { username },
    });
    return {
      ...emptyData,
      error:
        error instanceof Error ? error.message : "Failed to fetch Last.fm data",
    };
  }
}

export async function fetchLastfmNowPlaying({ apiKey, username } = {}) {
  if (!apiKey || !username) {
    return { track: null, error: "Missing Last.fm credentials" };
  }

  try {
    const recentTracksResponse = await fetchLastfmMethod({
      apiKey,
      username,
      method: "user.getrecenttracks",
      limit: 1,
    });
    const track = normalizeArray(recentTracksResponse?.recenttracks?.track)[0];

    const { name, artist, album, image, nowPlaying } = mapTrack(track);
    const latestTrack = name ? { name, artist, album, image } : null;
    return {
      track: nowPlaying ? latestTrack : null,
      lastPlayed: nowPlaying ? null : latestTrack,
      error: null,
    };
  } catch (error) {
    Sentry.captureException(error, {
      tags: { method: "fetchLastfmNowPlaying" },
    });
    return {
      track: null,
      error:
        error instanceof Error
          ? error.message
          : "Failed to fetch Last.fm now playing",
    };
  }
}
