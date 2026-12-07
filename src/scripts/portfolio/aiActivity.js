import {
  activityTourFrame,
  calendarStep,
  cameraOffset,
  chooseActivityDay,
  nextActivityIndex,
  shouldRunMotion,
} from "./model.ts";

export function initializeAiCard() {
  const aiCanvas = document.querySelector(".portfolio-ai-scroll");
  const aiPlayback = document.querySelector("[data-ai-playback]");
  if (aiCanvas && aiPlayback && !aiCanvas.dataset.initialized) {
    aiCanvas.dataset.initialized = "true";
    const tooltip = aiCanvas.parentElement.querySelector(
      ".portfolio-ai-tooltip",
    );
    const days = [...aiCanvas.querySelectorAll("[data-ai-day]")];
    let activeDay = -1;
    function showAiDay(day) {
      tooltip.textContent = day?.dataset.aiDay ?? "";
      tooltip.hidden = !day;
      aiCanvas.setAttribute(
        "aria-label",
        day
          ? `12-week AI activity grid, ${day.dataset.aiDay}`
          : "Scrollable 12-week AI activity grid",
      );
    }
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const grid = aiCanvas.querySelector(".index-ai-grid");
    const activeDays = days.filter((day) => Number(day.dataset.level) > 0);
    const tourDays = activeDays.length > 1 ? activeDays : days;
    let frame = 0;
    let cycleStart = 0;
    let selectedDay = null;
    let previousDay = null;
    let overviewDay = null;
    let isVisible = false;
    let isPaused = false;
    let isShowingDetails = false;
    const observer = new IntersectionObserver(([entry]) => {
      isVisible = entry.isIntersecting;
      syncAiMotion();
    });
    observer.observe(aiCanvas);

    function clearTour() {
      selectedDay?.classList.remove("is-in-focus");
      selectedDay = null;
      grid.style.removeProperty("transform");
      if (isShowingDetails) {
        tooltip.hidden = true;
        isShowingDetails = false;
      }
    }

    function tourAiGrid(time) {
      frame = window.requestAnimationFrame(tourAiGrid);
      if (
        drag ||
        document.hidden ||
        aiCanvas.matches(":hover, :focus-within")
      ) {
        clearTour();
        cycleStart = 0;
        return;
      }

      if (!selectedDay) {
        overviewDay = previousDay;
        selectedDay = chooseActivityDay(tourDays, previousDay);
        previousDay = selectedDay;
        cycleStart = time;
      }

      const elapsed = time - cycleStart;
      const { scale, progress, showDetails } = activityTourFrame(elapsed);
      const anchor =
        elapsed < 1650 ? (overviewDay ?? selectedDay) : selectedDay;
      const center = (element, axis) =>
        axis === "x"
          ? element.offsetLeft + element.offsetWidth / 2
          : element.offsetTop + element.offsetHeight / 2;
      const x =
        aiCanvas.scrollLeft +
        cameraOffset(
          aiCanvas.clientWidth,
          grid.offsetWidth,
          center(anchor, "x"),
          center(selectedDay, "x"),
          scale,
          progress,
        );
      const y =
        aiCanvas.scrollTop +
        cameraOffset(
          aiCanvas.clientHeight,
          grid.offsetHeight,
          center(anchor, "y"),
          center(selectedDay, "y"),
          scale,
          progress,
        );
      grid.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;

      if (showDetails !== isShowingDetails) {
        isShowingDetails = showDetails;
        selectedDay.classList.toggle("is-in-focus", showDetails);
        tooltip.textContent = showDetails ? selectedDay.dataset.aiDay : "";
        tooltip.hidden = !showDetails;
      }
      if (elapsed >= 5000) selectedDay = null;
    }

    function syncAiMotion() {
      window.cancelAnimationFrame(frame);
      clearTour();
      if (
        shouldRunMotion({
          reducedMotion: reducedMotion.matches,
          visible: isVisible && !document.hidden,
          paused: isPaused,
        }) &&
        tourDays.length > 1
      ) {
        frame = window.requestAnimationFrame(tourAiGrid);
      }
    }
    document.addEventListener("visibilitychange", syncAiMotion);
    function updateAiPlayback() {
      aiPlayback.hidden = reducedMotion.matches || tourDays.length < 2;
      const label = isPaused
        ? "Resume AI activity animation"
        : "Pause AI activity animation";
      aiPlayback.setAttribute("aria-label", label);
      aiPlayback.title = label;
      aiPlayback.firstElementChild.textContent = isPaused ? "▶" : "Ⅱ";
    }
    aiPlayback.addEventListener("click", () => {
      isPaused = !isPaused;
      updateAiPlayback();
      if (isPaused) window.cancelAnimationFrame(frame);
      else syncAiMotion();
    });
    aiCanvas.addEventListener("pointerenter", () => {
      if (isPaused) clearTour();
    });
    aiCanvas.addEventListener("focus", () => {
      if (isPaused) clearTour();
    });
    reducedMotion.addEventListener("change", () => {
      updateAiPlayback();
      syncAiMotion();
    });
    updateAiPlayback();
    syncAiMotion();

    aiCanvas.addEventListener("pointerover", (event) => {
      if (!drag) showAiDay(event.target.closest("[data-ai-day]"));
    });
    aiCanvas.addEventListener("pointerleave", () => showAiDay(null));
    aiCanvas.addEventListener("blur", () => showAiDay(null));
    aiCanvas.addEventListener("keydown", (event) => {
      const step = calendarStep(event.key);
      if (!step || !days.length) return;
      event.preventDefault();
      activeDay = nextActivityIndex(activeDay, step, days.length);
      days[activeDay].scrollIntoView({
        block: "nearest",
        inline: "nearest",
      });
      showAiDay(days[activeDay]);
    });
    let drag = null;
    aiCanvas.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "touch" || event.button !== 0) return;
      showAiDay(null);
      drag = {
        pointer: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        left: aiCanvas.scrollLeft,
        top: aiCanvas.scrollTop,
      };
      aiCanvas.setPointerCapture(event.pointerId);
    });
    aiCanvas.addEventListener("pointermove", (event) => {
      if (drag?.pointer !== event.pointerId) return;
      aiCanvas.scrollLeft = drag.left + drag.x - event.clientX;
      aiCanvas.scrollTop = drag.top + drag.y - event.clientY;
    });
    aiCanvas.addEventListener("lostpointercapture", () => {
      drag = null;
    });
  }

  const aiCalendar = document.querySelector("[data-ai-calendar]");
  const aiDayDetail = document.querySelector("[data-ai-day-detail]");
  if (aiCalendar && aiDayDetail && !aiCalendar.dataset.initialized) {
    aiCalendar.dataset.initialized = "true";
    const days = [...aiCalendar.querySelectorAll("[data-ai-calendar-day]")];
    let selected = days.find((day) => day.tabIndex === 0);
    const date = aiDayDetail.querySelector("[data-ai-detail-date]");
    const counts = aiDayDetail.querySelector("[data-ai-detail-count]");
    function selectDay(day) {
      selected.tabIndex = -1;
      selected.setAttribute("aria-pressed", "false");
      selected = day;
      day.tabIndex = 0;
      day.setAttribute("aria-pressed", "true");
      date.textContent = day.dataset.date;
      const { sessions, calls } = day.dataset;
      counts.textContent =
        sessions === undefined
          ? "No data for this day"
          : `${sessions} ${sessions === "1" ? "session" : "sessions"} · ${calls} tool calls`;
    }
    aiCalendar.addEventListener("click", (event) => {
      const day = event.target.closest("[data-ai-calendar-day]");
      if (day) selectDay(day);
    });
    aiCalendar.addEventListener("keydown", (event) => {
      const step = calendarStep(event.key);
      if (!step) return;
      event.preventDefault();
      const index = nextActivityIndex(
        days.indexOf(selected),
        step,
        days.length,
      );
      selectDay(days[index]);
      days[index].focus();
    });
  }
}
