import { createFalClient } from "@fal-ai/client";

import { runtimeValue, type RuntimeEnv } from "./runtime-env";

export function falKey(env?: RuntimeEnv) {
  return runtimeValue(env, "FAL_KEY")?.trim();
}

export function hasFalKey(env?: RuntimeEnv) {
  return Boolean(falKey(env));
}

export function getFalClient(env?: RuntimeEnv) {
  const credentials = falKey(env);
  if (!credentials) {
    throw new Error("FAL_KEY is not configured.");
  }
  return createFalClient({ credentials });
}

export function isPublicImageUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

export function isFalHostedImageUrl(value: unknown) {
  if (!isPublicImageUrl(value)) return false;
  const hostname = new URL(value).hostname.toLowerCase();
  return hostname === "fal.media" || hostname.endsWith(".fal.media");
}

export async function withAbortTimeout<T>(
  task: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(new Error("fal request timed out.")),
    timeoutMs,
  );
  try {
    return await task(controller.signal);
  } finally {
    clearTimeout(timeout);
  }
}
