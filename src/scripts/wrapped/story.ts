import { chapterHref, chapters } from "./chapters.ts";
import { startYearbook } from "./yearbook.ts";

const SOUNDTRACK_CHAPTERS = new Set(["music", "music-artists", "music-tracks"]);

function startStory(root: HTMLElement): void {
  const stage = root.querySelector<HTMLElement>("[data-story-stage]")!;
  const slides = [...stage.querySelectorAll<HTMLElement>("[data-story-slide]")];
  const jumps = [
    ...root.querySelectorAll<HTMLAnchorElement>("[data-story-jump]"),
  ];
  const previous = root.querySelector<HTMLAnchorElement>("[data-story-prev]")!;
  const next = root.querySelector<HTMLAnchorElement>("[data-story-next]")!;
  const nextLabel = next.querySelector("span")!;
  const count = root.querySelector<HTMLElement>("[data-story-count]")!;
  const name = root.querySelector<HTMLElement>("[data-story-name]")!;
  const audio = root.querySelector<HTMLAudioElement>("[data-music-audio]");
  const audioToggle = root.querySelector<HTMLButtonElement>(
    "[data-music-audio-toggle]",
  );
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let current = Number(root.dataset.initialIndex);
  let leaving: HTMLElement | undefined;
  let exitAnimation: Animation | undefined;
  let touchStart: Touch | undefined;

  function locationIndex(): number {
    const slug =
      location.hash.slice(1) ||
      location.pathname.split("/").filter(Boolean).at(-1);
    const index = chapters.findIndex((chapter) => chapter.slug === slug);
    if (index !== -1) return index;
    if (slug === "moments") return chapters.length - 1;
    if (slug === "end") return chapters.length - 1;
    return 0;
  }

  function show(index: number, recordHistory = true): void {
    if (index === current || !slides[index]) return;

    exitAnimation?.cancel();
    if (leaving) {
      leaving.hidden = true;
      delete leaving.dataset.leaving;
    }

    const outgoing = slides[current];
    const incoming = slides[index];
    const forward = index > current;
    if (outgoing.contains(document.activeElement))
      next.focus({ preventScroll: true });
    outgoing.classList.remove("is-active");
    outgoing.inert = true;
    if (reducedMotion.matches || !outgoing.animate) {
      outgoing.hidden = true;
    } else {
      leaving = outgoing;
      outgoing.dataset.leaving = "";
      exitAnimation = outgoing.animate(
        [
          { transform: "translateX(0)" },
          { transform: `translateX(${forward ? "-12%" : "12%"})` },
        ],
        {
          duration: 560,
          easing: "cubic-bezier(.22,.7,.2,1)",
          fill: "forwards",
        },
      );
      exitAnimation.onfinish = () => {
        outgoing.hidden = true;
        delete outgoing.dataset.leaving;
        exitAnimation?.cancel();
        exitAnimation = undefined;
        leaving = undefined;
      };
    }

    incoming.hidden = false;
    const tripPhoto =
      incoming.querySelector<HTMLImageElement>("[data-trip-photo]");
    if (tripPhoto) tripPhoto.loading = "eager";
    incoming.inert = false;
    incoming.scrollTop = 0;
    incoming.dataset.direction = forward ? "forward" : "back";
    incoming.classList.add("is-active");
    current = index;
    updateControls();
    if (recordHistory) history.pushState(null, "", chapterHref(current));
  }

  function updateControls(): void {
    const last = current === slides.length - 1;
    next.href = chapterHref(last ? 0 : current + 1);
    nextLabel.textContent = last ? "Replay" : current === 0 ? "Start" : "Next";
    if (current === 0) {
      if (document.activeElement === previous) next.focus();
      previous.removeAttribute("href");
      previous.setAttribute("aria-disabled", "true");
    } else {
      previous.href = chapterHref(current - 1);
      previous.removeAttribute("aria-disabled");
    }
    count.textContent = String(current + 1).padStart(2, "0");
    name.textContent = chapters[current].title;
    const canPlaySoundtrack = SOUNDTRACK_CHAPTERS.has(chapters[current].slug);
    if (audioToggle) {
      if (!canPlaySoundtrack && document.activeElement === audioToggle)
        next.focus({ preventScroll: true });
      audioToggle.hidden = !canPlaySoundtrack;
    }
    if (audio && !canPlaySoundtrack) {
      audio.pause();
      if (audio.currentTime !== 0) audio.currentTime = 0;
    }
    jumps.forEach((jump, index) => {
      if (index === current) jump.setAttribute("aria-current", "step");
      else jump.removeAttribute("aria-current");
      jump.toggleAttribute("data-complete", index < current);
    });
  }

  function handleLink(link: HTMLAnchorElement, getIndex: () => number): void {
    link.addEventListener("click", (event) => {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0
      )
        return;
      event.preventDefault();
      show(getIndex());
    });
  }

  handleLink(previous, () => current - 1);
  handleLink(next, () => (current === slides.length - 1 ? 0 : current + 1));
  jumps.forEach((jump, index) => handleLink(jump, () => index));

  document.addEventListener("keydown", (event) => {
    if (
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    if (
      event.target instanceof HTMLElement &&
      (event.target.isContentEditable ||
        event.target.closest("input, textarea, select"))
    )
      return;
    const destinations: Record<string, number> = {
      ArrowRight: current + 1,
      ArrowLeft: current - 1,
      Home: 0,
      End: slides.length - 1,
    };
    const destination = destinations[event.key];
    if (typeof destination !== "number") return;
    event.preventDefault();
    show(destination);
  });

  stage.addEventListener(
    "touchstart",
    (event) => {
      const isFormField =
        event.target instanceof Element &&
        event.target.closest(
          "input, textarea, canvas, [data-screening-picker]",
        );
      touchStart =
        event.touches.length === 1 && !isFormField
          ? event.touches[0]
          : undefined;
    },
    { passive: true },
  );
  stage.addEventListener("touchcancel", () => {
    touchStart = undefined;
  });
  stage.addEventListener(
    "touchend",
    (event) => {
      const start = touchStart;
      touchStart = undefined;
      const end = event.changedTouches[0];
      if (!start || !end || start.identifier !== end.identifier) return;
      const horizontal = end.clientX - start.clientX;
      const vertical = end.clientY - start.clientY;
      if (
        Math.abs(horizontal) < 55 ||
        Math.abs(horizontal) < 1.5 * Math.abs(vertical)
      )
        return;
      show(current + (horizontal < 0 ? 1 : -1));
    },
    { passive: true },
  );

  function restoreLocation(): void {
    show(locationIndex(), false);
    if (location.hash) history.replaceState(null, "", chapterHref(current));
  }

  window.addEventListener("popstate", restoreLocation);
  window.addEventListener("hashchange", restoreLocation);
  restoreLocation();
  updateControls();
}

function startMusicQuiz(root: HTMLElement): void {
  const quiz = root.querySelector<HTMLElement>("[data-music-quiz]");
  const prompt = quiz?.querySelector<HTMLElement>("[data-music-prompt]");
  const result = quiz?.querySelector<HTMLElement>("[data-music-result]");
  const feedback = quiz?.querySelector<HTMLElement>("[data-music-feedback]");
  const artist = quiz?.querySelector<HTMLElement>("[data-music-artist]");
  const answer = quiz?.dataset.answer;
  if (!quiz || !prompt || !result || !feedback || !artist || !answer) return;

  const audio = root.querySelector<HTMLAudioElement>("[data-music-audio]");
  const audioToggle = root.querySelector<HTMLButtonElement>(
    "[data-music-audio-toggle]",
  );
  let hasPlayed = false;

  function updateAudioToggle(): void {
    if (!audio || !audioToggle) return;
    const isPlaying = !audio.paused;
    hasPlayed ||= isPlaying;
    audioToggle.toggleAttribute("data-playing", isPlaying);
    audioToggle.setAttribute(
      "aria-label",
      isPlaying ? "Pause background music" : "Play background music",
    );
  }

  if (audio && audioToggle) {
    audio.addEventListener("play", updateAudioToggle);
    audio.addEventListener("pause", updateAudioToggle);
    audioToggle.addEventListener("click", () => {
      if (audio.paused) void audio.play().catch(updateAudioToggle);
      else audio.pause();
    });
  }

  quiz
    .querySelectorAll<HTMLButtonElement>("[data-music-choice]")
    .forEach((choice) => {
      choice.addEventListener("click", () => {
        feedback.textContent =
          choice.dataset.musicChoice === answer
            ? "You got it."
            : `You picked ${choice.textContent?.trim()}.`;
        quiz.setAttribute("data-revealed", "");
        prompt.hidden = true;
        result.hidden = false;
        if (audio && !hasPlayed) void audio.play().catch(updateAudioToggle);
        artist.focus();
      });
    });
}

function startScreeningRoom(root: HTMLElement): void {
  const room = root.querySelector<HTMLElement>("[data-screening-room]");
  if (!room) return;

  const features = room.querySelectorAll<HTMLElement>(
    "[data-screening-feature]",
  );
  const choices = room.querySelectorAll<HTMLButtonElement>(
    "[data-screening-choice]",
  );
  let selected = 0;
  choices.forEach((button, index) => {
    button.addEventListener("click", () => {
      if (selected === index) return;
      features[selected].hidden = true;
      choices[selected].setAttribute("aria-pressed", "false");
      features[index].hidden = false;
      button.setAttribute("aria-pressed", "true");
      selected = index;
    });
  });
}

function startTripScene(root: HTMLElement): void {
  const scene = root.querySelector<HTMLElement>("[data-trip-scene]");
  const departure = scene?.querySelector<HTMLElement>("[data-trip-departure]");
  const arrival = scene?.querySelector<HTMLElement>("[data-trip-arrival]");
  const stop = scene?.querySelector<HTMLElement>("[data-trip-stop]");
  const place = scene?.querySelector<HTMLElement>("[data-trip-place]");
  const photo = scene?.querySelector<HTMLImageElement>("[data-trip-photo]");
  const open = scene?.querySelector<HTMLButtonElement>("[data-trip-open]");
  const close = scene?.querySelector<HTMLButtonElement>("[data-trip-close]");
  if (
    !scene ||
    !departure ||
    !arrival ||
    !stop ||
    !place ||
    !photo ||
    !open ||
    !close
  )
    return;

  if (!scene.hidden) photo.loading = "eager";

  open.addEventListener("click", () => {
    const frame = scene.getBoundingClientRect();
    const destination = stop.getBoundingClientRect();
    const x = destination.left + destination.width / 2 - frame.left;
    const y = destination.top + destination.height / 2 - frame.top;
    const radius = Math.hypot(
      Math.max(x, frame.width - x),
      Math.max(y, frame.height - y),
    );
    scene.style.setProperty("--trip-radius", `${Math.ceil(radius)}px`);
    scene.style.setProperty("--trip-origin-x", `${x}px`);
    scene.style.setProperty("--trip-origin-y", `${y}px`);
    photo.loading = "eager";
    arrival.hidden = false;
    departure.inert = true;
    open.setAttribute("aria-expanded", "true");
    scene.setAttribute("data-arrived", "");
    place.focus({ preventScroll: true });
  });

  close.addEventListener("click", () => {
    scene.removeAttribute("data-arrived");
    arrival.hidden = true;
    departure.inert = false;
    open.setAttribute("aria-expanded", "false");
    open.focus({ preventScroll: true });
  });
}

const root = document.querySelector<HTMLElement>("[data-wrapped-story]");
if (root) {
  startStory(root);
  startMusicQuiz(root);
  startTripScene(root);
  startScreeningRoom(root);
  startYearbook(root);
}
