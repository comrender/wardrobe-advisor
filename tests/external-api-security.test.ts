import { afterEach, describe, expect, it, vi } from "vitest";

import {
  boundedRequestBody,
  hasExpectedImageSignature,
} from "../lib/http";
import { FalQuotaDurableObject } from "../lib/quota-worker";
import { handleWeatherRequest } from "../lib/external-api/weather";
import { handleTryOnRequest } from "../lib/external-api/try-on";
import {
  isProviderAuthError,
  logPaidRequestFailure,
} from "../lib/server-diagnostics";

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
]);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("bounded uploads", () => {
  it("rejects a streamed body without relying on Content-Length", async () => {
    const request = new Request("https://example.test/upload", {
      method: "POST",
      body: new Uint8Array(32),
    });
    const bounded = await boundedRequestBody(request, 16);
    expect(bounded.response?.status).toBe(413);
  });

  it("requires the declared image MIME type to match its bytes", async () => {
    const png = new Blob([PNG], { type: "image/png" });
    expect(await hasExpectedImageSignature(png, "image/png")).toBe(true);
    expect(await hasExpectedImageSignature(png, "image/jpeg")).toBe(false);
  });

  it("accepts an inline garment image before the Worker live guard", async () => {
    const form = new FormData();
    form.set("clothingImageUrl", "https://v3.fal.media/expired.png");
    form.set(
      "clothingImage",
      new File([PNG], "saved-garment.png", { type: "image/png" }),
    );
    const response = await handleTryOnRequest(
      new Request("https://example.test/api/try-on", {
        method: "POST",
        body: form,
      }),
      { FAL_KEY: "configured", FAL_LIVE_ENABLED: "false" },
    );
    expect(response.status).toBe(200);
    expect((await response.json()).evidence.note).toMatch(/disabled/i);
  });
});

describe("safe paid-provider diagnostics", () => {
  it("logs status and stage without message, body, key, or URL", () => {
    const error = {
      name: "ApiError",
      status: 401,
      code: "unauthorized",
      requestId: "req_123",
      message: "secret-key https://private.example/image.png",
      body: { detail: "secret provider body" },
    };
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    logPaidRequestFailure("vision", "upload", error);

    const logged = consoleError.mock.calls[0]?.[0] as string;
    expect(JSON.parse(logged)).toMatchObject({
      operation: "vision",
      stage: "upload",
      providerStatus: 401,
      providerCode: "unauthorized",
      providerRequestId: "req_123",
    });
    expect(logged).not.toContain("secret-key");
    expect(logged).not.toContain("private.example");
    expect(logged).not.toContain("provider body");
    expect(isProviderAuthError(error)).toBe(true);
  });
});

describe("private weather proxy", () => {
  it("rounds coordinates before forwarding them", async () => {
    let upstreamUrl = "";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL | RequestInfo) => {
        upstreamUrl = String(input);
        return Response.json({
          current: {
            temperature_2m: 28.4,
            weather_code: 0,
            time: "2026-11-30T12:00",
          },
        });
      }),
    );
    const response = await handleWeatherRequest(
      new Request(
        "https://example.test/api/weather?latitude=44.426812&longitude=26.102511",
      ),
    );
    expect(response.status).toBe(200);
    expect(new URL(upstreamUrl).searchParams.get("latitude")).toBe("44.43");
    expect(new URL(upstreamUrl).searchParams.get("longitude")).toBe("26.1");
    expect((await response.json()).location).toBe(
      "Approximate current location",
    );
  });

  it("uses the prepared scenario when upstream readings are null", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          current: { temperature_2m: null, weather_code: null },
        }),
      ),
    );
    const response = await handleWeatherRequest(
      new Request("https://example.test/api/weather"),
    );
    expect(await response.json()).toMatchObject({
      temperatureC: 35,
      fallback: true,
    });
  });
});

class MemoryStorage {
  value: unknown;

  async get<T>() {
    return this.value as T | undefined;
  }

  async put<T>(_key: string, value: T) {
    this.value = value;
  }

  async transaction<T>(
    callback: (tx: {
      get<V>(key: string): Promise<V | undefined>;
      put<V>(key: string, value: V): Promise<void>;
    }) => Promise<T>,
  ) {
    return callback(this);
  }
}

const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);
const IDENTITY = "c".repeat(64);

function quotaRequest(dedupeKey: string, dailyBudgetUnits = 8) {
  return new Request("https://quota.internal/reserve", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      operation: "vision",
      dedupeKey,
      identity: IDENTITY,
      costUnits: 1,
      dailyBudgetUnits,
      monthlyBudgetUnits: 60,
      rateLimit: 100,
      rateWindowMs: 900_000,
    }),
  });
}

describe("durable fal quota", () => {
  it("deduplicates pending and completed paid work", async () => {
    const quota = new FalQuotaDurableObject({
      storage: new MemoryStorage(),
    });
    const first = await (await quota.fetch(quotaRequest(HASH_A))).json();
    expect(first.state).toBe("reserved");
    expect(
      (await (await quota.fetch(quotaRequest(HASH_A))).json()).state,
    ).toBe("pending");

    await quota.fetch(
      new Request("https://quota.internal/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operation: "vision",
          dedupeKey: HASH_A,
          token: first.token,
          result: { requestId: "one" },
        }),
      }),
    );
    const cached = await (await quota.fetch(quotaRequest(HASH_A))).json();
    expect(cached).toMatchObject({
      state: "cached",
      result: { requestId: "one" },
    });
  });

  it("enforces the durable daily budget before a second paid job", async () => {
    const quota = new FalQuotaDurableObject({
      storage: new MemoryStorage(),
    });
    expect(
      (await (await quota.fetch(quotaRequest(HASH_A, 1))).json()).state,
    ).toBe("reserved");
    expect(
      await (await quota.fetch(quotaRequest(HASH_B, 1))).json(),
    ).toMatchObject({ state: "denied", reason: "daily-budget" });
  });
});
