import { handleAnalyzeGarmentRequest } from "@/lib/external-api/analyze-garment";

export function POST(request: Request) {
  return handleAnalyzeGarmentRequest(request);
}
