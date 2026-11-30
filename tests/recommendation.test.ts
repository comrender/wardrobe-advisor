import { describe, expect, it } from "vitest";
import wardrobeJson from "../data/wardrobe.json";
import mayaDemoJson from "../data/maya-demo.json";
import { contextWithFeedback, normalizeContext } from "../lib/context";
import {
  generateValidOutfits,
  buildScoredDraftOutfit,
  recommendOutfits,
  replaceOutfitGarment,
  scoreOutfit,
} from "../lib/scoring";
import { selectPreviewOutfitGarments } from "../lib/preview";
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

describe("context normalization", () => {
  it("extracts explicit weather, occasion, phase and style constraints", () => {
    expect(normalizeContext(demoInput).constraints).toEqual({
      targetFormality: 4,
      heatPriority: 5,
      warmthNeed: 1,
      rainProtection: false,
      walkingComfort: true,
      indoorLayer: true,
      requiresTrousers: false,
      styleKeywords: ["creative", "professional"],
    });
  });

  it("avoids substring, duration and negation false positives", () => {
    const context = normalizeContext({
      temperatureC: 18,
      condition: "Cloudy",
      event: "Informal dinner begins in 20 minutes",
      intent: "Not creative, keep it simple",
    });
    expect(context.constraints.targetFormality).toBe(2);
    expect(context.constraints.walkingComfort).toBe(false);
    expect(context.constraints.styleKeywords).toEqual(["minimal"]);
  });

  it("recognizes rain, cold, walking, indoor layering and trousers", () => {
    const context = normalizeContext({
      temperatureC: 4,
      condition: "Rain",
      event: "Client presentation",
      intent: "Walk to a cold office; trousers, no shorts",
    });
    expect(context.constraints).toMatchObject({
      warmthNeed: 4,
      rainProtection: true,
      walkingComfort: true,
      indoorLayer: true,
      requiresTrousers: true,
    });
  });

  it("composes feedback once without mutating the original", () => {
    const original = normalizeContext(demoInput);
    const adjusted = contextWithFeedback(original, [
      "too-formal",
      "too-warm",
      "more-creative",
    ]);
    expect(adjusted.constraints.targetFormality).toBe(3);
    expect(adjusted.constraints.heatPriority).toBe(5);
    expect(original.constraints.targetFormality).toBe(4);
  });
});

describe("valid combination generation", () => {
  it("uses a complete core and treats a cool-office layer as optional/carryable", () => {
    const combinations = generateValidOutfits(
      wardrobe,
      normalizeContext(demoInput),
    );
    expect(combinations.length).toBeGreaterThanOrEqual(3);
    expect(combinations.some((item) => !item.layer)).toBe(true);
    expect(
      combinations.some((item) => item.layer?.id === "sage-overshirt"),
    ).toBe(true);
    combinations.forEach((item) => {
      expect(item.top.category).toBe("top");
      expect(item.bottom.category).toBe("bottom");
      expect(item.shoes.category).toBe("shoes");
      expect(item.bottom.formality).toBeGreaterThanOrEqual(3);
    });
  });

  it("filters unavailable and snug pieces without rejecting unrelated unknown fit", () => {
    const combinations = generateValidOutfits(
      wardrobe,
      normalizeContext(demoInput),
    );
    const ids = combinations.flatMap((item) => [
      item.top.id,
      item.bottom.id,
      item.shoes.id,
      item.layer?.id,
    ]);
    expect(ids).not.toContain("white-trainers");
    expect(ids).not.toContain("charcoal-blazer");
    expect(ids).toContain("cobalt-pleat-top");
  });

  it("enforces an explicit trousers requirement", () => {
    const context = normalizeContext({
      ...demoInput,
      intent: `${demoInput.intent} Trousers, no shorts.`,
    });
    expect(
      generateValidOutfits(wardrobe, context).every((item) =>
        /trouser/i.test(item.bottom.subcategory),
      ),
    ).toBe(true);
  });
});

describe("weather and ranking semantics", () => {
  it("scores the documented weighted total", () => {
    const context = normalizeContext(demoInput);
    const scored = scoreOutfit(
      generateValidOutfits(wardrobe, context)[0],
      context,
    );
    const b = scored.scoreBreakdown;
    expect(scored.totalScore).toBeCloseTo(
      b.weather * 0.3 +
        b.occasion * 0.25 +
        b.color * 0.2 +
        b.intent * 0.15 +
        b.completeness * 0.1,
      1,
    );
  });

  it("returns deterministic, distinct options ordered by total score", () => {
    const first = recommendOutfits(wardrobe, demoInput);
    expect(first).toEqual(recommendOutfits(wardrobe, demoInput));
    expect(first).toHaveLength(3);
    expect(new Set(first.map((item) => item.id)).size).toBe(3);
    expect(first[0].label).toBe("Best match");
    expect(first[1].totalScore).toBeGreaterThanOrEqual(first[2].totalScore);
    first.forEach((outfit) =>
      expect(outfit.reasons.join(" ")).toMatch(/formality/i),
    );
  });

  it("reports that a summer wardrobe cannot cover snow", () => {
    const [outfit] = recommendOutfits(wardrobe, {
      temperatureC: -5,
      condition: "Snow",
      event: "Client meeting",
      intent: "Professional",
    });
    expect(outfit.scoreBreakdown.weather).toBeLessThan(60);
    expect(outfit.caveat).toMatch(/weather/i);
    expect(outfit.reasons.join(" ")).toMatch(/cannot fully cover/i);
  });

  it("penalizes rain when the wardrobe lacks rain protection", () => {
    const base = {
      temperatureC: 16,
      event: "Client meeting",
      intent: "Professional",
    };
    const dry = recommendOutfits(wardrobe, { ...base, condition: "Cloudy" })[0];
    const rain = recommendOutfits(wardrobe, { ...base, condition: "Rain" })[0];
    expect(rain.scoreBreakdown.weather).toBeLessThan(
      dry.scoreBreakdown.weather,
    );
    expect(rain.reasons.join(" ")).toMatch(/rain protection/i);
  });

  it("applies formal feedback once so visible target and score agree", () => {
    const outfits = recommendOutfits(wardrobe, demoInput, ["too-formal"]);
    outfits.forEach((outfit) => {
      const formalityReason = outfit.reasons.find((reason) =>
        reason.includes("Core formality"),
      )!;
      const value = Number(formalityReason.match(/is ([\d.]+)\/5/)?.[1]);
      expect(outfit.scoreBreakdown.occasion).toBeCloseTo(
        100 - Math.abs(value - 3) * 24,
        1,
      );
      expect(formalityReason).toContain("3/5 event target");
    });
  });

  it("makes too-warm feedback produce a measurably cooler best core", () => {
    const baseline = recommendOutfits(wardrobe, demoInput)[0];
    const cooler = recommendOutfits(wardrobe, demoInput, ["too-warm"])[0];
    const averageWarmth = (outfit: Outfit) => {
      const core = outfit.garmentIds
        .map((id) => wardrobe.find((item) => item.id === id)!)
        .filter((item) => item.category !== "layer");
      return core.reduce((sum, item) => sum + item.warmth, 0) / core.length;
    };
    expect(cooler.garmentIds).not.toEqual(baseline.garmentIds);
    expect(averageWarmth(cooler)).toBeLessThanOrEqual(averageWarmth(baseline));
    expect(cooler.scoreBreakdown.weather).not.toBe(
      baseline.scoreBreakdown.weather,
    );
  });

  it("composes multiple feedback dimensions", () => {
    const combined = recommendOutfits(wardrobe, demoInput, [
      "too-warm",
      "too-formal",
      "more-creative",
    ]);
    expect(combined).not.toEqual(
      recommendOutfits(wardrobe, demoInput, ["too-warm"]),
    );
    expect(combined[0].reasons.join(" ")).toContain("3/5 event target");
  });

  it("returns no result when a required category is absent", () => {
    expect(
      recommendOutfits(
        wardrobe.filter((item) => item.category !== "shoes"),
        demoInput,
      ),
    ).toEqual([]);
  });
});

describe("correction contract", () => {
  it("replaces a draft blazer while locking the core and recalculating all evidence", () => {
    const mayaWardrobe = mayaDemoJson.wardrobeIds.map(
      (id) => wardrobe.find((item) => item.id === id)!,
    );
    expect(mayaWardrobe).toHaveLength(8);
    const draft = buildScoredDraftOutfit(
      mayaWardrobe,
      mayaDemoJson.draftGarmentIds,
      demoInput,
    );
    expect(draft?.garmentIds).toEqual(mayaDemoJson.draftGarmentIds);
    expect(draft?.caveat).toMatch(/hot outdoor phase/i);
    const corrected = replaceOutfitGarment(
      draft!,
      mayaWardrobe,
      demoInput,
      mayaDemoJson.correction.garmentId,
      mayaDemoJson.correction.replacementId,
      ["too-warm"],
    );
    expect(
      corrected?.garmentIds.filter((id) => id !== "sage-overshirt"),
    ).toEqual(draft?.garmentIds.filter((id) => id !== "charcoal-blazer"));
    expect(corrected!.scoreBreakdown.weather).toBeGreaterThan(
      draft!.scoreBreakdown.weather,
    );
    expect(corrected?.reasons.join(" ")).toMatch(/carried outside and worn/i);
  });

  it("rejects unavailable or wrong-category replacements", () => {
    const outfit = recommendOutfits(wardrobe, demoInput)[0];
    expect(
      replaceOutfitGarment(
        outfit,
        wardrobe,
        demoInput,
        "black-loafers",
        "white-trainers",
      ),
    ).toBeNull();
    expect(
      replaceOutfitGarment(
        outfit,
        wardrobe,
        demoInput,
        "black-loafers",
        "sage-overshirt",
      ),
    ).toBeNull();
    expect(
      replaceOutfitGarment(
        outfit,
        wardrobe,
        demoInput,
        "charcoal-blazer",
        "sage-overshirt",
      ),
    ).toBeNull();
  });
});

describe("preview and weather utility", () => {
  it("selects every required preview garment and the optional layer", () => {
    const outfit = recommendOutfits(wardrobe, demoInput)[0];
    expect(selectPreviewOutfitGarments(outfit, wardrobe)).toMatchObject({
      top: { category: "top" },
      bottom: { category: "bottom" },
      shoes: { category: "shoes" },
      layer: { category: "layer" },
    });
  });

  it("rejects an outfit without all three required preview roles", () => {
    const outfit = recommendOutfits(wardrobe, demoInput)[0];
    expect(
      selectPreviewOutfitGarments(
        {
          ...outfit,
          garmentIds: outfit.garmentIds.filter(
            (id) => wardrobe.find((item) => item.id === id)?.category !== "shoes",
          ),
        },
        wardrobe,
      ),
    ).toBeNull();
  });

  it("maps WMO conditions", () => {
    expect(weatherConditionFromCode(0)).toBe("Sunny");
    expect(weatherConditionFromCode(61)).toBe("Rain");
    expect(weatherConditionFromCode(95)).toBe("Stormy");
  });
});
