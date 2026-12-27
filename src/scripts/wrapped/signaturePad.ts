import {
  DEFAULT_SIGNATURE_INK,
  MAX_SIGNATURE_POINTS,
  MAX_SIGNATURE_STROKES,
  SIGNATURE_HEIGHT,
  SIGNATURE_WIDTH,
  signatureInkColor,
  type Signature,
  type SignatureInk,
  type SignaturePoint,
} from "../../utils/yearbookSignature.ts";

export function paintSignature(
  canvas: HTMLCanvasElement,
  strokes: SignaturePoint[][],
  ink?: SignatureInk,
): void {
  const context = canvas.getContext("2d");
  if (!context) return;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = signatureInkColor(ink);
  context.fillStyle = context.strokeStyle;
  context.lineWidth = 5;
  context.lineCap = "round";
  context.lineJoin = "round";

  for (const stroke of strokes) {
    if (stroke.length === 0) continue;
    context.beginPath();
    context.moveTo(...stroke[0]);
    if (stroke.length === 1) {
      context.arc(...stroke[0], context.lineWidth / 2, 0, Math.PI * 2);
      context.fill();
    } else {
      for (const point of stroke.slice(1)) context.lineTo(...point);
      context.stroke();
    }
  }
}

export function signaturePreview(signature: Signature): HTMLElement {
  if (signature.kind === "typed") {
    const text = document.createElement("span");
    text.className = "yearbook-ink";
    text.style.setProperty("--signature-ink", signatureInkColor(signature.ink));
    text.textContent = signature.text;
    return text;
  }

  const canvas = document.createElement("canvas");
  canvas.width = SIGNATURE_WIDTH;
  canvas.height = SIGNATURE_HEIGHT;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Handwritten signature");
  paintSignature(canvas, signature.strokes, signature.ink);
  return canvas;
}

export function startSignaturePad(form: HTMLFormElement): {
  read: () => Signature | null;
  clear: () => void;
} {
  const canvas = form.querySelector<HTMLCanvasElement>(
    "[data-signature-canvas]",
  )!;
  const typed = form.querySelector<HTMLElement>("[data-signature-typed]")!;
  const input = form.querySelector<HTMLInputElement>("[data-signature-input]")!;
  const mode = form.querySelector<HTMLButtonElement>("[data-signature-mode]")!;
  const clearButton = form.querySelector<HTMLButtonElement>(
    "[data-signature-clear]",
  )!;
  const modeLabel = mode.querySelector<HTMLElement>(
    "[data-signature-mode-label]",
  )!;
  let ink: SignatureInk = DEFAULT_SIGNATURE_INK;
  let strokes: SignaturePoint[][] = [];
  let points = 0;
  let pointer: number | null = null;

  function pointAt(event: PointerEvent): SignaturePoint {
    const box = canvas.getBoundingClientRect();
    return [
      Math.round(
        Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) *
          canvas.width,
      ),
      Math.round(
        Math.max(0, Math.min(1, (event.clientY - box.top) / box.height)) *
          canvas.height,
      ),
    ];
  }

  function clear(): void {
    if (pointer !== null && canvas.hasPointerCapture(pointer))
      canvas.releasePointerCapture(pointer);
    pointer = null;
    strokes = [];
    points = 0;
    input.value = "";
    paintSignature(canvas, strokes, ink);
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (
      event.button !== 0 ||
      pointer !== null ||
      strokes.length >= MAX_SIGNATURE_STROKES ||
      points >= MAX_SIGNATURE_POINTS
    )
      return;
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
    strokes.push([pointAt(event)]);
    points++;
    paintSignature(canvas, strokes, ink);
  });

  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerId !== pointer || points >= MAX_SIGNATURE_POINTS) return;
    const stroke = strokes.at(-1)!;
    const point = pointAt(event);
    const last = stroke.at(-1)!;
    if (Math.abs(last[0] - point[0]) + Math.abs(last[1] - point[1]) < 3) return;
    stroke.push(point);
    points++;
    paintSignature(canvas, strokes, ink);
  });

  canvas.addEventListener("lostpointercapture", () => {
    pointer = null;
  });

  mode.addEventListener("click", () => {
    const draw = !typed.hidden;
    typed.hidden = draw;
    canvas.hidden = !draw;
    modeLabel.textContent = draw ? "Type instead" : "Draw instead";
    if (!draw) input.focus();
  });

  function setInk(choice: HTMLInputElement): void {
    if (!choice.checked) return;
    ink = choice.value as SignatureInk;
    form.style.setProperty("--signature-ink", signatureInkColor(ink));
    paintSignature(canvas, strokes, ink);
  }

  for (const choice of form.querySelectorAll<HTMLInputElement>(
    "[data-signature-ink]",
  )) {
    choice.addEventListener("change", () => setInk(choice));
    setInk(choice);
  }

  clearButton.addEventListener("click", clear);

  return {
    read: () => {
      if (!typed.hidden) {
        const text = input.value.trim();
        return text ? { kind: "typed", text, ink } : null;
      }
      const hasStroke = strokes.some((stroke) =>
        stroke.some(([x, y]) => x !== stroke[0][0] || y !== stroke[0][1]),
      );
      return hasStroke ? { kind: "drawn", strokes, ink } : null;
    },
    clear,
  };
}
