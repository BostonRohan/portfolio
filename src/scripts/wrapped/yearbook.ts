import type { SignaturePage } from "../../utils/yearbookSignature.ts";
import { signaturePreview, startSignaturePad } from "./signaturePad.ts";

const endpoint = "/api/wrapped/yearbook";

export function startYearbook(root: HTMLElement): void {
  const yearbook = root.querySelector<HTMLElement>("[data-yearbook]");
  const scene = yearbook?.closest<HTMLElement>("[data-story-slide]");
  if (!yearbook || !scene) return;

  const form = yearbook.querySelector<HTMLFormElement>("[data-yearbook-form]")!;
  const sign = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
  const status = yearbook.querySelector<HTMLElement>("[data-yearbook-status]")!;
  const gallery = yearbook.querySelector<HTMLElement>(
    "[data-yearbook-gallery]",
  )!;
  const galleryStatus = yearbook.querySelector<HTMLElement>(
    "[data-gallery-status]",
  )!;
  const more = yearbook.querySelector<HTMLButtonElement>(
    "[data-yearbook-more]",
  )!;
  const moreLabel = more.querySelector<HTMLElement>(
    "[data-yearbook-more-label]",
  )!;
  const pad = startSignaturePad(form);
  let next: number | null = null;

  form.hidden = false;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (sign.disabled) return;
    const signature = pad.read();
    if (!signature) {
      status.textContent = "Draw or type your signature first.";
      return;
    }

    sign.disabled = true;
    status.textContent = "Sending your signature…";
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(signature),
      });
      if (!response.ok) {
        const payload = await response.json();
        status.textContent = payload.error || "Couldn't send your signature.";
        return;
      }
      pad.clear();
      status.textContent =
        "Thanks for signing. Your signature is waiting for my approval.";
      status.tabIndex = -1;
      status.focus();
      form.hidden = true;
    } catch {
      status.textContent = "Couldn't send your signature. Try again.";
    } finally {
      sign.disabled = false;
    }
  });

  async function loadGallery(append = false): Promise<void> {
    if (more.disabled) return;
    more.disabled = true;
    galleryStatus.textContent = "Loading signatures…";
    try {
      const response = await fetch(
        `${endpoint}${append && next !== null ? `?before=${next}` : ""}`,
      );
      if (!response.ok) throw new Error("Gallery unavailable");
      const page: SignaturePage = await response.json();
      if (!append) gallery.replaceChildren();
      for (const { signature } of page.entries) {
        const item = document.createElement("li");
        item.append(signaturePreview(signature));
        gallery.append(item);
      }
      next = page.next;
      more.hidden = next === null;
      moreLabel.textContent = "More signatures";
      galleryStatus.textContent = gallery.childElementCount
        ? ""
        : "No approved signatures yet.";
    } catch {
      galleryStatus.textContent = "Couldn't load signatures.";
      more.hidden = false;
      moreLabel.textContent = "Try again";
    } finally {
      more.disabled = false;
    }
  }

  more.addEventListener("click", () => void loadGallery(next !== null));
  const observer = new MutationObserver(() => {
    if (!scene.hidden) void loadGallery();
  });
  observer.observe(scene, { attributes: true, attributeFilter: ["hidden"] });
  if (!scene.hidden) void loadGallery();
}
