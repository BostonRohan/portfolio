import * as Sentry from "@sentry/astro";

const LASTFM_API_BASE = "https://ws.audioscrobbler.com/2.0/";

function normalizeArray(value) {
  return Array.isArray(value) ? value : value ? [value] : [];
}

function createLastfmUrl(username) {
  return `https://www.last.fm/user/${username}`;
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

  const url = `${LASTFM_API_BASE}?${searchParams.toString()}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(4_000) });
  if (!response.ok) {
    const body = await response.text();
    const error = `Last.fm request failed (${response.status}) for ${method}`;
    console.error(error, { method, status: response.status, url, body });
    Sentry.captureMessage(error, {
      level: "error",
      tags: { service: "lastfm" },
      extra: { method, status: response.status, url, body },
    });
    throw new Error(`${error}: ${body}`);
  }

  return response.json();
}

export async function fetchLastfmData({
  apiKey,
  username,
  recentTrackLimit = 5,
  topArtistLimit = 6,
  topAlbumLimit = 6,
} = {}) {
  const emptyData = {
    username,
    profileUrl: username ? createLastfmUrl(username) : "",
    recentTracks: [],
    topArtists: [],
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
    const [recentTracksResponse, topArtistsResponse, topAlbumsResponse] =
      await Promise.all([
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
        fetchLastfmMethod({
          apiKey,
          username,
          method: "user.gettopalbums",
          period: "1month",
          limit: topAlbumLimit,
        }),
      ]);

    return {
      ...emptyData,
      recentTracks: normalizeArray(
        recentTracksResponse?.recenttracks?.track,
      ).map((track) => ({
        name: track?.name || "",
        artist: track?.artist?.["#text"] || "",
        album: track?.album?.["#text"] || "",
        image: normalizeArray(track?.image).at(-1)?.["#text"] || "",
        url: track?.url || "",
        nowPlaying: track?.["@attr"]?.nowplaying === "true",
        playedAt: track?.date?.["#text"] || "",
      })),
      topArtists: normalizeArray(topArtistsResponse?.topartists?.artist).map(
        (artist) => ({
          name: artist?.name || "",
          playcount: artist?.playcount || "",
          url: artist?.url || "",
        }),
      ),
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

    const latestTrack = track?.name
      ? { name: track.name, artist: track.artist?.["#text"] || "" }
      : null;
    const isPlaying = track?.["@attr"]?.nowplaying === "true";
    return {
      track: isPlaying ? latestTrack : null,
      lastPlayed: isPlaying ? null : latestTrack,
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
