import { z } from "zod";

const score = z.number().int().min(1).max(5);

export const garmentAnalysisSchema = z.object({
  category: z.enum(["top", "bottom", "dress", "layer", "shoes", "accessory"]),
  subcategory: z.string().min(1).max(80),
  colors: z.array(z.string().min(1).max(40)).min(1).max(4),
  material: z.string().min(1).max(80),
  warmth: score,
  breathability: score,
  formality: score,
  seasons: z.array(z.string().min(1).max(30)).min(1).max(4),
  description: z.string().min(1).max(240),
});

export type GarmentAnalysis = z.infer<typeof garmentAnalysisSchema>;

export function parseVisionJson(output: string): GarmentAnalysis {
  const withoutFence = output
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const objectStart = withoutFence.indexOf("{");
  const objectEnd = withoutFence.lastIndexOf("}");
  if (objectStart < 0 || objectEnd <= objectStart) {
    throw new Error("Vision response did not contain a JSON object.");
  }

  const parsed: unknown = JSON.parse(
    withoutFence.slice(objectStart, objectEnd + 1),
  );
  return garmentAnalysisSchema.parse(parsed);
}
