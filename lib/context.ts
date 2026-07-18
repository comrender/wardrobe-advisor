import type {
  ContextInput,
  Feedback,
  NormalizedContext,
} from "./types";

const includesAny = (text: string, terms: string[]) =>
  terms.some((term) => text.includes(term));

const clamp = (value: number, min = 1, max = 5) =>
  Math.min(max, Math.max(min, value));

/**
 * Converts free-form event and intent text into explicit, inspectable constraints.
 * The rules are deliberately deterministic so the same request always produces
 * the same recommendation.
 */
export function normalizeContext(input: ContextInput): NormalizedContext {
  const event = input.event.toLowerCase();
  const intent = input.intent.toLowerCase();
  const combined = `${event} ${intent}`;

  let targetFormality = 3;
  if (
    includesAny(combined, [
      "black tie",
      "gala",
      "wedding",
      "formal",
      "board meeting",
      "interview",
    ])
  ) {
    targetFormality = 5;
  } else if (
    includesAny(combined, [
      "casual",
      "weekend",
      "errand",
      "picnic",
      "beach",
      "coffee",
    ])
  ) {
    targetFormality = 2;
  } else if (
    includesAny(combined, [
      "client",
      "presentation",
      "review",
      "office",
      "professional",
      "business",
      "meeting",
    ])
  ) {
    targetFormality = 4;
  }

  const heatFromTemperature =
    input.temperatureC >= 33
      ? 5
      : input.temperatureC >= 28
        ? 4
        : input.temperatureC >= 23
          ? 3
          : input.temperatureC >= 17
            ? 2
            : 1;
  const heatPriority = clamp(
    heatFromTemperature +
      (includesAny(input.condition.toLowerCase(), [
        "sunny",
        "humid",
        "heat",
        "hot",
      ])
        ? 1
        : 0),
  );

  const walkingComfort =
    includesAny(combined, [
      "walk",
      "walking",
      "commute",
      "on my feet",
      "standing",
      "travel",
    ]) || /\b\d+\s*(?:minute|min|km|mile)/.test(combined);

  const indoorLayer = includesAny(combined, [
    "air conditioning",
    "air-conditioned",
    "air conditioned",
    "strong ac",
    "cold office",
    "cool office",
    "chilly inside",
    "cool interior",
    "cold inside",
  ]);

  const keywordRules: Array<[string, string[]]> = [
    ["creative", ["creative", "expressive", "artistic", "interesting"]],
    ["professional", ["professional", "polished", "business", "client"]],
    ["relaxed", ["relaxed", "casual", "easy", "laid-back"]],
    ["minimal", ["minimal", "simple", "clean", "understated"]],
    ["colorful", ["colorful", "colourful", "bold", "bright", "color"]],
    ["comfortable", ["comfortable", "comfort", "practical"]],
  ];
  const styleKeywords = keywordRules
    .filter(([, terms]) => includesAny(intent, terms))
    .map(([keyword]) => keyword);

  return {
    ...input,
    constraints: {
      targetFormality,
      heatPriority,
      walkingComfort,
      indoorLayer,
      styleKeywords,
    },
  };
}

/** Applies recommendation feedback without mutating the original context. */
export function contextWithFeedback(
  context: NormalizedContext,
  feedback: Feedback[] = [],
): NormalizedContext {
  const flags = new Set(feedback);
  const styleKeywords = [...context.constraints.styleKeywords];
  if (flags.has("more-creative") && !styleKeywords.includes("creative")) {
    styleKeywords.push("creative");
  }

  return {
    ...context,
    constraints: {
      ...context.constraints,
      targetFormality: clamp(
        context.constraints.targetFormality - (flags.has("too-formal") ? 1 : 0),
      ),
      heatPriority: clamp(
        context.constraints.heatPriority + (flags.has("too-warm") ? 1 : 0),
      ),
      styleKeywords,
    },
  };
}
