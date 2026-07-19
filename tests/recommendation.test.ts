import { describe, expect, it } from "vitest";
import wardrobeJson from "../data/wardrobe.json";
import { contextWithFeedback, normalizeContext } from "../lib/context";
import {
  generateValidOutfits,
  recommendOutfits,
  scoreOutfit,
} from "../lib/scoring";
import { selectPreviewGarment } from "../lib/preview";
import { weatherConditionFromCode } from "../lib/weather";
import type { Garment, Outfit } from "../lib/types";

const wardrobe = wardrobeJson as Garment[];
const demoInput = {
  temperatureC: 35,
  condition: "Sunny",
  event: "Client design review at 2 PM",
  intent:
    "I will walk for 20 minutes. The office has strong air conditioning. Make me look creative but professional.",
};

describe("normalizeContext", () => {
  it("extracts the prepared scenario into explicit constraints", () => {
    const context = normalizeContext(demoInput);

    expect(context.constraints).toEqual({
      targetFormality: 4,
      heatPriority: 5,
      walkingComfort: true,
      indoorLayer: true,
      styleKeywords: ["creative", "professional"],
    });
  });

  it("recognizes formal, casual, walking and cool-interior language", () => {
    expect(
      normalizeContext({
        temperatureC: 18,
        condition: "Cloudy",
        event: "Formal gala",
        intent: "Minimal and polished",
      }).constraints.targetFormality,
    ).toBe(5);
    const casual = normalizeContext({
      temperatureC: 25,
      condition: "Clear",
      event: "Casual coffee",
      intent: "Easy outfit for a 2 km walk in a cold office",
    });
    expect(casual.constraints.targetFormality).toBe(2);
    expect(casual.constraints.walkingComfort).toBe(true);
    expect(casual.constraints.indoorLayer).toBe(true);
  });

  it("applies feedback immutably and clamps constraint values", () => {
    const original = normalizeContext(demoInput);
    const adjusted = contextWithFeedback(original, [
      "too-formal",
      "too-warm",
      "more-creative",
    ]);

    expect(adjusted.constraints.targetFormality).toBe(3);
    expect(adjusted.constraints.heatPriority).toBe(5);
    expect(adjusted.constraints.styleKeywords).toContain("creative");
    expect(original.constraints.targetFormality).toBe(4);
  });
});

describe("valid combination generation", () => {
  it("uses exactly a top, bottom and shoes, with only light optional layers", () => {
    const context = normalizeContext(demoInput);
    const combinations = generateValidOutfits(wardrobe, context);

    expect(combinations.length).toBeGreaterThanOrEqual(3);
    expect(combinations.some((item) => !item.layer)).toBe(true);
    expect(combinations.some((item) => item.layer)).toBe(true);
    for (const combination of combinations) {
      expect(combination.top.category).toBe("top");
      expect(combination.bottom.category).toBe("bottom");
      expect(combination.shoes.category).toBe("shoes");
      if (combination.layer) {
        expect(combination.layer.category).toBe("layer");
        expect(combination.layer.warmth).toBeLessThanOrEqual(2);
      }
    }
  });

  it("filters laundry, inactive and snug garments", () => {
    const context = normalizeContext(demoInput);
    const combinations = generateValidOutfits(wardrobe, context);
    const ids = combinations.flatMap((combination) => [
      combination.top.id,
      combination.bottom.id,
      combination.shoes.id,
      combination.layer?.id,
    ]);

    expect(ids).not.toContain("white-trainers");
    expect(ids).not.toContain("charcoal-blazer");

    const inactive = {
      ...wardrobe.find((item) => item.id === "black-loafers")!,
      id: "inactive-shoes",
      availability: "inactive" as const,
    };
    expect(
      generateValidOutfits([...wardrobe, inactive], context).flatMap((item) =>
        item.shoes.id,
      ),
    ).not.toContain("inactive-shoes");
  });

  it("does not add a layer unless indoor layering is requested", () => {
    const context = normalizeContext({
      ...demoInput,
      intent: "Creative and professional with a 20 minute walk",
    });
    expect(context.constraints.indoorLayer).toBe(false);
    expect(
      generateValidOutfits(wardrobe, context).every((item) => !item.layer),
    ).toBe(true);
  });

  it("rejects unknown-fit garments after doesnt-fit feedback", () => {
    const context = normalizeContext(demoInput);
    const ids = generateValidOutfits(wardrobe, context, ["doesnt-fit"]).map(
      (item) => item.top.id,
    );
    expect(ids).not.toContain("cobalt-pleat-top");
  });
});

describe("scoring and recommendations", () => {
  it("uses the documented weighted total and exposes every component", () => {
    const context = normalizeContext(demoInput);
    const candidate = generateValidOutfits(wardrobe, context)[0];
    const scored = scoreOutfit(candidate, context);
    const b = scored.scoreBreakdown;
    const expected =
      b.weather * 0.3 +
      b.occasion * 0.25 +
      b.color * 0.2 +
      b.intent * 0.15 +
      b.completeness * 0.1;

    expect(scored.totalScore).toBeCloseTo(expected, 1);
    expect(Object.keys(b).sort()).toEqual(
      ["weather", "occasion", "color", "intent", "completeness"].sort(),
    );
    Object.values(b).forEach((score) => {
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(100);
    });
  });

  it("returns three deterministic, distinct, labeled and evidenced outfits", () => {
    const first = recommendOutfits(wardrobe, demoInput);
    const second = recommendOutfits(wardrobe, demoInput);

    expect(first).toEqual(second);
    expect(first).toHaveLength(3);
    expect(first.map((item) => item.label)).toEqual([
      "Best match",
      "More expressive",
      "Most comfortable",
    ]);
    expect(new Set(first.map((item) => item.id)).size).toBe(3);
    first.forEach((outfit) => {
      expect(outfit.garmentIds.length).toBeGreaterThanOrEqual(3);
      expect(outfit.garmentIds.length).toBeLessThanOrEqual(4);
      expect(outfit.reasons.length).toBeGreaterThanOrEqual(2);
      expect(outfit.reasons.join(" ")).toMatch(/breathability/i);
      expect(outfit.reasons.join(" ")).toMatch(/formality/i);
    });
  });

  it("reranks in response to all feedback flags", () => {
    const baseline = recommendOutfits(wardrobe, demoInput);
    const warmer = recommendOutfits(wardrobe, demoInput, ["too-warm"]);
    const informal = recommendOutfits(wardrobe, demoInput, ["too-formal"]);
    const creative = recommendOutfits(wardrobe, demoInput, ["more-creative"]);
    const fit = recommendOutfits(wardrobe, demoInput, ["doesnt-fit"]);

    expect(warmer).not.toEqual(baseline);
    expect(informal).not.toEqual(baseline);
    expect(creative).not.toEqual(baseline);
    expect(
      fit.every((outfit) => !outfit.garmentIds.includes("cobalt-pleat-top")),
    ).toBe(true);
  });

  it("gracefully returns no recommendations when required categories are absent", () => {
    expect(
      recommendOutfits(
        wardrobe.filter((item) => item.category !== "shoes"),
        demoInput,
      ),
    ).toEqual([]);
  });
});

describe("single-garment preview selection", () => {
  const outfit: Outfit = {
    id: "preview-outfit",
    garmentIds: ["ivory-camp-shirt", "navy-trousers", "black-loafers"],
    totalScore: 90,
    scoreBreakdown: {
      weather: 90,
      occasion: 90,
      color: 90,
      intent: 90,
      completeness: 90,
    },
    title: "Preview test",
    label: "Best match",
    reasons: [],
  };

  it("falls back to the selected top for prepared outfits", () => {
    expect(selectPreviewGarment(outfit, wardrobe)?.id).toBe(
      "ivory-camp-shirt",
    );
  });

  it("prefers a fal-hosted garment that can be sent to live try-on", () => {
    const uploaded = {
      ...wardrobe.find((item) => item.id === "ivory-camp-shirt")!,
      id: "uploaded-shirt",
      imageUrl: "https://v3.fal.media/files/demo/uploaded-shirt.png",
      source: "fal" as const,
    };
    expect(
      selectPreviewGarment(
        { ...outfit, garmentIds: [uploaded.id, ...outfit.garmentIds] },
        [uploaded, ...wardrobe],
      )?.id,
    ).toBe(uploaded.id);
  });
});

describe("automatic weather context", () => {
  it("turns WMO weather codes into simple wardrobe language", () => {
    expect(weatherConditionFromCode(0)).toBe("Sunny");
    expect(weatherConditionFromCode(2)).toBe("Partly cloudy");
    expect(weatherConditionFromCode(61)).toBe("Rain");
    expect(weatherConditionFromCode(80)).toBe("Showers");
    expect(weatherConditionFromCode(95)).toBe("Stormy");
  });
});
