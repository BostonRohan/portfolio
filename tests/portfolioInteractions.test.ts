import { describe, expect, it } from "vitest";
import {
  activityTourFrame,
  activityTourDays,
  calendarStep,
  cameraOffset,
  chooseActivityDay,
  dialogOffset,
  isOutsideDialog,
  listeningState,
  nextActivityIndex,
  sampleImageColor,
  shouldRunMotion,
} from "../src/scripts/portfolio/model.ts";

describe("AI activity tour", () => {
  it("pulls back without hiding the grid and shows details only at the focused stop", () => {
    expect(activityTourFrame(0)).toEqual({
      progress: 0,
      scale: 0.74,
      showDetails: false,
    });
    expect(activityTourFrame(1150)).toEqual({
      progress: 0.5,
      scale: 0.87,
      showDetails: false,
    });
    expect(activityTourFrame(1650)).toEqual({
      progress: 1,
      scale: 1,
      showDetails: true,
    });
    expect(activityTourFrame(4200)).toEqual({
      progress: 1,
      scale: 1,
      showDetails: false,
    });
    expect(activityTourFrame(5000)).toEqual(activityTourFrame(0));
  });

  it("centers content that fits and clamps travel around the first and last day", () => {
    expect(cameraOffset(200, 100, 0, 100, 1, 1)).toBe(50);
    expect(cameraOffset(200, 500, 100, 5, 1, 1)).toBe(0);
    expect(cameraOffset(200, 500, 100, 499, 1, 1)).toBe(-300);
    expect(cameraOffset(200, 500, 135, 265, 1, 0.5)).toBe(-100);
  });

  it("uses only known dates and prioritizes active days when possible", () => {
    const unavailable = { dataset: { unknown: "true", level: "0" } };
    const inactive = { dataset: { level: "0" } };
    const active = { dataset: { level: "1" } };
    const anotherActive = { dataset: { level: "2" } };
    expect(activityTourDays([unavailable])).toEqual([]);
    expect(activityTourDays([unavailable, inactive])).toEqual([inactive]);
    expect(activityTourDays([unavailable, inactive, active])).toEqual([
      inactive,
      active,
    ]);
    expect(
      activityTourDays([unavailable, inactive, active, anotherActive]),
    ).toEqual([active, anotherActive]);
  });

  it("chooses a different day and supports predictable keyboard traversal", () => {
    expect(chooseActivityDay(["Mon", "Tue", "Wed"], "Mon", () => 0)).toBe(
      "Tue",
    );
    expect(chooseActivityDay(["Mon", "Tue", "Wed"], "Tue", () => 0.9)).toBe(
      "Wed",
    );
    expect(chooseActivityDay(["Mon"], "Mon")).toBeUndefined();
    expect(nextActivityIndex(13, calendarStep("ArrowLeft"), 20)).toBe(6);
    expect(nextActivityIndex(1, calendarStep("ArrowLeft"), 20)).toBe(0);
    expect(nextActivityIndex(19, calendarStep("ArrowDown"), 20)).toBe(19);
    expect(nextActivityIndex(-1, calendarStep("ArrowRight"), 20)).toBe(0);
    expect(nextActivityIndex(-1, 1, 0)).toBe(-1);
    expect(calendarStep("Enter")).toBe(0);
  });
});

describe("portfolio motion and dialogs", () => {
  it("does not autoplay when paused, offscreen, or reduced motion is enabled", () => {
    expect(shouldRunMotion({ reducedMotion: false, visible: true })).toBe(true);
    expect(shouldRunMotion({ reducedMotion: true, visible: true })).toBe(false);
    expect(shouldRunMotion({ reducedMotion: false, visible: false })).toBe(
      false,
    );
    expect(
      shouldRunMotion({ reducedMotion: false, visible: true, paused: true }),
    ).toBe(false);
  });

  it("limits the entry offset and distinguishes backdrop clicks from clicks on the dialog", () => {
    expect(dialogOffset(800, 1600)).toBe(0);
    expect(dialogOffset(0, 1600)).toBe(-36);
    expect(dialogOffset(1600, 1600)).toBe(36);
    const bounds = { left: 100, right: 500, top: 50, bottom: 450 };
    expect(isOutsideDialog(bounds, { clientX: 99, clientY: 200 })).toBe(true);
    expect(isOutsideDialog(bounds, { clientX: 100, clientY: 50 })).toBe(false);
    expect(isOutsideDialog(bounds, { clientX: 500, clientY: 200 })).toBe(true);
  });
});

describe("Listening and image fallbacks", () => {
  it("distinguishes current playback, recent history, and unavailable history", () => {
    const track = { name: "Track", artist: "Artist" };
    expect(listeningState({ track }).mode).toBe("Now playing");
    expect(listeningState({ lastPlayed: track })).toEqual({
      track: "Track — Artist",
      mode: "Last played",
      label: "Track — Artist",
    });
    expect(listeningState({})).toEqual({
      track: "",
      mode: "",
      label: "No listening history yet",
    });
    expect(listeningState(null, "Track — Artist").mode).toBe("Last played");
    expect(listeningState(null).label).toBe("Listening history unavailable");
  });

  it("samples only opaque pixels and keeps the fallback for transparent images", () => {
    expect(
      sampleImageColor([10, 20, 100, 255, 30, 40, 200, 180, 250, 250, 250, 0]),
    ).toEqual([20, 30, 150]);
    expect(sampleImageColor([200, 200, 200, 0])).toBeNull();
    expect(sampleImageColor([])).toBeNull();
  });
});
