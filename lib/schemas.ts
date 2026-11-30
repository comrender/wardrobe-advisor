import { z } from "zod";

const score = z.number().int().min(1).max(5);

export const falEvidenceSchema = z.object({
  mode: z.enum(["live", "prepared"]),
  endpoint: z.string().max(200),
  requestId: z.string().max(200),
  durationMs: z.number().nonnegative().optional(),
  note: z.string().max(500).optional(),
  cached: z.boolean().optional(),
  outputUrl: z.string().max(2048).optional(),
});

export const garmentSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(120),
  imageUrl: z.string().max(2048).optional(),
  category: z.enum(["top", "bottom", "dress", "layer", "shoes", "accessory"]),
  subcategory: z.string().min(1).max(80),
  colors: z.array(z.string().min(1).max(40)).min(1).max(4),
  colorHex: z.string().min(1).max(20),
  accentHex: z.string().min(1).max(20),
  material: z.string().min(1).max(80),
  warmth: score,
  breathability: score,
  formality: score,
  seasons: z.array(z.string().min(1).max(30)).min(1).max(4),
  description: z.string().min(1).max(240),
  availability: z.enum(["available", "laundry", "inactive"]),
  fitStatus: z.enum(["fits", "snug", "loose", "unknown"]),
  lastWorn: z.string().max(40).optional(),
  source: z.enum(["demo", "fal"]).optional(),
  analysisEvidence: falEvidenceSchema.optional(),
});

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
