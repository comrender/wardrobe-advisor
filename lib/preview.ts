import type { Garment, Outfit } from "./types";

/**
 * Virtual try-on intentionally applies one upper-body garment. Prefer a
 * fal-hosted item from the selected outfit, then a public light layer, then the
 * selected top. The UI uses this same function so its copy always names the
 * garment sent to fal.
 */
export function selectPreviewGarment(
  outfit: Outfit | null,
  garments: Garment[],
): Garment | null {
  if (!outfit) return null;

  const selectedPieces = outfit.garmentIds
    .map((id) => garments.find((garment) => garment.id === id))
    .filter((garment): garment is Garment =>
      garment?.category === "top" || garment?.category === "layer",
    );

  return (
    selectedPieces.find((item) => Boolean(item.localImageId)) ||
    selectedPieces.find(
      (item) =>
        item.source === "fal" &&
        typeof item.imageUrl === "string" &&
        item.imageUrl.startsWith("http"),
    ) ||
    selectedPieces.find(
      (item) =>
        item.category === "layer" &&
        typeof item.imageUrl === "string" &&
        item.imageUrl.startsWith("http"),
    ) ||
    selectedPieces.find((item) => item.category === "top") ||
    null
  );
}
