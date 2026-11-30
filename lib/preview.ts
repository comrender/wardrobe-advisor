import type { Garment, Outfit } from "./types";

export type PreviewOutfitGarments = {
  top: Garment;
  bottom: Garment;
  shoes: Garment;
  layer?: Garment;
};

/** Returns the complete set of garments used for an outfit preview. */
export function selectPreviewOutfitGarments(
  outfit: Outfit | null,
  garments: Garment[],
): PreviewOutfitGarments | null {
  if (!outfit) return null;

  const selected = outfit.garmentIds
    .map((id) => garments.find((garment) => garment.id === id))
    .filter((garment): garment is Garment => Boolean(garment));
  if (
    selected.length !== outfit.garmentIds.length ||
    selected.some(
      (garment) => !garment.localImageId && !garment.imageUrl,
    )
  ) {
    return null;
  }
  const top = selected.find((garment) => garment.category === "top");
  const bottom = selected.find((garment) => garment.category === "bottom");
  const shoes = selected.find((garment) => garment.category === "shoes");
  if (!top || !bottom || !shoes) return null;

  const layer = selected.find((garment) => garment.category === "layer");
  return {
    top,
    bottom,
    shoes,
    ...(layer ? { layer } : {}),
  };
}
