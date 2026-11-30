import { describe, expect, it } from "vitest";
import wardrobeJson from "../data/wardrobe.json";
import { POST } from "../app/api/recommend/route";

const context = {
  temperatureC: 35,
  condition: "Sunny",
  event: "Client design review",
  intent: "Walk to a cold office and look creative but professional",
};

const requestFor = (body: unknown) =>
  new Request("http://localhost/api/recommend", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

describe("recommendation route", () => {
  it("returns the actual feedback-adjusted context", async () => {
    const response = await POST(
      requestFor({ wardrobe: wardrobeJson, context, feedback: ["too-formal"] }),
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.context.constraints.targetFormality).toBe(3);
    expect(body.outfits[0].reasons.join(" ")).toContain("3/5 event target");
  });

  it("rejects malformed and oversized wardrobes", async () => {
    const malformed = await POST(
      requestFor({ wardrobe: [{ id: "only-an-id" }], context, feedback: [] }),
    );
    expect(malformed.status).toBe(400);

    const tooMany = await POST(
      requestFor({
        wardrobe: Array.from({ length: 151 }, (_, index) => ({
          ...wardrobeJson[0],
          id: `garment-${index}`,
        })),
        context,
        feedback: [],
      }),
    );
    expect(tooMany.status).toBe(400);
  });

  it("enforces the byte limit when Content-Length is absent", async () => {
    const request = new Request("http://localhost/api/recommend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ padding: "x".repeat(513 * 1024) }),
    });
    request.headers.delete("content-length");
    const response = await POST(request);
    expect(response.status).toBe(413);
  });
});
