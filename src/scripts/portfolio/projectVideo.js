import { shouldRunMotion } from "./model.ts";

export function initializeProjectVideo() {
  const projectVideo = document.querySelector(".portfolio-project-video");
  const projectPlayback = document.querySelector("[data-project-playback]");
  if (!projectVideo || !projectPlayback) return;

  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let isVisible = false;
  let playbackPreference = "auto";

  function syncPlayback() {
    const shouldPlay =
      !projectPlayback.hidden &&
      shouldRunMotion({
        reducedMotion: motion.matches && playbackPreference !== "play",
        visible: isVisible && !document.hidden,
        paused: playbackPreference === "pause",
      });
    if (shouldPlay && projectVideo.paused) {
      void projectVideo.play().catch(() => {});
    } else if (!shouldPlay && !projectVideo.paused) {
      projectVideo.pause();
    }
  }

  function updateControl() {
    const label = projectVideo.paused
      ? "Play project preview"
      : "Pause project preview";
    projectPlayback.setAttribute("aria-label", label);
    projectPlayback.title = label;
    projectPlayback.firstElementChild.textContent = projectVideo.paused
      ? "▶"
      : "Ⅱ";
  }

  projectPlayback.addEventListener("click", () => {
    playbackPreference = projectVideo.paused ? "play" : "pause";
    syncPlayback();
  });
  projectVideo.addEventListener("playing", () => {
    projectVideo.classList.add("is-ready");
  });
  projectVideo.addEventListener("error", () => {
    projectVideo.classList.remove("is-ready");
    projectPlayback.hidden = true;
    syncPlayback();
  });
  projectVideo.addEventListener("play", updateControl);
  projectVideo.addEventListener("pause", updateControl);
  motion.addEventListener("change", () => {
    if (motion.matches) {
      if (playbackPreference === "play") playbackPreference = "auto";
      projectVideo.classList.remove("is-ready");
    }
    syncPlayback();
  });

  document.addEventListener("visibilitychange", syncPlayback);

  new IntersectionObserver(([entry]) => {
    isVisible = entry.isIntersecting;
    syncPlayback();
  }).observe(projectVideo);
}
