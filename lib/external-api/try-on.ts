import { z } from "zod";

import {
  getFalClient,
  hasFalKey,
  isFalHostedImageUrl,
  isPublicImageUrl,
  withAbortTimeout,
} from "../fal";
import {
  hasExpectedImageSignature,
  boundedRequestBody,
  jsonResponse,
  sha256Hex,
} from "../http";
import {
  completeWorkerQuota,
  failWorkerQuota,
  reserveWorkerQuota,
  waitForWorkerResult,
} from "../quota-worker";
import { checkRateLimit } from "../rate-limit";
import {
  localWorkingDirectory,
  runtimeValue,
  workerLiveAccess,
  type RuntimeEnv,
} from "../runtime-env";
import {
  isProviderAuthError,
  logPaidRequestFailure,
  type PaidRequestStage,
} from "../server-diagnostics";

const TRY_ON_MODEL = "google/nano-banana-3/edit";
const EDIT_SETTINGS = {
  num_images: 1,
  resolution: "2K",
  aspect_ratio: "auto",
  output_format: "jpeg",
} as const;

const requestSchema = z.object({
  clothingImageUrl: z.string().max(2_048).optional(),
  topImageUrl: z.string().max(2_048).optional(),
  bottomImageUrl: z.string().max(2_048).optional(),
  shoesImageUrl: z.string().max(2_048).optional(),
  layerImageUrl: z.string().max(2_048).optional(),
});
const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const MAX_MULTIPART_SIZE = 20 * 1024 * 1024 + 256 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const CACHE_TTL_MS = 50 * 60 * 1000;
const MAX_CACHE_ENTRIES = 8;

type TryOnResult = {
  imageUrl: string;
  requestId: string;
  durationMs: number;
};
type PreparedImage = {
  key: string;
  url?: string;
  file?: File;
};
type GarmentRole = "top" | "bottom" | "shoes" | "layer" | "garment";
type PreparedGarment = {
  role: GarmentRole;
  image: PreparedImage;
};

const OUTFIT_ROLES = ["top", "bottom", "shoes", "layer"] as const;

const globalCache = globalThis as typeof globalThis & {
  wardrobeTryOnCache?: Map<string, TryOnResult & { cachedAt: number }>;
};
const localCache =
  globalCache.wardrobeTryOnCache ??
  (globalCache.wardrobeTryOnCache = new Map());

const fallback = (note: string, startedAt: number) =>
  jsonResponse({
    imageUrl: "/demo-results/creative-professional-preview.png",
    evidence: {
      mode: "prepared",
      endpoint: TRY_ON_MODEL,
      requestId: "demo-try-on-prepared",
      durationMs: Date.now() - startedAt,
      note,
      cached: true,
      outputUrl: "/demo-results/creative-professional-preview.png",
    },
  });

function validResult(value: unknown): value is TryOnResult {
  if (!value || typeof value !== "object") return false;
  const result = value as Partial<TryOnResult>;
  return (
    typeof result.imageUrl === "string" &&
    typeof result.requestId === "string" &&
    typeof result.durationMs === "number"
  );
}

function liveResponse(result: TryOnResult, startedAt: number, cached: boolean) {
  return jsonResponse({
    imageUrl: result.imageUrl,
    evidence: {
      mode: "live",
      endpoint: TRY_ON_MODEL,
      requestId: result.requestId,
      durationMs: cached ? Date.now() - startedAt : result.durationMs,
      cached,
      outputUrl: result.imageUrl,
      note: cached
        ? "Reused the successful preview; no new paid inference started."
        : undefined,
    },
  });
}

class InputError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function validatedFile(file: File, label: string) {
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new InputError(`${label} must be a JPG, PNG, or WebP image.`, 415);
  }
  if (file.size > MAX_IMAGE_SIZE) {
    throw new InputError(`${label} must be under 10 MB.`, 413);
  }
  if (!(await hasExpectedImageSignature(file, file.type))) {
    throw new InputError(
      `${label} is not a valid JPG, PNG, or WebP image.`,
      415,
    );
  }
  return file;
}

async function parseRequest(request: Request) {
  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    const personValue = formData.get("personImage");
    const clothingImageValue = formData.get("clothingImage");
    const stringValue = (name: string) => {
      const value = formData.get(name);
      return typeof value === "string" ? value : undefined;
    };
    const body = requestSchema.parse({
      clothingImageUrl: stringValue("clothingImageUrl"),
      topImageUrl: stringValue("topImageUrl"),
      bottomImageUrl: stringValue("bottomImageUrl"),
      shoesImageUrl: stringValue("shoesImageUrl"),
      layerImageUrl: stringValue("layerImageUrl"),
    });
    const garmentFiles = Object.fromEntries(
      await Promise.all(
        OUTFIT_ROLES.map(async (role) => {
          const value = formData.get(`${role}Image`);
          const file =
            value instanceof File && value.size > 0
              ? await validatedFile(value, `${role} garment`)
              : undefined;
          return [`${role}Image`, file];
        }),
      ),
    ) as Partial<Record<`${(typeof OUTFIT_ROLES)[number]}Image`, File>>;
    const clothingImage =
      clothingImageValue instanceof File && clothingImageValue.size > 0
        ? await validatedFile(clothingImageValue, "Garment")
        : undefined;
    const personImage =
      personValue instanceof File && personValue.size > 0
        ? await validatedFile(personValue, "Selfie")
        : undefined;
    return {
      ...body,
      ...garmentFiles,
      clothingImage,
      personImage,
    };
  }
  return {
    ...requestSchema.parse(await request.json()),
    clothingImage: undefined,
    topImage: undefined,
    bottomImage: undefined,
    shoesImage: undefined,
    layerImage: undefined,
    personImage: undefined,
  };
}

async function assetFile(
  request: Request,
  env: RuntimeEnv | undefined,
  pathname: string,
) {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname.split(/[?#]/, 1)[0]);
  } catch {
    throw new InputError("The garment image path is invalid.", 400);
  }
  if (
    !decoded.startsWith("/wardrobe-photos/") ||
    decoded.includes("..") ||
    decoded.includes("\\")
  ) {
    throw new InputError("The garment image path is not allowed.", 400);
  }
  const assetUrl = new URL(decoded, request.url);
  const response = env?.ASSETS
    ? await env.ASSETS.fetch(new Request(assetUrl))
    : await fetch(assetUrl);
  if (!response.ok) throw new Error("The garment asset was unavailable.");
  const contentType = response.headers.get("content-type")?.split(";")[0] || "";
  const blob = await response.blob();
  const name = decoded.split("/").pop() || "garment";
  return validatedFile(new File([blob], name, { type: contentType }), "Garment");
}

async function prepareClothing(
  request: Request,
  env: RuntimeEnv | undefined,
  value?: string,
  supplied?: File,
): Promise<PreparedImage | null> {
  if (supplied) {
    return { key: await sha256Hex(await supplied.arrayBuffer()), file: supplied };
  }
  if (!value) return null;
  if (isFalHostedImageUrl(value)) {
    return { key: await sha256Hex(`url:${value}`), url: value };
  }
  if (!value.startsWith("/wardrobe-photos/")) return null;
  const file = await assetFile(request, env, value);
  return { key: await sha256Hex(await file.arrayBuffer()), file };
}

async function localDemoPerson(): Promise<File | null> {
  const root = localWorkingDirectory();
  if (!root) return null;
  const configured =
    runtimeValue(undefined, "DEMO_PERSON_IMAGE_PATH") ||
    "data/DEMO_PERSON_IMAGE.png";
  const [fs, path] = await Promise.all([
    import("node:fs/promises"),
    import("node:path"),
  ]);
  const dataRoot = path.resolve(root, "data");
  const imagePath = path.resolve(root, configured);
  if (
    !imagePath.startsWith(`${dataRoot}${path.sep}`) ||
    path.extname(imagePath).toLowerCase() !== ".png"
  ) {
    return null;
  }
  const bytes = await fs.readFile(imagePath).catch(() => null);
  if (!bytes) return null;
  return validatedFile(
    new File([bytes], path.basename(imagePath), { type: "image/png" }),
    "Demo person image",
  );
}

async function preparePerson(
  env: RuntimeEnv | undefined,
  supplied?: File,
): Promise<PreparedImage | null> {
  if (supplied) {
    return { key: await sha256Hex(await supplied.arrayBuffer()), file: supplied };
  }
  const configuredUrl = runtimeValue(env, "DEMO_PERSON_IMAGE_URL");
  if (isPublicImageUrl(configuredUrl)) {
    return { key: await sha256Hex(`url:${configuredUrl}`), url: configuredUrl };
  }
  if (env?.ASSETS) {
    const response = await env.ASSETS.fetch(
      new Request("https://assets.internal/demo-results/creative-professional-preview.png"),
    );
    if (!response.ok) return null;
    const portrait = new File([await response.blob()], "demo-portrait.png", { type: "image/png" });
    const file = await validatedFile(portrait, "Demo portrait");
    return { key: await sha256Hex(await file.arrayBuffer()), file };
  }
  if (env) return null;
  const file = await localDemoPerson();
  return file
    ? { key: await sha256Hex(await file.arrayBuffer()), file }
    : null;
}

async function falUrl(image: PreparedImage, env?: RuntimeEnv) {
  if (image.url) return image.url;
  if (!image.file) return null;
  return getFalClient(env).storage.upload(image.file, {
    lifecycle: { expiresIn: "1h" },
  });
}

function getLocalCached(key: string) {
  const entry = localCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > CACHE_TTL_MS) {
    localCache.delete(key);
    return null;
  }
  return entry;
}

function saveLocal(key: string, result: TryOnResult) {
  while (localCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = [...localCache.entries()].sort(
      ([, a], [, b]) => a.cachedAt - b.cachedAt,
    )[0]?.[0];
    if (!oldest) break;
    localCache.delete(oldest);
  }
  localCache.set(key, { ...result, cachedAt: Date.now() });
}

function editPrompt(garments: PreparedGarment[]) {
  if (garments.length === 1 && garments[0].role === "garment") {
    return [
      "Use image 1 as the base portrait and dress the person in the exact garment from image 2.",
      "Replace the corresponding garment. For an outer layer, wear it over the existing top.",
      "Match the garment's cut, construction, fabric texture, color and details with natural drape.",
      "Preserve the person's identity, face, gaze, hair, body, pose, other clothing, carried items, surroundings and lighting.",
      "Keep the original full-body framing and aspect ratio of image 1. Return one photorealistic image.",
    ].join(" ");
  }
  const references = garments
    .map(({ role }, index) => `image ${index + 2} is the ${role}`)
    .join(", ");
  const roles = new Set(garments.map(({ role }) => role));
  const placement = [
    roles.has("top") ? "The top replaces the current top." : "",
    roles.has("bottom")
      ? "The bottom replaces the current trousers or skirt."
      : "",
    roles.has("shoes") ? "The shoes replace the current footwear." : "",
    roles.has("layer")
      ? "Wear the layer naturally over the referenced or existing top and keep both garments recognizable."
      : "Remove any existing outerwear or carried jacket so the referenced top remains visible.",
  ]
    .filter(Boolean)
    .join(" ");
  return [
    `Use image 1 as the base portrait. The wardrobe references are: ${references}.`,
    "Dress the person in the complete referenced outfit, using every garment reference exactly once in its labelled role.",
    placement,
    "Match each garment's cut, construction, fabric texture, color, proportions and details with natural fit and drape.",
    "Preserve the person's identity, face, gaze, hair, body proportions, pose, surroundings and lighting.",
    "Follow the reference stance, with natural alignment of the knees and ankles, believable fabric folds, and shoe contact consistent with the pose.",
    "Show the complete head-to-toe outfit, including both shoes. If the base portrait is cropped, extend the canvas naturally while preserving the original setting and perspective. Return one photorealistic image.",
  ].join(" ");
}

export async function handleTryOnRequest(request: Request, env?: RuntimeEnv) {
  const startedAt = Date.now();
  let reservationToken: string | undefined;
  let dedupeKey: string | undefined;
  let stage: PaidRequestStage = "body";

  try {
    const bounded = await boundedRequestBody(request, MAX_MULTIPART_SIZE);
    if (bounded.response) return bounded.response;
    const safeRequest = bounded.request || request;
    const body = await parseRequest(safeRequest);
    stage = "validation";
    const liveAccess = workerLiveAccess(env);
    if (!hasFalKey(env)) {
      return fallback("Live virtual try-on is not configured.", startedAt);
    }
    if (!liveAccess.allowed) {
      return fallback(
        liveAccess.reason === "disabled"
          ? "Live fal processing is disabled for this deployment."
          : "The durable fal quota guard is unavailable.",
        startedAt,
      );
    }

    const outfitInputs = [
      { role: "top" as const, url: body.topImageUrl, file: body.topImage },
      {
        role: "bottom" as const,
        url: body.bottomImageUrl,
        file: body.bottomImage,
      },
      { role: "shoes" as const, url: body.shoesImageUrl, file: body.shoesImage },
      { role: "layer" as const, url: body.layerImageUrl, file: body.layerImage },
    ].filter(({ url, file }) => Boolean(url || file));
    const outfitRoles = new Set(outfitInputs.map(({ role }) => role));
    if (
      outfitInputs.length > 0 &&
      !(["top", "bottom", "shoes"] as const).every((role) =>
        outfitRoles.has(role),
      )
    ) {
      return jsonResponse(
        { error: "A full-outfit preview needs a top, bottom, and shoes." },
        { status: 400 },
      );
    }
    const garmentInputs = outfitInputs.length
      ? outfitInputs
      : [
          {
            role: "garment" as const,
            url: body.clothingImageUrl,
            file: body.clothingImage,
          },
        ];
    const garments = (
      await Promise.all(
        garmentInputs.map(async ({ role, url, file }) => ({
          role,
          image: await prepareClothing(safeRequest, env, url, file),
        })),
      )
    ).filter(
      (garment): garment is PreparedGarment => garment.image !== null,
    );
    if (garments.length !== garmentInputs.length || garments.length === 0) {
      return fallback(
        "Live try-on needs a trusted fal or built-in garment image.",
        startedAt,
      );
    }
    const person = await preparePerson(env, body.personImage);
    if (!person) {
      return fallback(
        "Add a selfie to use live try-on on this deployment.",
        startedAt,
      );
    }
    const prompt = editPrompt(garments);
    dedupeKey = await sha256Hex(
      JSON.stringify([
        TRY_ON_MODEL,
        EDIT_SETTINGS,
        prompt,
        person.key,
        ...garments.map(({ role, image }) => [role, image.key]),
      ]),
    );

    if (env) {
      stage = "quota";
      let decision = await reserveWorkerQuota(
        env,
        safeRequest,
        "try-on",
        dedupeKey,
      );
      if (decision.state === "pending") {
        decision = await waitForWorkerResult(env, "try-on", dedupeKey, 91_000);
      }
      if (decision.state === "cached" && validResult(decision.result)) {
        return liveResponse(decision.result, startedAt, true);
      }
      if (decision.state === "denied") {
        if (decision.reason === "rate") {
          return jsonResponse(
            { error: "Preview limit reached. Try again in a few minutes." },
            {
              status: 429,
              headers: { "Retry-After": String(decision.retryAfterSeconds) },
            },
          );
        }
        return fallback(
          decision.reason === "daily-budget" ||
            decision.reason === "monthly-budget"
            ? "The live fal budget is currently exhausted."
            : "The durable fal quota guard is temporarily unavailable.",
          startedAt,
        );
      }
      if (decision.state !== "reserved") {
        return fallback(
          "The durable fal quota guard returned an invalid state.",
          startedAt,
        );
      }
      reservationToken = decision.token;
    } else {
      const cached = getLocalCached(dedupeKey);
      if (cached) return liveResponse(cached, startedAt, true);
      const rate = checkRateLimit(
        safeRequest,
        "virtual-try-on",
        4,
        15 * 60 * 1000,
      );
      if (!rate.allowed) {
        return jsonResponse(
          { error: "Preview limit reached. Try again in a few minutes." },
          {
            status: 429,
            headers: { "Retry-After": String(rate.retryAfterSeconds) },
          },
        );
      }
    }

    stage = "upload";
    const [personImageUrl, ...garmentImageUrls] = await Promise.all([
      falUrl(person, env),
      ...garments.map(({ image }) => falUrl(image, env)),
    ]);
    if (
      !isPublicImageUrl(personImageUrl) ||
      garmentImageUrls.some(
        (url) => typeof url !== "string" || !isFalHostedImageUrl(url),
      )
    ) {
      throw new Error("The live image upload was unavailable.");
    }

    const fal = getFalClient(env);
    stage = "inference";
    const result = await withAbortTimeout(
      (signal) =>
        fal.subscribe(TRY_ON_MODEL, {
          abortSignal: signal,
          startTimeout: 25,
          storageSettings: { expiresIn: "1h" },
          input: {
            ...EDIT_SETTINGS,
            prompt,
            image_urls: [personImageUrl, ...garmentImageUrls],
          },
        }),
      90_000,
    );
    const data = result.data as { images?: Array<{ url?: unknown }> };
    stage = "output-validation";
    const imageUrl = data.images?.[0]?.url;
    if (!isPublicImageUrl(imageUrl)) {
      throw new Error("fal try-on did not return a valid image URL.");
    }
    const completed: TryOnResult = {
      imageUrl,
      requestId: result.requestId,
      durationMs: Date.now() - startedAt,
    };
    if (env && reservationToken) {
      stage = "quota-complete";
      await completeWorkerQuota(
        env,
        "try-on",
        dedupeKey,
        reservationToken,
        completed,
      );
    } else {
      saveLocal(dedupeKey, completed);
    }
    return liveResponse(completed, startedAt, false);
  } catch (error) {
    logPaidRequestFailure("try-on", stage, error);
    if (env && reservationToken && dedupeKey) {
      await failWorkerQuota(env, "try-on", dedupeKey, reservationToken).catch(
        () => undefined,
      );
    }
    if (error instanceof InputError) {
      return jsonResponse({ error: error.message }, { status: error.status });
    }
    return fallback(
      isProviderAuthError(error)
        ? "Live fal authentication was rejected. Check the configured FAL_KEY."
        : "The live try-on was unavailable, so the prepared demo result was loaded.",
      startedAt,
    );
  }
}
