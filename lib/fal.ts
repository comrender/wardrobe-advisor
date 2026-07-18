import { fal } from "@fal-ai/client";

let configured = false;

export function hasFalKey() {
  return Boolean(process.env.FAL_KEY?.trim());
}

export function getFalClient() {
  if (!hasFalKey()) {
    throw new Error("FAL_KEY is not configured.");
  }

  if (!configured) {
    fal.config({ credentials: process.env.FAL_KEY });
    configured = true;
  }

  return fal;
}

export function isPublicImageUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function isFalHostedImageUrl(value: unknown): value is string {
  if (!isPublicImageUrl(value)) return false;
  const hostname = new URL(value).hostname.toLowerCase();
  return hostname === "fal.media" || hostname.endsWith(".fal.media");
}

export async function withTimeout<T>(
  task: Promise<T>,
  timeoutMs: number,
): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task,
      new Promise<T>((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error("fal request timed out.")),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}
