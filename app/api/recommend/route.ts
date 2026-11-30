import { z } from "zod";

import { contextWithFeedback, normalizeContext } from "../../../lib/context";
import { recommendOutfits } from "../../../lib/scoring";
import { boundedRequestBody } from "../../../lib/http";
import { garmentSchema } from "../../../lib/schemas";
import type { ContextInput, Feedback, Garment } from "../../../lib/types";

const requestSchema = z.object({
  wardrobe: z.array(garmentSchema).min(1).max(150),
  context: z.object({
    temperatureC: z.number().min(-50).max(60),
    condition: z.string().max(80),
    event: z.string().max(500),
    intent: z.string().max(500),
    overrides: z.object({
      targetFormality: z.number().int().min(1).max(5).optional(),
      walkingComfort: z.boolean().optional(),
      indoorLayer: z.boolean().optional(),
      requiresTrousers: z.boolean().optional(),
    }).optional(),
  }),
  feedback: z
    .array(z.enum(["too-warm", "too-formal", "more-creative"]))
    .default([]),
});

export async function POST(request: Request) {
  try {
    const bounded = await boundedRequestBody(request, 512 * 1024);
    if (bounded.response) return bounded.response;
    const parsed = requestSchema.parse(await bounded.request!.json());
    const context = normalizeContext(parsed.context as ContextInput);
    const outfits = recommendOutfits(
      parsed.wardrobe as Garment[],
      context,
      parsed.feedback as Feedback[],
    );

    return Response.json({
      context: contextWithFeedback(context, parsed.feedback as Feedback[]),
      outfits,
      meta: {
        engine: "deterministic-v1",
        consideredGarments: parsed.wardrobe.length,
        generatedAt: new Date().toISOString(),
      },
    });
  } catch {
    return Response.json(
      { error: "Could not build outfits from this wardrobe and context." },
      { status: 400 },
    );
  }
}
