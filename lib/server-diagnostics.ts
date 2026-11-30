export type PaidRequestStage =
  | "body"
  | "validation"
  | "quota"
  | "upload"
  | "inference"
  | "output-validation"
  | "quota-complete";

type ErrorShape = {
  name?: unknown;
  status?: unknown;
  code?: unknown;
  requestId?: unknown;
  timeoutType?: unknown;
};

function safeToken(value: unknown, maximum = 96) {
  return typeof value === "string" &&
    value.length > 0 &&
    value.length <= maximum &&
    /^[a-z0-9_.:-]+$/i.test(value)
    ? value
    : undefined;
}

export function providerStatus(error: unknown) {
  const status = (error as ErrorShape | null)?.status;
  return typeof status === "number" &&
    Number.isInteger(status) &&
    status >= 100 &&
    status <= 599
    ? status
    : undefined;
}

export function isProviderAuthError(error: unknown) {
  const status = providerStatus(error);
  return status === 401 || status === 403;
}

/** Logs metadata only. It deliberately never reads message, body, stack, or URL. */
export function logPaidRequestFailure(
  operation: "vision" | "try-on",
  stage: PaidRequestStage,
  error: unknown,
) {
  const value = (error && typeof error === "object" ? error : {}) as ErrorShape;
  const name = safeToken(value.name, 48) || "UnknownError";
  console.error(
    JSON.stringify({
      event: "paid_provider_failure",
      operation,
      stage,
      errorName: name,
      providerStatus: providerStatus(error),
      providerCode: safeToken(value.code, 64),
      providerRequestId: safeToken(value.requestId, 128),
      timeoutType: safeToken(value.timeoutType, 32),
      aborted: name === "AbortError",
    }),
  );
}
