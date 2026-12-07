import { shouldRunMotion } from "./model.ts";

export function initializeProjectVideo() {
  const projectVideo = document.querySelector(".portfolio-project-video");
  const projectPlayback = document.querySelector("[data-project-playback]");
  if (projectVideo && projectPlayback) {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const play = () => projectVideo.play().catch(() => {});
    const syncPlayback = () => {
      const label = projectVideo.paused
        ? "Play project preview"
        : "Pause project preview";
      projectPlayback.setAttribute("aria-label", label);
      projectPlayback.title = label;
      projectPlayback.firstElementChild.textContent = projectVideo.paused
        ? "▶"
        : "Ⅱ";
    };
    projectPlayback.addEventListener("click", () => {
      if (projectVideo.paused) void play();
      else projectVideo.pause();
    });
    projectVideo.addEventListener("playing", () => {
      projectVideo.classList.add("is-ready");
    });
    projectVideo.addEventListener("error", () => {
      projectVideo.classList.remove("is-ready");
      projectPlayback.hidden = true;
    });
    projectVideo.addEventListener("play", syncPlayback);
    projectVideo.addEventListener("pause", syncPlayback);
    motion.addEventListener("change", () => {
      if (!motion.matches) return;
      projectVideo.pause();
      projectVideo.classList.remove("is-ready");
    });
    if (!motion.matches) {
      const observer = new IntersectionObserver(([entry]) => {
        if (
          !shouldRunMotion({
            reducedMotion: motion.matches,
            visible: entry.isIntersecting,
          })
        )
          return;
        void play();
        observer.disconnect();
      });
      observer.observe(projectVideo);
    }
  }
}
