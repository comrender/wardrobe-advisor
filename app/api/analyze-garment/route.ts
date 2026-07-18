import { NextResponse } from "next/server";
import { createHash } from "node:crypto";

import { getFalClient, hasFalKey, withTimeout } from "@/lib/fal";
import { checkRateLimit } from "@/lib/rate-limit";
import { parseVisionJson, type GarmentAnalysis } from "@/lib/schemas";

export const runtime = "nodejs";

const MAX_FILE_SIZE = 8 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 12;

type CachedVisionResult = {
  analysis: GarmentAnalysis;
  imageUrl: string;
  requestId: string;
  durationMs: number;
  cachedAt: number;
};

const globalWithVisionCache = globalThis as typeof globalThis & {
  closetContextVisionCache?: Map<string, CachedVisionResult>;
};

const visionCache =
  globalWithVisionCache.closetContextVisionCache ??
  (globalWithVisionCache.closetContextVisionCache = new Map());

function getCachedVision(key: string) {
  const cached = visionCache.get(key);
  if (!cached) return null;
  if (Date.now() - cached.cachedAt > CACHE_TTL_MS) {
    visionCache.delete(key);
    return null;
  }
  return cached;
}

function rememberVision(key: string, value: CachedVisionResult) {
  if (visionCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = [...visionCache.entries()].sort(
      ([, a], [, b]) => a.cachedAt - b.cachedAt,
    )[0]?.[0];
    if (oldest) visionCache.delete(oldest);
  }
  visionCache.set(key, value);
}

const preparedAnalysis = {
  category: "top" as const,
  subcategory: "relaxed short-sleeve shirt",
  colors: ["warm white"],
  material: "linen blend",
  warmth: 1 as const,
  breathability: 5 as const,
  formality: 3 as const,
  seasons: ["spring", "summer"],
  description:
    "A light, versatile shirt estimated to work well in warm weather.",
};

export async function POST(request: Request) {
  const startedAt = Date.now();

  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Choose an image to analyze." },
        { status: 400 },
      );
    }
    if (!ALLOWED_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: "Use a JPG, PNG, or WebP image." },
        { status: 415 },
      );
    }
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "Keep the garment image under 8 MB." },
        { status: 413 },
      );
    }

    if (!hasFalKey()) {
      return NextResponse.json({
        analysis: preparedAnalysis,
        imageUrl: null,
        evidence: {
          mode: "prepared",
          endpoint: "openrouter/router/vision",
          requestId: "demo-vision-no-key",
          durationMs: Date.now() - startedAt,
          note: "Add FAL_KEY to enable live garment analysis.",
        },
      });
    }

    const cacheKey = createHash("sha256")
      .update(Buffer.from(await file.arrayBuffer()))
      .digest("hex");
    const cached = getCachedVision(cacheKey);
    if (cached) {
      return NextResponse.json({
        analysis: cached.analysis,
        imageUrl: cached.imageUrl,
        evidence: {
          mode: "live",
          endpoint: "openrouter/router/vision",
          requestId: cached.requestId,
          durationMs: Date.now() - startedAt,
          cached: true,
          outputUrl: cached.imageUrl,
          note: "Reused the successful analysis; no new paid inference started.",
        },
      });
    }

    const rateLimit = checkRateLimit(
      request,
      "analyze-garment",
      6,
      15 * 60 * 1000,
    );
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Analysis limit reached. Try again in a few minutes." },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        },
      );
    }

    const fal = getFalClient();
    const imageUrl = await fal.storage.upload(file);
    const result = await withTimeout(
      fal.subscribe("openrouter/router/vision", {
        input: {
          image_urls: [imageUrl],
          model: "google/gemini-2.5-flash",
          temperature: 0.1,
          max_tokens: 700,
          reasoning: false,
          system_prompt:
            "You analyze clothing for a private wardrobe catalog. Never infer brand, price, size, body traits, gender, religion, income, or owner identity.",
          prompt:
            'Analyze the single most prominent garment. Return JSON only with this exact shape: {"category":"top|bottom|dress|layer|shoes|accessory","subcategory":"string","colors":["string"],"material":"visual estimate","warmth":1,"breathability":1,"formality":1,"seasons":["spring|summer|autumn|winter"],"description":"one factual sentence"}. Use integer scores from 1 to 5. If uncertain, make a conservative visual estimate.',
        },
      }),
      35_000,
    );

    const data = result.data as { output?: unknown };
    if (typeof data.output !== "string") {
      throw new Error("fal vision returned an unexpected response.");
    }

    const analysis = parseVisionJson(data.output);
    const durationMs = Date.now() - startedAt;
    rememberVision(cacheKey, {
      analysis,
      imageUrl,
      requestId: result.requestId,
      durationMs,
      cachedAt: Date.now(),
    });

    return NextResponse.json({
      analysis,
      imageUrl,
      evidence: {
        mode: "live",
        endpoint: "openrouter/router/vision",
        requestId: result.requestId,
        durationMs,
        cached: false,
        outputUrl: imageUrl,
      },
    });
  } catch (error) {
    console.error("Garment analysis failed", error);
    return NextResponse.json({
      analysis: preparedAnalysis,
      imageUrl: null,
      evidence: {
        mode: "prepared",
        endpoint: "openrouter/router/vision",
        requestId: "demo-vision-recovery",
        durationMs: Date.now() - startedAt,
        note:
          "Live analysis was unavailable, so editable estimated metadata was loaded.",
      },
    });
  }
}
