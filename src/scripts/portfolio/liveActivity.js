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
  function renderListening(mode, label) {
    document.querySelectorAll("[data-listening-mode]").forEach((element) => {
      if (element.tagName === "SPAN") element.hidden = !mode;
      element.textContent =
        mode || (element.tagName === "H3" ? "Recent activity" : "");
    });
    document.querySelectorAll("[data-live-listening]").forEach((element) => {
      if (element.textContent !== label) element.textContent = label;
      element.title = label;
    });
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
      renderListening(next.mode, next.label);
    } catch {
      const fallback = listeningState(null, lastHeard);
      renderListening(fallback.mode, fallback.label);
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
    listeningInitialized = true;
    if (!document.hidden) void refreshListening();
  }
  initializeListening();
  refreshLiveActivity();
  window.setInterval(refreshLiveActivity, 60_000);
  document.addEventListener("visibilitychange", refreshLiveActivity);
  return initializeListening;
}
