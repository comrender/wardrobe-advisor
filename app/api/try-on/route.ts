import { handleTryOnRequest } from "@/lib/external-api/try-on";

export function POST(request: Request) {
  return handleTryOnRequest(request);
}
