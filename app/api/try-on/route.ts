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
  closetContextClothingUploads?: Map<string, Promise<string>>;
  closetContextTryOnCache?: Map<string, CachedTryOnResult>;
};

const tryOnCache =
  globalWithPersonUpload.closetContextTryOnCache ??
  (globalWithPersonUpload.closetContextTryOnCache = new Map());
const clothingUploads =
  globalWithPersonUpload.closetContextClothingUploads ??
  (globalWithPersonUpload.closetContextClothingUploads = new Map());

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

function validatePersonImage(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Selfie must be a JPG, PNG or WebP image.");
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("Selfie must be under 10 MB.");
  }
}

async function resolvePersonImageUrl(personImage?: File) {
  if (personImage && personImage.size > 0) {
    validatePersonImage(personImage);
    return getFalClient().storage.upload(personImage);
  }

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

async function resolveClothingImageUrl(value?: string) {
  if (typeof value !== "string") return value;
  const imageUrl: string = value;
  const falHosted: boolean = isFalHostedImageUrl(imageUrl);
  if (falHosted) return imageUrl;
  if (!imageUrl.startsWith("/wardrobe-photos/")) return imageUrl;

  const decodedPath = decodeURIComponent(imageUrl.split(/[?#]/, 1)[0]);
  const publicRoot = path.resolve(process.cwd(), "public", "wardrobe-photos");
  const relativePath = decodedPath.slice("/wardrobe-photos/".length);
  const imagePath = path.resolve(publicRoot, relativePath);
  const isInsidePublicWardrobe =
    imagePath.startsWith(`${publicRoot}${path.sep}`) && imagePath !== publicRoot;
  const extension = path.extname(imagePath).toLowerCase();
  const mimeType = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
  }[extension];

  if (!isInsidePublicWardrobe || !mimeType) {
    throw new Error("Built-in garment image path is not allowed.");
  }

  if (!clothingUploads.has(decodedPath)) {
    clothingUploads.set(
      decodedPath,
      (async () => {
        const bytes = await readFile(imagePath);
        if (bytes.byteLength > 10 * 1024 * 1024) {
          throw new Error("Garment image must be under 10 MB.");
        }
        const file = new File(
          [new Uint8Array(bytes)],
          path.basename(imagePath),
          { type: mimeType },
        );
        return getFalClient().storage.upload(file);
      })(),
    );
  }

  try {
    return await clothingUploads.get(decodedPath)!;
  } catch (error) {
    clothingUploads.delete(decodedPath);
    throw error;
  }
}

async function parseTryOnRequest(request: Request) {
  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    const personImageValue = formData.get("personImage");
    const personImage =
      personImageValue instanceof File && personImageValue.size > 0
        ? personImageValue
        : undefined;
    const clothingImageValue = formData.get("clothingImageUrl");
    const body = requestSchema.parse({
      clothingImageUrl:
        typeof clothingImageValue === "string"
          ? clothingImageValue
          : undefined,
    });
    return { ...body, personImage };
  }

  return {
    ...requestSchema.parse(await request.json()),
    personImage: undefined,
  };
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
    const body = await parseTryOnRequest(request);

    if (!hasFalKey()) {
      return NextResponse.json(
        fallback("Add FAL_KEY to enable live virtual try-on.", startedAt),
      );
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

    const personImageUrl = await resolvePersonImageUrl(body.personImage);
    const clothingImageUrl = await resolveClothingImageUrl(
      body.clothingImageUrl,
    );
    if (
      !isFalHostedImageUrl(clothingImageUrl) ||
      !isPublicImageUrl(personImageUrl)
    ) {
      return NextResponse.json(
        fallback(
          "Live try-on needs a trusted person image and a fal-hosted garment upload; showing the prepared result.",
          startedAt,
        ),
      );
    }

    const cacheKey = `${personImageUrl}\n${clothingImageUrl}`;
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

    const fal = getFalClient();
    const result = await withTimeout(
      fal.subscribe("fal-ai/image-apps-v2/virtual-try-on", {
        input: {
          person_image_url: personImageUrl,
          clothing_image_url: clothingImageUrl,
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
