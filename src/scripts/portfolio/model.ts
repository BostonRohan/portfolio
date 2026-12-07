interface Track {
  name?: string;
  artist?: string;
}

interface ListeningData {
  track?: Track | null;
  lastPlayed?: Track | null;
}

interface DialogBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function activityTourFrame(elapsed: number) {
  const focus =
    elapsed < 650
      ? 0
      : elapsed < 1650
        ? (elapsed - 650) / 1000
        : Math.max(0, 1 - Math.max(0, elapsed - 4200) / 800);
  const progress = focus * focus * (3 - 2 * focus);
  return {
    progress,
    scale: 0.74 + 0.26 * progress,
    showDetails: elapsed >= 1650 && elapsed < 4200,
  };
}

export function cameraOffset(
  viewportSize: number,
  gridSize: number,
  anchorCenter: number,
  dayCenter: number,
  scale: number,
  progress: number,
): number {
  const scaledSize = gridSize * scale;
  if (scaledSize <= viewportSize) return (viewportSize - scaledSize) / 2;
  const center = anchorCenter + (dayCenter - anchorCenter) * progress;
  return Math.max(
    viewportSize - scaledSize,
    Math.min(0, viewportSize / 2 - center * scale),
  );
}

export function activityTourDays<
  T extends { dataset: { unknown?: string; level?: string } },
>(days: T[]): T[] {
  const knownDays = days.filter((day) => day.dataset.unknown !== "true");
  const activeDays = knownDays.filter((day) => Number(day.dataset.level) > 0);
  return activeDays.length > 1 ? activeDays : knownDays;
}

export function chooseActivityDay<T>(
  days: T[],
  previous: T | null,
  random: () => number = Math.random,
): T | undefined {
  const candidates = days.filter((day) => day !== previous);
  return candidates[Math.floor(random() * candidates.length)];
}

export function calendarStep(key: string): number {
  const steps: Record<string, number> = {
    ArrowLeft: -7,
    ArrowRight: 7,
    ArrowUp: -1,
    ArrowDown: 1,
  };
  return Object.hasOwn(steps, key) ? steps[key] : 0;
}

export function nextActivityIndex(
  index: number,
  step: number,
  count: number,
): number {
  if (count <= 0) return -1;
  return index < 0 ? 0 : Math.max(0, Math.min(index + step, count - 1));
}

export function listeningState(data: ListeningData | null, lastHeard = "") {
  if (!data)
    return {
      track: lastHeard,
      mode: lastHeard ? "Last played" : "",
      label: lastHeard || "Listening history unavailable",
    };
  const latest = data.track || data.lastPlayed;
  const track = [latest?.name, latest?.artist].filter(Boolean).join(" — ");
  return {
    track,
    mode: track ? (data.track ? "Now playing" : "Last played") : "",
    label: track || "No listening history yet",
  };
}

export function dialogOffset(center: number, viewport: number): number {
  return Math.max(-36, Math.min(36, (center - viewport / 2) * 0.14));
}

export function isOutsideDialog(
  bounds: DialogBounds,
  event: { clientX: number; clientY: number },
): boolean {
  return (
    event.clientX < bounds.left ||
    event.clientX >= bounds.right ||
    event.clientY < bounds.top ||
    event.clientY >= bounds.bottom
  );
}

export function sampleImageColor(
  pixels: ArrayLike<number>,
): [number, number, number] | null {
  let red = 0;
  let green = 0;
  let blue = 0;
  let count = 0;
  for (let pixel = 0; pixel + 3 < pixels.length; pixel += 4) {
    if (pixels[pixel + 3] < 180) continue;
    red += pixels[pixel];
    green += pixels[pixel + 1];
    blue += pixels[pixel + 2];
    count += 1;
  }
  return count
    ? [
        Math.round(red / count),
        Math.round(green / count),
        Math.round(blue / count),
      ]
    : null;
}

export function shouldRunMotion({
  reducedMotion,
  visible,
  paused = false,
}: {
  reducedMotion: boolean;
  visible: boolean;
  paused?: boolean;
}): boolean {
  return !reducedMotion && visible && !paused;
}
