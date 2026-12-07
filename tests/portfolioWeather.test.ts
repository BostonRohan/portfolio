import { describe, expect, it, vi } from "vitest";
import { initializeWeatherMotion } from "../src/scripts/portfolio/weatherMotion.js";

describe("weather animation controls", () => {
  it("pauses and resumes the loaded card and hides the control under reduced motion", () => {
    const attributes = new Set<string>();
    const card = {
      hasAttribute: (name: string) => attributes.has(name),
      toggleAttribute: (name: string) => {
        if (!attributes.delete(name)) attributes.add(name);
      },
    };
    const control = Object.assign(new EventTarget(), {
      dataset: {},
      hidden: true,
      title: "",
      firstElementChild: { textContent: "" },
      setAttribute: vi.fn(),
      closest: () => card,
    });
    const preference = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal("document", { querySelector: () => control });
    vi.stubGlobal("window", { matchMedia: () => preference });

    initializeWeatherMotion();
    initializeWeatherMotion();
    expect(control.hidden).toBe(false);
    control.dispatchEvent(new Event("click"));
    expect(attributes.has("data-weather-paused")).toBe(true);
    expect(control.title).toBe("Resume weather animation");
    control.dispatchEvent(new Event("click"));
    expect(attributes.has("data-weather-paused")).toBe(false);
    expect(control.title).toBe("Pause weather animation");

    preference.matches = true;
    preference.dispatchEvent(new Event("change"));
    expect(control.hidden).toBe(true);
  });
});
