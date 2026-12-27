import * as Sentry from "@sentry/astro";
import { z } from "zod";

const ANILIST_API_URL = "https://graphql.anilist.co";

const AniListMediaSchema = z.object({
  title: z.object({
    english: z.string().nullable(),
    romaji: z.string().nullable(),
  }),
  genres: z.array(z.string()),
});

const AniListUserSchema = z.object({
  name: z.string(),
  favourites: z
    .object({
      anime: z.object({
        nodes: z.array(AniListMediaSchema),
      }),
    })
    .optional(),
  statistics: z
    .object({
      anime: z.object({
        genres: z
          .array(
            z.object({
              genre: z.string(),
              count: z.number(),
              meanScore: z.number(),
            }),
          )
          .optional(),
        tags: z
          .array(
            z.object({
              tag: z.object({
                name: z.string(),
              }),
              count: z.number(),
            }),
          )
          .optional(),
      }),
    })
    .optional(),
});

const MediaListEntrySchema = z.object({
  status: z.string().optional(),
  score: z.number().nullable().optional(),
  progress: z.number().nullable().optional(),
  progressVolumes: z.number().nullable().optional(),
  updatedAt: z.number().optional(),
  completedAt: z
    .object({
      year: z.number().nullable().optional(),
      month: z.number().nullable().optional(),
      day: z.number().nullable().optional(),
    })
    .optional(),
  media: z
    .object({
      title: z
        .object({
          romaji: z.string().nullable().optional(),
          english: z.string().nullable().optional(),
          native: z.string().nullable().optional(),
        })
        .optional(),
      coverImage: z
        .object({ large: z.string().nullable().optional() })
        .optional(),
      siteUrl: z.string().nullable().optional(),
    })
    .optional(),
});

const MediaListGroupSchema = z.object({
  name: z.string().nullable().optional(),
  status: z.string().nullable().optional(),
  entries: z.array(MediaListEntrySchema).optional(),
});

const MediaListCollectionSchema = z.object({
  lists: z.array(MediaListGroupSchema).optional(),
  hasNextChunk: z.boolean().optional(),
});

const AniListResponseSchema = z.object({
  data: z.object({
    User: AniListUserSchema,
    mediaListCollection: MediaListCollectionSchema.optional(),
  }),
});

export async function fetchAnilistData(userName) {
  const emptyData = {
    userName: "",
    favorites: { anime: [] },
    topGenres: [],
    topTags: [],
    watching: [],
    recentActivity: null,
    error: null,
  };

  if (!userName) {
    Sentry.captureMessage("AniList username is missing", {
      level: "warning",
      tags: { service: "anilist", stage: "configuration" },
    });
    return { ...emptyData, error: "Missing AniList username" };
  }

  const query = `
    query ($userName: String) {
      User(name: $userName) {
        name
        siteUrl
        mediaListOptions {
          scoreFormat
        }
        favourites {
          anime(perPage: 25) {
            nodes {
              title {
                romaji
                english
                native
              }
              genres
              description(asHtml: false)
              coverImage {
                large
                color
              }
              siteUrl
            }
          }
        }
        statistics {
          anime {
            count
            meanScore
            minutesWatched
            genres(limit: 10, sort: COUNT_DESC) {
              genre
              count
              meanScore
            }
            tags(limit: 10, sort: COUNT_DESC) {
              tag {
                name
              }
              count
            }
          }
        }
      }
      mediaListCollection: MediaListCollection(
        userName: $userName
        type: ANIME
        status_in: [CURRENT, REPEATING, PLANNING, COMPLETED]
        perChunk: 200
        sort: [UPDATED_TIME_DESC]
      ) {
        hasNextChunk
        lists {
          name
          status
          entries {
            status
            score
            progress
            progressVolumes
            updatedAt
            completedAt {
              year
              month
              day
            }
            media {
              title {
                romaji
                english
                native
              }
              format
              episodes
              duration
              season
              seasonYear
              genres
              tags {
                name
              }
              coverImage {
                large
                color
              }
              description(asHtml: false)
              siteUrl
            }
          }
        }
      }
    }
  `;

  try {
    const requestBody = JSON.stringify({ query, variables: { userName } });
    const response = await fetch(ANILIST_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: requestBody,
      signal: AbortSignal.timeout(4_000),
    });

    if (!response.ok) {
      const responseBody = await response.text();
      const error = `AniList API request failed: ${response.status}`;
      console.error(error, {
        status: response.status,
        body: responseBody,
        userName,
      });
      Sentry.captureMessage(error, {
        level: "error",
        tags: { service: "anilist" },
        extra: {
          status: response.status,
          userName,
          request: requestBody,
          response: responseBody,
        },
      });
      return { ...emptyData, error: `${error}: ${responseBody}` };
    }

    const responseText = await response.text();
    const json = JSON.parse(responseText);

    if (json?.errors?.length) {
      const error = `AniList API errors: ${JSON.stringify(json.errors)}`;
      console.error(error);
      Sentry.captureException(new Error("AniList API GraphQLErrors"), {
        extra: { errors: json.errors, userName },
        tags: { service: "anilist" },
      });
      return { ...emptyData, error };
    }

    const parsed = AniListResponseSchema.safeParse(json);

    if (!parsed.success) {
      const error = `Invalid AniList payload: ${parsed.error.issues
        .map((i) => i.message)
        .join(", ")}`;
      console.error(error, json);
      Sentry.captureException(parsed.error, {
        extra: { userName, json },
        tags: { service: "anilist" },
      });
      return { ...emptyData, error };
    }

    const user = parsed.data.data.User;
    const mediaListCollection = parsed.data.data.mediaListCollection;

    const getActivityTimestamp = (entry) => {
      const { year, month, day } = entry.completedAt || {};
      if (year && month && day) {
        return Math.floor(Date.UTC(year, month - 1, day) / 1_000);
      }
      return entry.updatedAt || 0;
    };
    const entries = (mediaListCollection?.lists || [])
      .flatMap((list) => list.entries || [])
      .filter(
        (entry) =>
          entry.media?.title && entry.updatedAt && entry.status !== "PLANNING",
      )
      .sort((a, b) => getActivityTimestamp(b) - getActivityTimestamp(a));
    const mapEntry = (entry) => ({
      title:
        entry.media?.title?.english ||
        entry.media?.title?.romaji ||
        entry.media?.title?.native ||
        "(unknown title)",
      coverImage: entry.media?.coverImage?.large || "",
      score: entry.score || 0,
      url:
        entry.media?.siteUrl ||
        `https://anilist.co/user/${user.name}/animelist`,
      updatedAt: getActivityTimestamp(entry),
      source: "AniList",
      kind: "anime",
    });

    return {
      userName: user.name,
      favorites: {
        anime:
          user.favourites?.anime.nodes.map(
            (n) => n.title.english || n.title.romaji,
          ) || [],
      },
      topGenres:
        user.statistics?.anime.genres.map((g) => ({
          name: g.genre,
          count: g.count,
          score: g.meanScore,
        })) || [],
      topTags:
        user.statistics?.anime.tags.map((t) => ({
          name: t.tag.name,
          count: t.count,
        })) || [],
      watching: entries
        .filter(
          (entry) => entry.status === "CURRENT" || entry.status === "REPEATING",
        )
        .map(mapEntry),
      recentActivity: entries[0] ? mapEntry(entries[0]) : null,
      error: null,
    };
  } catch (error) {
    console.error("AniList fetch error:", error);
    Sentry.captureException(error, {
      extra: { userName },
      tags: { service: "anilist" },
    });
    return {
      ...emptyData,
      error: `Failed to fetch AniList data: ${error.message}`,
    };
  }
}

const AniListYearPageSchema = z.object({
  data: z.object({
    Page: z.object({
      pageInfo: z.object({ hasNextPage: z.boolean() }),
      mediaList: z.array(MediaListEntrySchema.extend({ mediaId: z.number() })),
    }),
  }),
});

/**
 * @param {string} userName
 * @param {number} year
 * @returns {Promise<{total: number, highlights: {title: string, coverImage: string}[]} | null>}
 */
export async function fetchAnilistYear(userName, year) {
  const query = `
    query ($userName: String!, $date: String!, $page: Int!) {
      Page(page: $page, perPage: 50) {
        pageInfo { hasNextPage }
        mediaList(userName: $userName, type: ANIME, status: COMPLETED,
          completedAt_like: $date, sort: [FINISHED_ON_DESC, MEDIA_ID]) {
          mediaId
          completedAt { year }
          media {
            title { english romaji native }
            coverImage { large }
          }
        }
      }
    }
  `;

  try {
    const signal = AbortSignal.timeout(5_000);
    const completions = new Map();
    for (let page = 1; ; page += 1) {
      const response = await fetch(ANILIST_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          query,
          variables: { userName, date: `${year}%`, page },
        }),
        signal,
      });
      if (!response.ok) throw new Error("AniList year request failed");
      const payload = await response.json();
      if (payload?.errors?.length) throw new Error("AniList year query failed");
      const { mediaList, pageInfo } =
        AniListYearPageSchema.parse(payload).data.Page;

      for (const entry of mediaList) {
        if (entry.completedAt?.year !== year) continue;
        const title = entry.media?.title;
        completions.set(entry.mediaId, {
          title: title?.english || title?.romaji || title?.native || "",
          coverImage: entry.media?.coverImage?.large || "",
        });
      }
      if (!pageInfo.hasNextPage) break;
      if (mediaList.length === 0)
        throw new Error("AniList pagination was incomplete");
    }

    return {
      total: completions.size,
      highlights: [...completions.values()]
        .filter(({ title }) => title)
        .slice(0, 3),
    };
  } catch {
    Sentry.captureMessage(
      "AniList annual completions could not be loaded",
      "warning",
    );
    return null;
  }
}
