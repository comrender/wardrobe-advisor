import type { ContextInput, Garment } from "./types";

const STORAGE_KEY = "closet-context:wardrobe-state:v1";

export type StoredWardrobeState = {
  wardrobe: Garment[];
  context: ContextInput;
  undo?: StoredUndoSnapshot;
};

export type StoredUndoSnapshot = {
  wardrobe: Garment[];
  message: string;
  createdAt: number;
};

/** Browser-only convenience storage. Selfies and preview images are excluded. */
export function loadWardrobeState(): StoredWardrobeState | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    if (!value) return null;
    const parsed = JSON.parse(value) as Partial<StoredWardrobeState>;
    if (
      !Array.isArray(parsed.wardrobe) ||
      !parsed.wardrobe.every(isGarment) ||
      !isContext(parsed.context)
    ) return null;
    const undo = isUndoSnapshot(parsed.undo) ? parsed.undo : undefined;
    return { wardrobe: parsed.wardrobe as Garment[], context: parsed.context, undo };
  } catch {
    return null;
  }
}

export function saveWardrobeState(state: StoredWardrobeState) {
  if (typeof window === "undefined") return false;
  try {
    const wardrobe = toStorableWardrobe(state.wardrobe);
    const undo = state.undo
      ? { ...state.undo, wardrobe: toStorableWardrobe(state.undo.wardrobe) }
      : undefined;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, wardrobe, undo }));
    return true;
  } catch {
    // The app remains usable if browser storage is unavailable or full.
    return false;
  }
}

export function clearWardrobeState() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage cleanup is best effort.
  }
}

function isContext(value: unknown): value is ContextInput {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  const overrides = candidate.overrides;
  const validOverrides =
    overrides === undefined ||
    (typeof overrides === "object" &&
      overrides !== null &&
      ("targetFormality" in overrides
        ? typeof (overrides as Record<string, unknown>).targetFormality === "number"
        : true) &&
      ("walkingComfort" in overrides
        ? typeof (overrides as Record<string, unknown>).walkingComfort === "boolean"
        : true) &&
      ("indoorLayer" in overrides
        ? typeof (overrides as Record<string, unknown>).indoorLayer === "boolean"
        : true) &&
      ("requiresTrousers" in overrides
        ? typeof (overrides as Record<string, unknown>).requiresTrousers === "boolean"
        : true));
  return (
    typeof candidate.temperatureC === "number" &&
    typeof candidate.condition === "string" &&
    typeof candidate.event === "string" &&
    typeof candidate.intent === "string" &&
    validOverrides
  );
}

function isGarment(value: unknown): value is Garment {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === "string" &&
    typeof item.name === "string" &&
    typeof item.category === "string" &&
    typeof item.material === "string" &&
    Array.isArray(item.colors) &&
    Array.isArray(item.seasons) &&
    typeof item.warmth === "number" &&
    typeof item.breathability === "number" &&
    typeof item.formality === "number" &&
    typeof item.availability === "string" &&
    typeof item.fitStatus === "string"
  );
}

function isUndoSnapshot(value: unknown): value is StoredUndoSnapshot {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    Array.isArray(candidate.wardrobe) &&
    candidate.wardrobe.every(isGarment) &&
    typeof candidate.message === "string" &&
    typeof candidate.createdAt === "number"
  );
}

function toStorableWardrobe(wardrobe: Garment[]) {
  return wardrobe.map(({ imageUrl, ...garment }) => ({
    ...garment,
    ...(imageUrl && !imageUrl.startsWith("blob:") ? { imageUrl } : {}),
  }));
}
