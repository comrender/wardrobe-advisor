import { sha256Hex } from "./http";
import type { RuntimeEnv } from "./runtime-env";

type StorageTransaction = {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
};

type DurableStorage = StorageTransaction & {
  transaction<T>(callback: (tx: StorageTransaction) => Promise<T>): Promise<T>;
};

type DurableState = { storage: DurableStorage };
type RateEntry = { count: number; resetAt: number };
type JobEntry = {
  status: "pending" | "complete" | "failed";
  token: string;
  expiresAt: number;
  result?: unknown;
};
type StoredState = {
  day: string;
  month: string;
  dailySpentUnits: number;
  monthlySpentUnits: number;
  rates: Record<string, RateEntry>;
  jobs: Record<string, JobEntry>;
};

type ReserveInput = {
  operation: PaidOperation;
  dedupeKey: string;
  identity: string;
  costUnits: number;
  dailyBudgetUnits: number;
  monthlyBudgetUnits: number;
  rateLimit: number;
  rateWindowMs: number;
};

export type PaidOperation = "vision" | "try-on";
export type QuotaDecision =
  | { state: "reserved"; token: string }
  | { state: "cached"; result: unknown }
  | { state: "pending" }
  | {
      state: "denied";
      reason: "rate" | "daily-budget" | "monthly-budget" | "unavailable";
      retryAfterSeconds: number;
    };

const STATE_KEY = "fal-quota-state-v1";
const RESULT_TTL_MS = 50 * 60 * 1000;
const PENDING_TTL_MS = 2 * 60 * 1000;
const FAILED_TTL_MS = 30 * 1000;
const MAX_RATE_ENTRIES = 2_048;
const MAX_JOB_ENTRIES = 256;

function period(now: number) {
  const date = new Date(now).toISOString();
  return { day: date.slice(0, 10), month: date.slice(0, 7) };
}

function emptyState(now: number): StoredState {
  return {
    ...period(now),
    dailySpentUnits: 0,
    monthlySpentUnits: 0,
    rates: {},
    jobs: {},
  };
}

function validInt(value: unknown, min: number, max: number) {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

function parseReserve(value: unknown): ReserveInput | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Partial<ReserveInput>;
  if (input.operation !== "vision" && input.operation !== "try-on") return null;
  if (!/^[a-f0-9]{64}$/.test(input.dedupeKey || "")) return null;
  if (!/^[a-f0-9]{64}$/.test(input.identity || "")) return null;
  if (!validInt(input.costUnits, 1, 1_000)) return null;
  if (!validInt(input.dailyBudgetUnits, 1, 100_000)) return null;
  if (!validInt(input.monthlyBudgetUnits, 1, 1_000_000)) return null;
  if (!validInt(input.rateLimit, 1, 1_000)) return null;
  if (!validInt(input.rateWindowMs, 1_000, 86_400_000)) return null;
  return input as ReserveInput;
}

function prune(state: StoredState, now: number) {
  for (const [key, value] of Object.entries(state.rates)) {
    if (value.resetAt <= now) delete state.rates[key];
  }
  for (const [key, value] of Object.entries(state.jobs)) {
    if (value.expiresAt <= now) delete state.jobs[key];
  }
  trimOldest(state.rates, MAX_RATE_ENTRIES, (entry) => entry.resetAt);
  trimOldest(state.jobs, MAX_JOB_ENTRIES, (entry) => entry.expiresAt);
}

function trimOldest<T>(
  entries: Record<string, T>,
  maximum: number,
  expiry: (entry: T) => number,
) {
  const excess = Object.keys(entries).length - maximum + 1;
  if (excess <= 0) return;
  const oldest = Object.entries(entries)
    .sort(([, a], [, b]) => expiry(a) - expiry(b))
    .slice(0, excess);
  for (const [key] of oldest) delete entries[key];
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

/**
 * Cloudflare binding: Durable Object namespace `FAL_QUOTA` with this class,
 * addressed through `idFromName("global")` to serialize all paid requests.
 */
export class FalQuotaDurableObject {
  constructor(private readonly state: DurableState) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/reserve") {
      const input = parseReserve(await request.json().catch(() => null));
      return input
        ? json(await this.reserve(input))
        : json({ error: "Invalid quota request." }, 400);
    }
    if (request.method === "POST" && url.pathname === "/complete") {
      const body = (await request.json().catch(() => null)) as Completion | null;
      if (!validCompletion(body, true)) {
        return json({ error: "Invalid completion request." }, 400);
      }
      const validBody = body as Completion & {
        operation: PaidOperation;
        dedupeKey: string;
        token: string;
      };
      return json(
        await this.finish(
          `${validBody.operation}:${validBody.dedupeKey}`,
          validBody.token,
          "complete",
          validBody.result,
        ),
      );
    }
    if (request.method === "POST" && url.pathname === "/fail") {
      const body = (await request.json().catch(() => null)) as Completion | null;
      if (!validCompletion(body, false)) {
        return json({ error: "Invalid failure request." }, 400);
      }
      const validBody = body as Completion & {
        operation: PaidOperation;
        dedupeKey: string;
        token: string;
      };
      return json(
        await this.finish(
          `${validBody.operation}:${validBody.dedupeKey}`,
          validBody.token,
          "failed",
        ),
      );
    }
    if (request.method === "GET" && url.pathname === "/lookup") {
      const operation = url.searchParams.get("operation");
      const key = url.searchParams.get("dedupeKey");
      if (!/^(vision|try-on)$/.test(operation || "") || !isHash(key)) {
        return json({ error: "Invalid lookup request." }, 400);
      }
      return json(await this.lookup(`${operation}:${key}`));
    }
    return json({ error: "Not found." }, 404);
  }

  private async reserve(input: ReserveInput): Promise<QuotaDecision> {
    const now = Date.now();
    return this.state.storage.transaction(async (tx) => {
      const state = (await tx.get<StoredState>(STATE_KEY)) || emptyState(now);
      const current = period(now);
      if (state.month !== current.month) {
        state.month = current.month;
        state.monthlySpentUnits = 0;
      }
      if (state.day !== current.day) {
        state.day = current.day;
        state.dailySpentUnits = 0;
      }
      prune(state, now);

      const rateKey = `${input.operation}:${input.identity}`;
      const rate = state.rates[rateKey];
      if (rate && rate.count >= input.rateLimit) {
        await tx.put(STATE_KEY, state);
        return {
          state: "denied",
          reason: "rate",
          retryAfterSeconds: Math.max(1, Math.ceil((rate.resetAt - now) / 1000)),
        };
      }
      state.rates[rateKey] = rate
        ? { ...rate, count: rate.count + 1 }
        : { count: 1, resetAt: now + input.rateWindowMs };

      const jobKey = `${input.operation}:${input.dedupeKey}`;
      const job = state.jobs[jobKey];
      if (job?.status === "complete") {
        await tx.put(STATE_KEY, state);
        return { state: "cached", result: job.result };
      }
      if (job?.status === "pending") {
        await tx.put(STATE_KEY, state);
        return { state: "pending" };
      }
      if (state.dailySpentUnits + input.costUnits > input.dailyBudgetUnits) {
        await tx.put(STATE_KEY, state);
        return {
          state: "denied",
          reason: "daily-budget",
          retryAfterSeconds: secondsUntilNextDay(now),
        };
      }
      if (state.monthlySpentUnits + input.costUnits > input.monthlyBudgetUnits) {
        await tx.put(STATE_KEY, state);
        return {
          state: "denied",
          reason: "monthly-budget",
          retryAfterSeconds: secondsUntilNextMonth(now),
        };
      }

      const token = crypto.randomUUID();
      state.dailySpentUnits += input.costUnits;
      state.monthlySpentUnits += input.costUnits;
      state.jobs[jobKey] = {
        status: "pending",
        token,
        expiresAt: now + PENDING_TTL_MS,
      };
      await tx.put(STATE_KEY, state);
      return { state: "reserved", token };
    });
  }

  private async finish(
    jobKey: string,
    token: string,
    status: "complete" | "failed",
    result?: unknown,
  ) {
    const now = Date.now();
    return this.state.storage.transaction(async (tx) => {
      const state = (await tx.get<StoredState>(STATE_KEY)) || emptyState(now);
      const job = state.jobs[jobKey];
      if (!job || job.status !== "pending" || job.token !== token) {
        return { updated: false };
      }
      state.jobs[jobKey] = {
        status,
        token,
        result: status === "complete" ? result : undefined,
        expiresAt: now + (status === "complete" ? RESULT_TTL_MS : FAILED_TTL_MS),
      };
      await tx.put(STATE_KEY, state);
      return { updated: true };
    });
  }

  private async lookup(jobKey: string): Promise<QuotaDecision> {
    const now = Date.now();
    const state = (await this.state.storage.get<StoredState>(STATE_KEY)) ||
      emptyState(now);
    const job = state.jobs[jobKey];
    if (!job || job.expiresAt <= now || job.status === "failed") {
      return { state: "denied", reason: "unavailable", retryAfterSeconds: 1 };
    }
    return job.status === "complete"
      ? { state: "cached", result: job.result }
      : { state: "pending" };
  }
}

type Completion = {
  operation?: string;
  dedupeKey?: string;
  token?: string;
  result?: unknown;
};

function isHash(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

function validCompletion(value: Completion | null, hasResult: boolean) {
  if (!value || !/^(vision|try-on)$/.test(value.operation || "")) return false;
  if (!isHash(value.dedupeKey) || typeof value.token !== "string") return false;
  return !hasResult || JSON.stringify(value.result).length <= 64_000;
}

function secondsUntilNextDay(now: number) {
  const date = new Date(now);
  const reset = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate() + 1,
  );
  return Math.max(1, Math.ceil((reset - now) / 1000));
}

function secondsUntilNextMonth(now: number) {
  const date = new Date(now);
  const reset = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
  return Math.max(1, Math.ceil((reset - now) / 1000));
}

function boundedInt(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number,
) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= min && parsed <= max
    ? parsed
    : fallback;
}

function quotaStub(env: RuntimeEnv) {
  return env.FAL_QUOTA?.get(env.FAL_QUOTA.idFromName("global")) || null;
}

async function trustedIdentity(request: Request) {
  const address = request.headers.get("cf-connecting-ip")?.trim() || "unknown";
  return sha256Hex(address.slice(0, 128));
}

export async function reserveWorkerQuota(
  env: RuntimeEnv,
  request: Request,
  operation: PaidOperation,
  dedupeKey: string,
): Promise<QuotaDecision> {
  const target = quotaStub(env);
  if (!target) {
    return { state: "denied", reason: "unavailable", retryAfterSeconds: 60 };
  }
  const response = await target.fetch(
    new Request("https://quota.internal/reserve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        operation,
        dedupeKey,
        identity: await trustedIdentity(request),
        costUnits:
          operation === "vision"
            ? boundedInt(env.FAL_VISION_COST_UNITS, 1, 1, 1_000)
            : boundedInt(env.FAL_TRYON_COST_UNITS, 1, 1, 1_000),
        dailyBudgetUnits: boundedInt(env.FAL_DAILY_BUDGET_UNITS, 8, 1, 100_000),
        monthlyBudgetUnits: boundedInt(
          env.FAL_MONTHLY_BUDGET_UNITS,
          60,
          1,
          1_000_000,
        ),
        rateLimit: operation === "vision" ? 6 : 4,
        rateWindowMs: 15 * 60 * 1000,
      }),
    }),
  );
  return response.ok
    ? ((await response.json()) as QuotaDecision)
    : { state: "denied", reason: "unavailable", retryAfterSeconds: 60 };
}

async function updateJob(
  env: RuntimeEnv,
  action: "complete" | "fail",
  operation: PaidOperation,
  dedupeKey: string,
  token: string,
  result?: unknown,
) {
  await quotaStub(env)?.fetch(
    new Request(`https://quota.internal/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operation, dedupeKey, token, result }),
    }),
  );
}

export const completeWorkerQuota = (
  env: RuntimeEnv,
  operation: PaidOperation,
  dedupeKey: string,
  token: string,
  result: unknown,
) => updateJob(env, "complete", operation, dedupeKey, token, result);

export const failWorkerQuota = (
  env: RuntimeEnv,
  operation: PaidOperation,
  dedupeKey: string,
  token: string,
) => updateJob(env, "fail", operation, dedupeKey, token);

export async function waitForWorkerResult(
  env: RuntimeEnv,
  operation: PaidOperation,
  dedupeKey: string,
  maximumWaitMs: number,
): Promise<QuotaDecision> {
  const target = quotaStub(env);
  if (!target) {
    return { state: "denied", reason: "unavailable", retryAfterSeconds: 60 };
  }
  const deadline = Date.now() + maximumWaitMs;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    const url = new URL("https://quota.internal/lookup");
    url.searchParams.set("operation", operation);
    url.searchParams.set("dedupeKey", dedupeKey);
    const response = await target.fetch(new Request(url));
    if (!response.ok) break;
    const decision = (await response.json()) as QuotaDecision;
    if (decision.state !== "pending") return decision;
  }
  return { state: "denied", reason: "unavailable", retryAfterSeconds: 1 };
}
