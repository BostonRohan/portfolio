export function initializeWeatherMotion() {
  const playback = document.querySelector("[data-weather-playback]");
  if (!playback || playback.dataset.initialized) return;
  const card = playback.closest("[data-weather]");
  if (!card) return;

  playback.dataset.initialized = "true";
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function updateControl() {
    const paused = card.hasAttribute("data-weather-paused");
    const label = paused
      ? "Resume weather animation"
      : "Pause weather animation";
    playback.hidden = motion.matches;
    playback.setAttribute("aria-label", label);
    playback.title = label;
    playback.firstElementChild.textContent = paused ? "▶" : "Ⅱ";
  }

  playback.addEventListener("click", () => {
    card.toggleAttribute("data-weather-paused");
    updateControl();
  });
  motion.addEventListener("change", updateControl);
  updateControl();
}
