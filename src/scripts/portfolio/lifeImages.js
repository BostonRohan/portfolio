import { sampleImageColor } from "./model.ts";

export function initializeLifeImages() {
  const lifeImages = document.querySelectorAll("[data-life-image] img");
  const fallbackColors = ["#526a9d", "#81566e", "#7a6548", "#3e7568"];

  function setLifeColor(media, red, green, blue) {
    const color = `rgb(${red}, ${green}, ${blue})`;
    media.style.setProperty("--life-color", color);
    media.style.setProperty(
      "--life-color-soft",
      `rgba(${red}, ${green}, ${blue}, .34)`,
    );
  }

  lifeImages.forEach((image, index) => {
    const media = image.closest("[data-life-image]");
    if (!media) return;

    const fallback = fallbackColors[index % fallbackColors.length];
    media.style.setProperty("--life-color", fallback);
    media.style.setProperty("--life-color-soft", `${fallback}55`);

    const extractLifeColor = () => {
      try {
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return;
        canvas.width = 24;
        canvas.height = 24;
        context.drawImage(image, 0, 0, 24, 24);
        const pixels = context.getImageData(0, 0, 24, 24).data;
        const color = sampleImageColor(pixels);
        if (color) setLifeColor(media, ...color);
      } catch {
        // The card keeps its calm fallback color if sampling fails.
      }
    };

    image.addEventListener("load", extractLifeColor, { once: true });
    if (image.complete && image.naturalWidth) extractLifeColor();
  });
}
