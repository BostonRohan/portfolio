import { listeningState } from "./model.ts";

export function initializeLiveActivity() {
  const livePresence = document.querySelector("[data-live-presence]");
  const livePresenceText = document.querySelector("[data-live-presence-text]");
  let isPresenceLoading = false;
  let isListeningLoading = false;

  async function refreshPresence() {
    if (!livePresence || !livePresenceText || isPresenceLoading) return;
    isPresenceLoading = true;
    try {
      const response = await fetch("/api/presence");
      if (!response.ok)
        throw new Error(`Presence request failed: ${response.status}`);
      const data = await response.json();
      const statusText = data.statusText || "unavailable";
      livePresence.dataset.status = data.status || "unknown";
      livePresence.title = statusText;
      if (livePresenceText.textContent !== statusText) {
        livePresenceText.textContent = statusText;
      }
    } catch {
      livePresence.dataset.status = "unknown";
      livePresence.title = "unavailable";
      if (livePresenceText.textContent !== "unavailable") {
        livePresenceText.textContent = "unavailable";
      }
    } finally {
      isPresenceLoading = false;
    }
  }

  let lastHeard = "";
  let listeningInitialized = false;
  function renderListening({ mode, label, track }, latestTrack) {
    document.querySelectorAll("[data-listening-mode]").forEach((element) => {
      if (element.tagName === "SPAN") element.hidden = !mode;
      element.textContent =
        mode || (element.tagName === "H3" ? "Recent activity" : "");
    });
    document.querySelectorAll("[data-live-listening]").forEach((element) => {
      if (element.textContent !== label) element.textContent = label;
      element.title = label;
    });

    const featureMode = document.querySelector("[data-listening-feature-mode]");
    const title = document.querySelector("[data-listening-feature-title]");
    const credit = document.querySelector("[data-listening-feature-credit]");
    const artwork = document.querySelector("[data-listening-art]");
    if (!featureMode || !title || !credit || !artwork) return;

    featureMode.hidden = !mode;
    if (featureMode.textContent.trim() !== mode) featureMode.textContent = mode;
    if (!latestTrack && track) return;

    const nextTitle = latestTrack?.name || label;
    const nextCredit = [latestTrack?.artist, latestTrack?.album]
      .filter(Boolean)
      .join(" · ");
    const nextArt = latestTrack?.image
      ? `/api/media-image?url=${encodeURIComponent(latestTrack.image)}`
      : null;
    if (title.textContent.trim() !== nextTitle) title.textContent = nextTitle;
    if (credit.textContent.trim() !== nextCredit)
      credit.textContent = nextCredit;
    credit.hidden = !nextCredit;
    if (nextArt !== artwork.getAttribute("src")) {
      artwork.hidden = !nextArt;
      if (nextArt) artwork.setAttribute("src", nextArt);
      else artwork.removeAttribute("src");
    }
  }

  async function refreshListening() {
    if (!listeningInitialized || isListeningLoading) return;
    isListeningLoading = true;
    try {
      const response = await fetch("/api/now-playing");
      if (!response.ok)
        throw new Error(`Now-playing request failed: ${response.status}`);
      const data = await response.json();
      if (data.error) throw new Error("Listening history unavailable");
      const next = listeningState(data);
      lastHeard = next.track;
      renderListening(next, data.track || data.lastPlayed);
    } catch {
      const fallback = listeningState(null, lastHeard);
      renderListening(fallback);
    } finally {
      isListeningLoading = false;
    }
  }

  function refreshLiveActivity() {
    if (document.hidden) return;
    void refreshPresence();
    void refreshListening();
  }
  function initializeListening() {
    if (listeningInitialized) return;
    const initial = document.querySelector(
      ".portfolio-music [data-live-listening]",
    );
    if (!initial) return;
    const mode = document.querySelector(
      ".portfolio-music [data-listening-mode]",
    );
    lastHeard = mode?.textContent.trim() ? initial.textContent.trim() : "";
    const artwork = document.querySelector("[data-listening-art]");
    if (artwork) {
      artwork.addEventListener("error", () => {
        artwork.hidden = true;
      });
      if (artwork.complete && !artwork.naturalWidth) artwork.hidden = true;
    }
    listeningInitialized = true;
    if (!document.hidden) void refreshListening();
  }
  initializeListening();
  refreshLiveActivity();
  window.setInterval(refreshLiveActivity, 60_000);
  document.addEventListener("visibilitychange", refreshLiveActivity);
  return initializeListening;
}
