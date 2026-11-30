import { getFalClient, hasFalKey, withAbortTimeout } from "../fal";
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
import { workerLiveAccess, type RuntimeEnv } from "../runtime-env";
import { parseVisionJson, type GarmentAnalysis } from "../schemas";
import {
  isProviderAuthError,
  logPaidRequestFailure,
  type PaidRequestStage,
} from "../server-diagnostics";

const MAX_FILE_SIZE = 8 * 1024 * 1024;
const MAX_MULTIPART_SIZE = MAX_FILE_SIZE + 128 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const CACHE_TTL_MS = 50 * 60 * 1000;
const MAX_CACHE_ENTRIES = 12;

type AnalysisResult = {
  analysis: GarmentAnalysis;
  imageUrl: string;
  requestId: string;
  durationMs: number;
};

const globalCache = globalThis as typeof globalThis & {
  wardrobeVisionCache?: Map<string, AnalysisResult & { cachedAt: number }>;
};
const localCache =
  globalCache.wardrobeVisionCache ??
  (globalCache.wardrobeVisionCache = new Map());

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

function prepared(note: string, startedAt: number) {
  return jsonResponse({
    analysis: preparedAnalysis,
    imageUrl: null,
    evidence: {
      mode: "prepared",
      endpoint: "openrouter/router/vision",
      requestId: "demo-vision-prepared",
      durationMs: Date.now() - startedAt,
      note,
    },
  });
}

function validResult(value: unknown): value is AnalysisResult {
  if (!value || typeof value !== "object") return false;
  const result = value as Partial<AnalysisResult>;
  return (
    typeof result.imageUrl === "string" &&
    typeof result.requestId === "string" &&
    typeof result.durationMs === "number" &&
    Boolean(result.analysis)
  );
}

function liveResponse(result: AnalysisResult, startedAt: number, cached: boolean) {
  return jsonResponse({
    analysis: result.analysis,
    imageUrl: result.imageUrl,
    evidence: {
      mode: "live",
      endpoint: "openrouter/router/vision",
      requestId: result.requestId,
      durationMs: cached ? Date.now() - startedAt : result.durationMs,
      cached,
      outputUrl: result.imageUrl,
      note: cached
        ? "Reused the successful analysis; no new paid inference started."
        : undefined,
    },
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

function saveLocal(key: string, result: AnalysisResult) {
  while (localCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = [...localCache.entries()].sort(
      ([, a], [, b]) => a.cachedAt - b.cachedAt,
    )[0]?.[0];
    if (!oldest) break;
    localCache.delete(oldest);
  }
  localCache.set(key, { ...result, cachedAt: Date.now() });
}

export async function handleAnalyzeGarmentRequest(
  request: Request,
  env?: RuntimeEnv,
) {
  const startedAt = Date.now();
  let reservationToken: string | undefined;
  let dedupeKey: string | undefined;
  let stage: PaidRequestStage = "body";
  try {
    const bounded = await boundedRequestBody(request, MAX_MULTIPART_SIZE);
    if (bounded.response) return bounded.response;
    const safeRequest = bounded.request || request;
    const formData = await safeRequest.formData();
    stage = "validation";
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return jsonResponse({ error: "Choose an image to analyze." }, { status: 400 });
    }
    if (!ALLOWED_TYPES.has(file.type)) {
      return jsonResponse(
        { error: "Use a JPG, PNG, or WebP image." },
        { status: 415 },
      );
    }
    if (file.size > MAX_FILE_SIZE) {
      return jsonResponse(
        { error: "Keep the garment image under 8 MB." },
        { status: 413 },
      );
    }
    if (!(await hasExpectedImageSignature(file, file.type))) {
      return jsonResponse(
        { error: "The selected file is not a valid JPG, PNG, or WebP image." },
        { status: 415 },
      );
    }

    const liveAccess = workerLiveAccess(env);
    if (!hasFalKey(env)) {
      return prepared("Live garment analysis is not configured.", startedAt);
    }
    if (!liveAccess.allowed) {
      return prepared(
        liveAccess.reason === "disabled"
          ? "Live fal processing is disabled for this deployment."
          : "The durable fal quota guard is unavailable.",
        startedAt,
      );
    }

    const bytes = await file.arrayBuffer();
    dedupeKey = await sha256Hex(bytes);
    if (env) {
      stage = "quota";
      let decision = await reserveWorkerQuota(
        env,
        safeRequest,
        "vision",
        dedupeKey,
      );
      if (decision.state === "pending") {
        decision = await waitForWorkerResult(env, "vision", dedupeKey, 36_000);
      }
      if (decision.state === "cached" && validResult(decision.result)) {
        return liveResponse(decision.result, startedAt, true);
      }
      if (decision.state === "denied") {
        if (decision.reason === "rate") {
          return jsonResponse(
            { error: "Analysis limit reached. Try again in a few minutes." },
            {
              status: 429,
              headers: { "Retry-After": String(decision.retryAfterSeconds) },
            },
          );
        }
        return prepared(
          decision.reason === "daily-budget" ||
            decision.reason === "monthly-budget"
            ? "The live fal budget is currently exhausted."
            : "The durable fal quota guard is temporarily unavailable.",
          startedAt,
        );
      }
      if (decision.state !== "reserved") {
        return prepared(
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
        "analyze-garment",
        6,
        15 * 60 * 1000,
      );
      if (!rate.allowed) {
        return jsonResponse(
          { error: "Analysis limit reached. Try again in a few minutes." },
          {
            status: 429,
            headers: { "Retry-After": String(rate.retryAfterSeconds) },
          },
        );
      }
    }

    stage = "upload";
    const fal = getFalClient(env);
    const imageUrl = await fal.storage.upload(new File([bytes], file.name, {
      type: file.type,
    }), { lifecycle: { expiresIn: "1h" } });
    stage = "inference";
    const result = await withAbortTimeout(
      (signal) =>
        fal.subscribe("openrouter/router/vision", {
          abortSignal: signal,
          startTimeout: 20,
          storageSettings: { expiresIn: "1h" },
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
    const output = result.data as { output?: unknown };
    stage = "output-validation";
    if (typeof output.output !== "string") {
      throw new Error("fal vision returned an unexpected response.");
    }
    const completed: AnalysisResult = {
      analysis: parseVisionJson(output.output),
      imageUrl,
      requestId: result.requestId,
      durationMs: Date.now() - startedAt,
    };
    if (env && reservationToken) {
      stage = "quota-complete";
      await completeWorkerQuota(
        env,
        "vision",
        dedupeKey,
        reservationToken,
        completed,
      );
    } else {
      saveLocal(dedupeKey, completed);
    }
    return liveResponse(completed, startedAt, false);
  } catch (error) {
    logPaidRequestFailure("vision", stage, error);
    if (env && reservationToken && dedupeKey) {
      await failWorkerQuota(env, "vision", dedupeKey, reservationToken).catch(
        () => undefined,
      );
    }
    return prepared(
      isProviderAuthError(error)
        ? "Live fal authentication was rejected. Check the configured FAL_KEY."
        : "Live analysis was unavailable, so editable estimated metadata was loaded.",
      startedAt,
    );
  }
}
