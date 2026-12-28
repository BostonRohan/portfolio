import * as Sentry from "@sentry/astro";
import { and, between, count, desc, eq, gte, lt, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";

import * as schema from "../db/schema.ts";
import {
  getWrappedDatabase,
  type WrappedDatabase,
} from "../db/wrappedDatabase.ts";
import type { AiActivityData, AiActivityDay } from "./aiActivity.ts";
import type { FitnessRings, FitnessWorkout } from "./fitness.ts";

let hasReportedMissingConfiguration = false;

function getArchiveDatabase(): WrappedDatabase | null {
  const db = getWrappedDatabase();
  if (!db && import.meta.env.PROD) {
    throw new Error("Turso is required for production activity archiving");
  }
  return db;
}

export async function archiveFitnessActivity({
  workout,
  rings,
  ringsDay,
}: {
  workout?: FitnessWorkout | null;
  rings?: FitnessRings | null;
  ringsDay: string;
}): Promise<void> {
  const db = getArchiveDatabase();
  if (!db) return;
  const statements: BatchItem<"sqlite">[] = [];
  if (workout) {
    statements.push(
      db
        .insert(schema.workouts)
        .values({
          id: `${workout.completedAt}:${workout.workoutType}`,
          ...workout,
        })
        .onConflictDoUpdate({
          target: schema.workouts.id,
          set: {
            duration: workout.duration,
            activeEnergy: workout.activeEnergy,
            distance: workout.distance,
            syncedAt: workout.syncedAt,
          },
        }),
    );
  }
  if (rings) {
    statements.push(
      db
        .insert(schema.fitnessDays)
        .values({ day: ringsDay, ...rings })
        .onConflictDoUpdate({ target: schema.fitnessDays.day, set: rings }),
    );
  }
  const [first, ...rest] = statements;
  if (first) await db.batch([first, ...rest]);
}

export async function archiveAiActivity(data: AiActivityData): Promise<void> {
  const db = getArchiveDatabase();
  if (!db) return;
  const historicalDays = [
    ...new Map<string, AiActivityDay>(
      data.history
        .filter((day) => day.date !== data.date)
        .map((day): [string, AiActivityDay] => [day.date, day]),
    ).values(),
  ];
  const existingDays = new Map<
    string,
    { sessions: number; toolCalls: number }
  >();
  if (historicalDays.length > 0) {
    const dates = historicalDays.map((day) => day.date).sort();
    const rows = await db
      .select({
        day: schema.aiDays.day,
        sessions: schema.aiDays.sessions,
        toolCalls: schema.aiDays.toolCalls,
      })
      .from(schema.aiDays)
      .where(between(schema.aiDays.day, dates[0], dates.at(-1)!));
    for (const row of rows) existingDays.set(row.day, row);
  }
  const history = historicalDays
    .filter((day) => {
      const existing = existingDays.get(day.date);
      return (
        !existing ||
        existing.sessions !== day.sessions ||
        existing.toolCalls !== day.toolCalls
      );
    })
    .map((day) => {
      const totals = {
        sessions: day.sessions,
        toolCalls: day.toolCalls,
        syncedAt: data.syncedAt,
      };
      // Historical totals preserve the provider/tool breakdown already stored.
      return db
        .insert(schema.aiDays)
        .values({ day: day.date, ...totals })
        .onConflictDoUpdate({ target: schema.aiDays.day, set: totals });
    });
  const current = {
    sessions: data.providers.codex.sessions + data.providers.claude.sessions,
    toolCalls: data.providers.codex.toolCalls + data.providers.claude.toolCalls,
    codexSessions: data.providers.codex.sessions,
    codexToolCalls: data.providers.codex.toolCalls,
    claudeSessions: data.providers.claude.sessions,
    claudeToolCalls: data.providers.claude.toolCalls,
    terminalCalls: data.tools.terminal,
    fileCalls: data.tools.files,
    webCalls: data.tools.web,
    browserCalls: data.tools.browser,
    otherCalls: data.tools.other,
    syncedAt: data.syncedAt,
  };
  const today = db
    .insert(schema.aiDays)
    .values({ day: data.date, ...current })
    .onConflictDoUpdate({ target: schema.aiDays.day, set: current });
  await db.batch([today, ...history]);
}

export async function getArchivedAiActivityDays(
  startDay: string,
  endDay: string,
): Promise<AiActivityDay[] | null> {
  const db = getWrappedDatabase();
  if (!db) {
    if (import.meta.env.PROD && !hasReportedMissingConfiguration) {
      hasReportedMissingConfiguration = true;
      Sentry.captureMessage("Turso is not configured for AI history reads", {
        level: "error",
        tags: { service: "turso", operation: "read-ai-history" },
      });
    }
    return null;
  }
  try {
    return await db
      .select({
        date: schema.aiDays.day,
        sessions: schema.aiDays.sessions,
        toolCalls: schema.aiDays.toolCalls,
      })
      .from(schema.aiDays)
      .where(between(schema.aiDays.day, startDay, endDay))
      .orderBy(schema.aiDays.day);
  } catch (error) {
    Sentry.captureException(error, {
      tags: { service: "turso", operation: "read-ai-history" },
    });
    console.error("[wrapped-archive] AI history query failed", error);
    return null;
  }
}

export interface LetterboxdDiaryEntry {
  id: string;
  title: string;
  url: string;
  coverImage: string;
  rating: number | null;
  updatedAt: number;
  publishedAt: number;
}

export async function archiveLetterboxdDiary(
  entries: LetterboxdDiaryEntry[],
): Promise<number> {
  const db = getArchiveDatabase();
  if (!db) throw new Error("Turso is not configured for Letterboxd archiving");
  const statements = entries.map((entry) => {
    const fields = {
      occurredAt: new Date(entry.updatedAt * 1_000).toISOString(),
      title: entry.title,
      url: entry.url,
      imageUrl: entry.coverImage,
      metadata: JSON.stringify({
        rating: entry.rating,
        publishedAt: entry.publishedAt,
      }),
    };
    return db
      .insert(schema.events)
      .values({
        id: `letterboxd:${entry.id}`,
        source: "letterboxd",
        kind: "film",
        ...fields,
      })
      .onConflictDoUpdate({
        target: schema.events.id,
        set: fields,
        setWhere: sql`${schema.events.occurredAt} IS NOT ${fields.occurredAt}
          OR ${schema.events.title} IS NOT ${fields.title}
          OR ${schema.events.url} IS NOT ${fields.url}
          OR ${schema.events.imageUrl} IS NOT ${fields.imageUrl}
          OR ${schema.events.metadata} IS NOT ${fields.metadata}`,
      });
  });
  const [first, ...rest] = statements;
  if (first) await db.batch([first, ...rest]);
  return statements.length;
}

function workoutDurationSeconds(duration: string): number {
  const value = duration.trim();
  if (/^\d+(?:\.\d+)?$/.test(value)) {
    const seconds = Number(value) * 60;
    return Number.isFinite(seconds) ? Math.round(seconds) : 0;
  }

  let seconds = 0;
  const remainder = value.replace(
    /(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/gi,
    (_, amount: string, unit: string) => {
      const prefix = unit[0].toLowerCase();
      seconds +=
        Number(amount) * (prefix === "h" ? 3600 : prefix === "m" ? 60 : 1);
      return "";
    },
  );
  return /^[\s,]*$/.test(remainder) && Number.isFinite(seconds)
    ? Math.round(seconds)
    : 0;
}

interface RecordedWorkout {
  workoutType: string;
  seconds: number;
  completedAt: number;
}

export async function getWrappedPreviewActivity(): Promise<{
  films: { title: string; imageUrl: string | null }[];
  filmWatchCount: number;
  fitness: {
    workouts: number;
    workoutDays: number;
    topTypes: string[];
    totalWorkoutSeconds: number;
    workoutsWithDuration: number;
    longestWorkout: RecordedWorkout | null;
    timeByType: { workoutType: string; seconds: number }[];
    firstDay: number | null;
    lastDay: number | null;
  };
} | null> {
  try {
    const db = getWrappedDatabase();
    if (!db) return null;

    const firstDay = "2026-01-01";
    const nextYear = "2027-01-01";
    // Eastern year boundaries fall in standard time.
    const completedAt = sql<number>`unixepoch(${schema.workouts.completedAt})`;
    const filmDateRange = and(
      eq(schema.events.source, "letterboxd"),
      eq(schema.events.kind, "film"),
      gte(schema.events.occurredAt, firstDay),
      lt(schema.events.occurredAt, nextYear),
    );
    const [films, filmTotals, workouts] = await db.batch([
      db
        .select({
          title: schema.events.title,
          imageUrl: schema.events.imageUrl,
        })
        .from(schema.events)
        .where(filmDateRange)
        .orderBy(desc(schema.events.occurredAt), schema.events.id)
        .limit(3),
      db.select({ total: count() }).from(schema.events).where(filmDateRange),
      db
        .select({
          workoutType: schema.workouts.workoutType,
          duration: schema.workouts.duration,
          completedAt: completedAt.mapWith(Number),
        })
        .from(schema.workouts)
        .where(
          and(
            gte(completedAt, Date.parse(firstDay + "T05:00:00Z") / 1000),
            lt(completedAt, Date.parse(nextYear + "T05:00:00Z") / 1000),
          ),
        )
        .orderBy(completedAt, schema.workouts.id),
    ]);

    const dayFormatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/New_York",
      dateStyle: "short",
    });
    const workoutDays = new Set<string>();
    const typeCounts = new Map<string, number>();
    const secondsByType = new Map<string, number>();
    let workoutsWithDuration = 0;
    let totalWorkoutSeconds = 0;
    let longestWorkout: RecordedWorkout | null = null;
    for (const { workoutType, duration, completedAt } of workouts) {
      workoutDays.add(dayFormatter.format(completedAt * 1000));
      typeCounts.set(workoutType, (typeCounts.get(workoutType) ?? 0) + 1);
      const seconds = workoutDurationSeconds(duration);
      if (seconds > 0) {
        workoutsWithDuration += 1;
        totalWorkoutSeconds += seconds;
        if (!longestWorkout || seconds > longestWorkout.seconds)
          longestWorkout = { workoutType, seconds, completedAt };
        secondsByType.set(
          workoutType,
          (secondsByType.get(workoutType) ?? 0) + seconds,
        );
      }
    }

    const timeByType = [...secondsByType]
      .map(([workoutType, seconds]) => ({ workoutType, seconds }))
      .sort(
        (a, b) =>
          b.seconds - a.seconds || a.workoutType.localeCompare(b.workoutType),
      );

    const highestCount = Math.max(0, ...typeCounts.values());
    return {
      films,
      filmWatchCount: filmTotals[0].total,
      fitness: {
        workouts: workouts.length,
        workoutDays: workoutDays.size,
        totalWorkoutSeconds,
        workoutsWithDuration,
        longestWorkout,
        timeByType,
        topTypes: [...typeCounts]
          .filter(([, count]) => count === highestCount)
          .map(([type]) => type)
          .sort(),
        firstDay: workouts[0]?.completedAt ?? null,
        lastDay: workouts.at(-1)?.completedAt ?? null,
      },
    };
  } catch {
    Sentry.captureMessage(
      "Wrapped preview archive could not be loaded",
      "error",
    );
    return null;
  }
}
