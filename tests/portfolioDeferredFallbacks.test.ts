import { describe, expect, it, vi } from "vitest";
import { initializeDeferredFallbacks } from "../src/scripts/portfolio/deferredFallbacks.ts";

describe("deferred homepage cards", () => {
  it("only times out placeholders still present after eight seconds", () => {
    const slowCard = { removeAttribute: vi.fn() };
    const fastCard = { removeAttribute: vi.fn() };
    const slowStatus = {
      textContent: "Checking workout and rings…",
      closest: () => slowCard,
    };
    const fastStatus = {
      textContent: "Checking weather…",
      closest: () => fastCard,
    };
    const statuses = [slowStatus, fastStatus];
    const grid = { querySelectorAll: () => statuses } as unknown as Element;

    vi.useFakeTimers();
    try {
      initializeDeferredFallbacks(grid);
      vi.advanceTimersByTime(7_999);
      expect(slowStatus.textContent).toBe("Checking workout and rings…");
      expect(slowCard.removeAttribute).not.toHaveBeenCalled();

      statuses.pop();
      vi.advanceTimersByTime(1);
      expect(slowStatus.textContent).toBe("Temporarily unavailable");
      expect(slowCard.removeAttribute).toHaveBeenCalledWith("aria-busy");
      expect(fastStatus.textContent).toBe("Checking weather…");
      expect(fastCard.removeAttribute).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
