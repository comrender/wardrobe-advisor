import { NextResponse } from "next/server";
import { z } from "zod";
import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  getFalClient,
  hasFalKey,
  isFalHostedImageUrl,
  isPublicImageUrl,
  withTimeout,
} from "@/lib/fal";
import { checkRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const requestSchema = z.object({
  clothingImageUrl: z.string().optional(),
});

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 8;

type CachedTryOnResult = {
  imageUrl: string;
  requestId: string;
  durationMs: number;
  cachedAt: number;
};

const globalWithPersonUpload = globalThis as typeof globalThis & {
  closetContextPersonUpload?: Promise<string>;
  closetContextTryOnCache?: Map<string, CachedTryOnResult>;
};

const tryOnCache =
  globalWithPersonUpload.closetContextTryOnCache ??
  (globalWithPersonUpload.closetContextTryOnCache = new Map());

function getCachedTryOn(key: string) {
  const cached = tryOnCache.get(key);
  if (!cached) return null;
  if (Date.now() - cached.cachedAt > CACHE_TTL_MS) {
    tryOnCache.delete(key);
    return null;
  }
  return cached;
}

function rememberTryOn(key: string, value: CachedTryOnResult) {
  if (tryOnCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = [...tryOnCache.entries()].sort(
      ([, a], [, b]) => a.cachedAt - b.cachedAt,
    )[0]?.[0];
    if (oldest) tryOnCache.delete(oldest);
  }
  tryOnCache.set(key, value);
}

async function resolvePersonImageUrl() {
  if (isPublicImageUrl(process.env.DEMO_PERSON_IMAGE_URL)) {
    return process.env.DEMO_PERSON_IMAGE_URL;
  }

  if (!globalWithPersonUpload.closetContextPersonUpload) {
    globalWithPersonUpload.closetContextPersonUpload = (async () => {
      const dataRoot = path.resolve(process.cwd(), "data");
      const configuredPath =
        process.env.DEMO_PERSON_IMAGE_PATH || "data/DEMO_PERSON_IMAGE.png";
      const imagePath = path.resolve(process.cwd(), configuredPath);
      const isInsideData =
        imagePath === dataRoot || imagePath.startsWith(`${dataRoot}${path.sep}`);

      if (!isInsideData || path.extname(imagePath).toLowerCase() !== ".png") {
        throw new Error(
          "DEMO_PERSON_IMAGE_PATH must point to a PNG inside the data directory.",
        );
      }

      const bytes = await readFile(imagePath);
      if (bytes.byteLength > 10 * 1024 * 1024) {
        throw new Error("Demo person image must be under 10 MB.");
      }

      const personFile = new File(
        [new Uint8Array(bytes)],
        path.basename(imagePath),
        { type: "image/png" },
      );
      return getFalClient().storage.upload(personFile);
    })();
  }

  return globalWithPersonUpload.closetContextPersonUpload;
}

const fallback = (note: string, startedAt: number) => ({
  imageUrl: "/demo-results/creative-professional-preview.png",
  evidence: {
    mode: "prepared" as const,
    endpoint: "fal-ai/image-apps-v2/virtual-try-on",
    requestId: "demo-try-on-prepared",
    durationMs: Date.now() - startedAt,
    note,
    cached: true,
    outputUrl: "/demo-results/creative-professional-preview.png",
  },
});

export async function POST(request: Request) {
  const startedAt = Date.now();

  try {
    const body = requestSchema.parse(await request.json());

    if (!hasFalKey()) {
      return NextResponse.json(
        fallback("Add FAL_KEY to enable live virtual try-on.", startedAt),
      );
    }

    const personImageUrl = await resolvePersonImageUrl();
    if (
      !isFalHostedImageUrl(body.clothingImageUrl) ||
      !isPublicImageUrl(personImageUrl)
    ) {
      return NextResponse.json(
        fallback(
          "Live try-on needs a trusted person image and a fal-hosted garment upload; showing the prepared result.",
          startedAt,
        ),
      );
    }

    const cacheKey = `${personImageUrl}\n${body.clothingImageUrl}`;
    const cached = getCachedTryOn(cacheKey);
    if (cached) {
      return NextResponse.json({
        imageUrl: cached.imageUrl,
        evidence: {
          mode: "live",
          endpoint: "fal-ai/image-apps-v2/virtual-try-on",
          requestId: cached.requestId,
          durationMs: Date.now() - startedAt,
          cached: true,
          outputUrl: cached.imageUrl,
          note: "Reused the successful preview; no new paid inference started.",
        },
      });
    }

    const rateLimit = checkRateLimit(
      request,
      "virtual-try-on",
      4,
      15 * 60 * 1000,
    );
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Preview limit reached. Try again in a few minutes." },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        },
      );
    }

    const fal = getFalClient();
    const result = await withTimeout(
      fal.subscribe("fal-ai/image-apps-v2/virtual-try-on", {
        input: {
          person_image_url: personImageUrl,
          clothing_image_url: body.clothingImageUrl,
          preserve_pose: true,
          aspect_ratio: { ratio: "3:4" },
        },
      }),
      55_000,
    );

    const data = result.data as {
      images?: Array<{ url?: unknown }>;
    };
    const imageUrl = data.images?.[0]?.url;
    if (!isPublicImageUrl(imageUrl)) {
      throw new Error("fal try-on did not return a valid image URL.");
    }
    const durationMs = Date.now() - startedAt;
    rememberTryOn(cacheKey, {
      imageUrl,
      requestId: result.requestId,
      durationMs,
      cachedAt: Date.now(),
    });

    return NextResponse.json({
      imageUrl,
      evidence: {
        mode: "live",
        endpoint: "fal-ai/image-apps-v2/virtual-try-on",
        requestId: result.requestId,
        durationMs,
        cached: false,
        outputUrl: imageUrl,
      },
    });
  } catch (error) {
    console.error("Try-on failed", error);
    return NextResponse.json(
      fallback(
        "The live try-on was unavailable, so the prepared demo result was loaded.",
        startedAt,
      ),
    );
  }
}
