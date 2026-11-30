export type AssetBinding = {
  fetch(request: Request): Promise<Response>;
};

export type DurableObjectIdLike = object;

export type DurableObjectStubLike = {
  fetch(request: Request): Promise<Response>;
};

export type DurableObjectNamespaceLike = {
  idFromName(name: string): DurableObjectIdLike;
  get(id: DurableObjectIdLike): DurableObjectStubLike;
};

export type RuntimeEnv = {
  ASSETS?: AssetBinding;
  FAL_KEY?: string;
  FAL_LIVE_ENABLED?: string;
  FAL_QUOTA?: DurableObjectNamespaceLike;
  FAL_DAILY_BUDGET_UNITS?: string;
  FAL_MONTHLY_BUDGET_UNITS?: string;
  FAL_VISION_COST_UNITS?: string;
  FAL_TRYON_COST_UNITS?: string;
  DEMO_PERSON_IMAGE_URL?: string;
  DEMO_PERSON_IMAGE_PATH?: string;
};

export type RouteContext = {
  env?: RuntimeEnv;
};

type ProcessLike = {
  env?: Record<string, string | undefined>;
  cwd?: () => string;
};

function localProcess(): ProcessLike | undefined {
  return (globalThis as typeof globalThis & { process?: ProcessLike }).process;
}

export function runtimeValue(
  env: RuntimeEnv | undefined,
  key: keyof RuntimeEnv,
) {
  const workerValue = env?.[key];
  if (typeof workerValue === "string") return workerValue;
  return localProcess()?.env?.[key];
}

export function localWorkingDirectory() {
  return localProcess()?.cwd?.();
}

export function isWorkerRequest(context?: RouteContext) {
  return Boolean(context?.env);
}

export function workerLiveAccess(env: RuntimeEnv | undefined) {
  if (!env) return { allowed: true, reason: "local" as const };
  if (env.FAL_LIVE_ENABLED !== "true") {
    return { allowed: false, reason: "disabled" as const };
  }
  if (!env.FAL_QUOTA) {
    return { allowed: false, reason: "quota-unavailable" as const };
  }
  return { allowed: true, reason: "enabled" as const };
}
