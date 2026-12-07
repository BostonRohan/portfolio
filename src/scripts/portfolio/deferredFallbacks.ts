export function initializeDeferredFallbacks(grid: Element): void {
  setTimeout(() => {
    grid.querySelectorAll("[data-deferred-status]").forEach((status) => {
      status.textContent = "Temporarily unavailable";
      status.closest('[aria-busy="true"]')?.removeAttribute("aria-busy");
    });
  }, 8_000);
}
