import { dialogOffset, isOutsideDialog } from "./model.ts";

export function initializeDialogs() {
  function openPortfolioDetail(id, trigger) {
    const dialog = document.getElementById(id);
    if (!(dialog instanceof HTMLDialogElement) || dialog.open) return;
    const origin = trigger?.closest(".portfolio-tile") ?? trigger;
    const bounds = origin?.getBoundingClientRect();

    dialog.style.setProperty(
      "--dialog-enter-x",
      `${bounds ? dialogOffset(bounds.left + bounds.width / 2, innerWidth) : 0}px`,
    );
    dialog.style.setProperty(
      "--dialog-enter-y",
      `${bounds ? dialogOffset(bounds.top + bounds.height / 2, innerHeight) : 14}px`,
    );
    dialog.showModal();
    dialog.scrollTop = 0;
  }
  let pressedBackdrop = null;
  document.addEventListener("pointerdown", (event) => {
    const dialog = event.target;
    pressedBackdrop =
      dialog instanceof Element &&
      dialog.matches("dialog.portfolio-detail") &&
      isOutsideDialog(dialog.getBoundingClientRect(), event)
        ? dialog
        : null;
  });
  document.addEventListener("click", (event) => {
    const trigger =
      event.target instanceof Element
        ? event.target.closest("[data-portfolio-open]")
        : null;
    if (trigger) openPortfolioDetail(trigger.dataset.portfolioOpen, trigger);
    if (
      pressedBackdrop === event.target &&
      isOutsideDialog(pressedBackdrop.getBoundingClientRect(), event)
    )
      pressedBackdrop.close();
    pressedBackdrop = null;
  });

  let openedHash = null;
  function openLinkedPortfolioDetail() {
    const hash = window.location.hash.slice(1);
    const id = hash === "today" ? "ai-activity" : hash;
    const dialog = document.getElementById(id);
    if (id !== openedHash && dialog?.matches("dialog.portfolio-detail")) {
      openedHash = id;
      openPortfolioDetail(id);
    }
  }
  window.addEventListener("hashchange", () => {
    openedHash = null;
    openLinkedPortfolioDetail();
  });
  return openLinkedPortfolioDetail;
}
