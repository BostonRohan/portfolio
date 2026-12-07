import { initializeAiCard } from "./aiActivity.js";
import { initializeDeferredFallbacks } from "./deferredFallbacks.ts";
import { initializeDialogs } from "./dialogs.js";
import { initializeLifeImages } from "./lifeImages.js";
import { initializeLiveActivity } from "./liveActivity.js";
import { initializeProjectVideo } from "./projectVideo.js";
import { initializeWeatherMotion } from "./weatherMotion.js";

document.addEventListener("click", (event) => {
  if (event.target instanceof Element) {
    event.target.closest(".portfolio-ring-track")?.focus();
  }
});

initializeProjectVideo();
initializeLifeImages();

const openLinkedDialog = initializeDialogs();
const initializeListening = initializeLiveActivity();

function initializeIslandContent() {
  initializeAiCard();
  initializeWeatherMotion();
  openLinkedDialog();
  initializeListening();
}

const grid = document.querySelector(".portfolio-grid");
if (grid) {
  new MutationObserver(initializeIslandContent).observe(grid, {
    childList: true,
  });
  initializeIslandContent();
  initializeDeferredFallbacks(grid);
}
