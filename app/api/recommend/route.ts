import { NextResponse } from "next/server";
import { z } from "zod";

import { normalizeContext } from "@/lib/context";
import { recommendOutfits } from "@/lib/scoring";
import type { ContextInput, Feedback, Garment } from "@/lib/types";

const requestSchema = z.object({
  wardrobe: z.array(z.unknown()).min(1),
  context: z.object({
    temperatureC: z.number().min(-50).max(60),
    condition: z.string().max(80),
    event: z.string().max(500),
    intent: z.string().max(500),
  }),
  feedback: z
    .array(
      z.enum(["too-warm", "too-formal", "more-creative", "doesnt-fit"]),
    )
    .default([]),
});

export async function POST(request: Request) {
  try {
    const parsed = requestSchema.parse(await request.json());
    const context = normalizeContext(parsed.context as ContextInput);
    const outfits = recommendOutfits(
      parsed.wardrobe as Garment[],
      context,
      parsed.feedback as Feedback[],
    );

    return NextResponse.json({
      context,
      outfits,
      meta: {
        engine: "deterministic-v1",
        consideredGarments: parsed.wardrobe.length,
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    console.error("Recommendation failed", error);
    return NextResponse.json(
      { error: "Could not build outfits from this wardrobe and context." },
      { status: 400 },
    );
  }
}
