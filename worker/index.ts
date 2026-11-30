import { POST as recommend } from "../app/api/recommend/route";
import { handleWeatherRequest } from "../lib/external-api/weather";
import { handleAnalyzeGarmentRequest } from "../lib/external-api/analyze-garment";
import { handleTryOnRequest } from "../lib/external-api/try-on";
import type { AssetBinding, RuntimeEnv } from "../lib/runtime-env";

export { FalQuotaDurableObject } from "../lib/quota-worker";

type WorkerEnv = RuntimeEnv & {
  ASSETS: AssetBinding;
  RECOMMEND_LIMIT: { limit(input: { key: string }): Promise<{ success: boolean }> };
};

const worker = {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    const routes = {
      "/api/recommend": { method: "POST", handle: recommend },
      "/api/weather": { method: "GET", handle: handleWeatherRequest },
      "/api/analyze-garment": { method: "POST", handle: handleAnalyzeGarmentRequest },
      "/api/try-on": { method: "POST", handle: handleTryOnRequest },
    };
    const route = routes[url.pathname as keyof typeof routes];
    if (!route) return Response.json({ error: "Unknown endpoint." }, { status: 404 });
    if (request.method !== route.method) {
      return Response.json({ error: "Unsupported method." }, { status: 405, headers: { Allow: route.method } });
    }
    if (request.method === "POST") {
      const origin = request.headers.get("Origin");
      if (origin && origin !== url.origin) return Response.json({ error: "Origin mismatch." }, { status: 403 });
    }
    if (url.pathname === "/api/recommend") {
      const identity = request.headers.get("CF-Connecting-IP") ?? "unknown";
      if (!(await env.RECOMMEND_LIMIT.limit({ key: identity })).success) {
        return Response.json({ error: "Please try again in a minute." }, { status: 429, headers: { "Retry-After": "60" } });
      }
    }
    return route.handle(request, env);
  },
};

export default worker;
