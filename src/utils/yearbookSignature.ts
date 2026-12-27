export const YEARBOOK_YEAR = 2026;
export const SIGNATURE_WIDTH = 1000;
export const SIGNATURE_HEIGHT = 300;
export const MAX_SIGNATURE_STROKES = 24;
export const MAX_SIGNATURE_POINTS = 700;
export const MAX_TYPED_SIGNATURE_LENGTH = 40;

export const SIGNATURE_INKS = [
  { id: "lavender", label: "Lavender", color: "#e9daff" },
  { id: "blue", label: "Blue", color: "#a7b8ff" },
  { id: "coral", label: "Coral", color: "#f3aa95" },
  { id: "mint", label: "Mint", color: "#a9d5c2" },
  { id: "ivory", label: "Ivory", color: "#f2eadc" },
] as const;

export type SignatureInk = (typeof SIGNATURE_INKS)[number]["id"];
export const DEFAULT_SIGNATURE_INK = SIGNATURE_INKS[0].id;

export function signatureInkColor(ink?: SignatureInk): string {
  return (
    SIGNATURE_INKS.find(({ id }) => id === ink)?.color ??
    SIGNATURE_INKS[0].color
  );
}

export type SignaturePoint = [number, number];
export type Signature =
  | { kind: "drawn"; strokes: SignaturePoint[][]; ink?: SignatureInk }
  | { kind: "typed"; text: string; ink?: SignatureInk };
export type SignatureStatus = "pending" | "approved" | "rejected";

export interface SignatureEntry {
  id: number;
  signature: Signature;
}

export interface SignaturePage {
  entries: SignatureEntry[];
  next: number | null;
}
