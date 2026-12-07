import { describe, expect, it, vi } from "vitest";
import { initializeProjectVideo } from "../src/scripts/portfolio/projectVideo.js";

function setup(reducedMotion: boolean) {
  const preference = Object.assign(new EventTarget(), {
    matches: reducedMotion,
  });
  const video = Object.assign(new EventTarget(), {
    paused: true,
    classList: new Set<string>(),
    play: vi.fn(async () => {
      video.paused = false;
      video.dispatchEvent(new Event("play"));
      video.dispatchEvent(new Event("playing"));
    }),
    pause: vi.fn(() => {
      video.paused = true;
      video.dispatchEvent(new Event("pause"));
    }),
  });
  Object.assign(video.classList, {
    remove: (value: string) => video.classList.delete(value),
  });
  const control = Object.assign(new EventTarget(), {
    hidden: false,
    title: "",
    firstElementChild: { textContent: "" },
    setAttribute: vi.fn(),
  });
  let onIntersection:
    | ((entries: Array<{ isIntersecting: boolean }>) => void)
    | undefined;
  const page = Object.assign(new EventTarget(), {
    hidden: false,
    querySelector: (selector: string) =>
      selector === ".portfolio-project-video" ? video : control,
  });
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", { matchMedia: () => preference });
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: NonNullable<typeof onIntersection>) {
        onIntersection = callback;
      }
      observe() {}
    },
  );
  initializeProjectVideo();

  return {
    video,
    control,
    preference,
    setPageHidden: (hidden: boolean) => {
      page.hidden = hidden;
      page.dispatchEvent(new Event("visibilitychange"));
    },
    intersect: (isIntersecting: boolean) =>
      onIntersection?.([{ isIntersecting }]),
  };
}

describe("project preview playback", () => {
  it("starts when visible and returns to the screenshot if the video fails", () => {
    const { video, control, intersect } = setup(false);
    intersect(false);
    expect(video.play).not.toHaveBeenCalled();
    intersect(true);
    expect(video.play).toHaveBeenCalledOnce();
    expect(video.classList.has("is-ready")).toBe(true);
    expect(control.title).toBe("Pause project preview");

    video.dispatchEvent(new Event("error"));
    expect(video.classList.has("is-ready")).toBe(false);
    expect(control.hidden).toBe(true);
  });

  it("pauses offscreen and only resumes on return if playback was not manually paused", () => {
    const { video, control, intersect } = setup(false);
    intersect(true);
    intersect(false);
    expect(video.paused).toBe(true);
    intersect(true);
    expect(video.play).toHaveBeenCalledTimes(2);

    control.dispatchEvent(new Event("click"));
    expect(video.paused).toBe(true);
    intersect(false);
    intersect(true);
    expect(video.play).toHaveBeenCalledTimes(2);

    control.dispatchEvent(new Event("click"));
    expect(video.play).toHaveBeenCalledTimes(3);
  });

  it("pauses in a background tab and preserves a manual pause on return", () => {
    const { video, control, intersect, setPageHidden } = setup(false);
    setPageHidden(true);
    intersect(true);
    expect(video.play).not.toHaveBeenCalled();

    setPageHidden(false);
    expect(video.play).toHaveBeenCalledOnce();
    setPageHidden(true);
    expect(video.paused).toBe(true);
    setPageHidden(false);
    expect(video.play).toHaveBeenCalledTimes(2);

    control.dispatchEvent(new Event("click"));
    setPageHidden(true);
    setPageHidden(false);
    expect(video.paused).toBe(true);
    expect(video.play).toHaveBeenCalledTimes(2);
  });

  it("requires explicit playback under reduced motion and honors a preference change", () => {
    const { video, control, intersect, preference } = setup(true);
    intersect(true);
    expect(video.play).not.toHaveBeenCalled();
    control.dispatchEvent(new Event("click"));
    expect(video.play).toHaveBeenCalledOnce();
    expect(control.title).toBe("Pause project preview");

    preference.matches = false;
    preference.dispatchEvent(new Event("change"));
    preference.matches = true;
    preference.dispatchEvent(new Event("change"));
    expect(video.pause).toHaveBeenCalledOnce();
    expect(video.classList.has("is-ready")).toBe(false);
    expect(control.title).toBe("Play project preview");
  });
});
