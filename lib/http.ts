export function jsonResponse(
  body: unknown,
  init: ResponseInit = {},
): Response {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(JSON.stringify(body), { ...init, headers });
}

export function rejectOversizedBody(
  request: Request,
  maximumBytes: number,
): Response | null {
  const value = request.headers.get("content-length");
  if (!value) return null;
  const size = Number(value);
  if (!Number.isFinite(size) || size < 0 || size > maximumBytes) {
    return jsonResponse(
      { error: "The uploaded request is too large." },
      { status: 413 },
    );
  }
  return null;
}

export async function boundedRequestBody(
  request: Request,
  maximumBytes: number,
): Promise<{ request?: Request; response?: Response }> {
  const headerRejection = rejectOversizedBody(request, maximumBytes);
  if (headerRejection) return { response: headerRejection };
  if (!request.body) return { request };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maximumBytes) {
      await reader.cancel().catch(() => undefined);
      return {
        response: jsonResponse(
          { error: "The uploaded request is too large." },
          { status: 413 },
        ),
      };
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const headers = new Headers(request.headers);
  headers.delete("Content-Length");
  return {
    request: new Request(request.url, {
      method: request.method,
      headers,
      body: bytes,
    }),
  };
}

export async function imageMimeFromSignature(file: Blob) {
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png =
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a;
  const webp =
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;
  if (jpeg) return "image/jpeg";
  if (png) return "image/png";
  if (webp) return "image/webp";
  return null;
}

export async function hasExpectedImageSignature(file: Blob, mimeType?: string) {
  const detected = await imageMimeFromSignature(file);
  return Boolean(detected && (!mimeType || detected === mimeType));
}

export async function sha256Hex(value: ArrayBuffer | string) {
  const bytes =
    typeof value === "string" ? new TextEncoder().encode(value) : value;
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
