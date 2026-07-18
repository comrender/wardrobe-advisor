import { contextWithFeedback, normalizeContext } from "./context";
import type {
  ContextInput,
  Feedback,
  Garment,
  NormalizedContext,
  Outfit,
  ScoreBreakdown,
} from "./types";

export type OutfitGarments = {
  top: Garment;
  bottom: Garment;
  shoes: Garment;
  layer?: Garment;
};

type ScoredCandidate = {
  garments: OutfitGarments;
  garmentIds: string[];
  scoreBreakdown: ScoreBreakdown;
  totalScore: number;
  creativity: number;
  comfort: number;
};

const round = (value: number) => Math.round(value * 10) / 10;
const clamp100 = (value: number) => Math.max(0, Math.min(100, value));
const average = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

const isEligible = (garment: Garment, rejectUnknownFit: boolean) =>
  garment.availability === "available" &&
  garment.fitStatus !== "snug" &&
  (!rejectUnknownFit || garment.fitStatus !== "unknown");

/**
 * Generates combinations satisfying the hard rules. Dresses and accessories are
 * intentionally excluded from the MVP contract: one top, bottom and shoe are
 * always required, and a single light layer is added only for a cool interior.
 */
export function generateValidOutfits(
  garments: Garment[],
  context: NormalizedContext,
  feedback: Feedback[] = [],
): OutfitGarments[] {
  const rejectUnknownFit = feedback.includes("doesnt-fit");
  const eligible = garments.filter((item) =>
    isEligible(item, rejectUnknownFit),
  );
  const tops = eligible.filter((item) => item.category === "top");
  const bottoms = eligible.filter((item) => item.category === "bottom");
  const shoes = eligible.filter((item) => item.category === "shoes");
  const layers = context.constraints.indoorLayer
    ? eligible.filter(
        (item) =>
          item.category === "layer" &&
          item.warmth <= 2 &&
          item.breathability >= 3,
      )
    : [];

  const layerOptions: Array<Garment | undefined> =
    context.constraints.indoorLayer && layers.length > 0
      ? [undefined, ...layers]
      : [undefined];
  const combinations: OutfitGarments[] = [];

  for (const top of tops) {
    for (const bottom of bottoms) {
      for (const shoe of shoes) {
        for (const layer of layerOptions) {
          const coreFormality = average([
            top.formality,
            bottom.formality,
            shoe.formality,
          ]);
          if (
            Math.abs(
              coreFormality - context.constraints.targetFormality,
            ) <= 1
          ) {
            combinations.push({ top, bottom, shoes: shoe, layer });
          }
        }
      }
    }
  }

  return combinations.sort((a, b) =>
    outfitKey(a).localeCompare(outfitKey(b)),
  );
}

const outfitItems = (outfit: OutfitGarments) =>
  [outfit.top, outfit.bottom, outfit.shoes, outfit.layer].filter(
    (item): item is Garment => Boolean(item),
  );

const outfitKey = (outfit: OutfitGarments) =>
  outfitItems(outfit)
    .map((item) => item.id)
    .join("+");

const neutralColors = new Set([
  "black",
  "white",
  "ivory",
  "navy",
  "charcoal",
  "stone",
  "grey",
  "gray",
  "beige",
  "cream",
]);

function colorScore(items: Garment[]) {
  const colors = items.map((item) => item.colors[0]?.toLowerCase() ?? "");
  const unique = new Set(colors);
  const nonNeutralCount = colors.filter(
    (color) => !neutralColors.has(color),
  ).length;
  if (unique.size <= 2) return 96;
  if (nonNeutralCount <= 1) return 92;
  if (nonNeutralCount === 2) return 82;
  return 68;
}

function creativityScore(items: Garment[]) {
  const creativeTerms = [
    "architectural",
    "pleat",
    "cobalt",
    "clay",
    "textured",
    "sage",
    "wide",
  ];
  const matches = items.filter((item) =>
    creativeTerms.some((term) =>
      `${item.name} ${item.subcategory} ${item.description}`
        .toLowerCase()
        .includes(term),
    ),
  ).length;
  const colorful = items.filter(
    (item) => !neutralColors.has(item.colors[0]?.toLowerCase() ?? ""),
  ).length;
  return clamp100(45 + matches * 13 + colorful * 7);
}

function comfortScore(items: Garment[], context: NormalizedContext) {
  const breathable = average(items.map((item) => item.breathability)) * 20;
  const fit = average(
    items.map((item) =>
      item.fitStatus === "fits" || item.fitStatus === "loose" ? 100 : 70,
    ),
  );
  const shoe = context.constraints.walkingComfort
    ? /trainer|sneaker|walking|flexible|soft/i.test(
        `${items.find((item) => item.category === "shoes")?.name ?? ""} ${
          items.find((item) => item.category === "shoes")?.description ?? ""
        }`,
      )
      ? 100
      : 72
    : 90;
  return clamp100(breathable * 0.5 + fit * 0.25 + shoe * 0.25);
}

export function scoreOutfit(
  garments: OutfitGarments,
  context: NormalizedContext,
  feedback: Feedback[] = [],
): Omit<ScoredCandidate, "garments" | "garmentIds"> {
  const adjusted = contextWithFeedback(context, feedback);
  const items = outfitItems(garments);
  const averageWarmth = average(items.map((item) => item.warmth));
  const averageBreathability = average(
    items.map((item) => item.breathability),
  );
  const outfitFormality = average(
    [garments.top, garments.bottom, garments.shoes].map(
      (item) => item.formality,
    ),
  );
  const creative = creativityScore(items);
  const comfort = comfortScore(items, adjusted);

  const heatNeed = adjusted.constraints.heatPriority;
  let weather =
    100 -
    Math.max(0, averageWarmth - (6 - heatNeed) / 2) * 18 +
    (averageBreathability - 3) * heatNeed * 3;
  if (adjusted.constraints.indoorLayer) {
    weather += garments.layer ? 8 : -15;
  }
  weather = clamp100(weather);

  const occasion = clamp100(
    100 -
      Math.abs(outfitFormality - adjusted.constraints.targetFormality) * 24,
  );
  const color = colorScore(items);
  const keywords = adjusted.constraints.styleKeywords;
  const intentParts: number[] = [];
  if (keywords.includes("creative") || keywords.includes("colorful")) {
    intentParts.push(creative);
  }
  if (keywords.includes("comfortable") || adjusted.constraints.walkingComfort) {
    intentParts.push(comfort);
  }
  if (keywords.includes("professional")) intentParts.push(occasion);
  if (keywords.includes("minimal")) intentParts.push(color);
  if (keywords.includes("relaxed")) {
    intentParts.push(
      clamp100(
        100 -
          Math.abs(outfitFormality - Math.min(3, adjusted.constraints.targetFormality)) *
            20,
      ),
    );
  }
  const intent = intentParts.length ? average(intentParts) : 80;
  const completeness =
    adjusted.constraints.indoorLayer && !garments.layer ? 80 : 100;

  const scoreBreakdown: ScoreBreakdown = {
    weather: round(weather),
    occasion: round(occasion),
    color: round(color),
    intent: round(intent),
    completeness,
  };

  let weights = {
    weather: 0.3,
    occasion: 0.25,
    color: 0.2,
    intent: 0.15,
    completeness: 0.1,
  };
  if (feedback.includes("too-warm")) {
    weights = {
      weather: 0.4,
      occasion: 0.2,
      color: 0.15,
      intent: 0.15,
      completeness: 0.1,
    };
  } else if (feedback.includes("more-creative")) {
    weights = {
      weather: 0.25,
      occasion: 0.2,
      color: 0.2,
      intent: 0.25,
      completeness: 0.1,
    };
  } else if (feedback.includes("too-formal")) {
    weights = {
      weather: 0.3,
      occasion: 0.3,
      color: 0.15,
      intent: 0.15,
      completeness: 0.1,
    };
  }

  const totalScore = round(
    scoreBreakdown.weather * weights.weather +
      scoreBreakdown.occasion * weights.occasion +
      scoreBreakdown.color * weights.color +
      scoreBreakdown.intent * weights.intent +
      scoreBreakdown.completeness * weights.completeness,
  );

  return {
    scoreBreakdown,
    totalScore,
    creativity: round(creative),
    comfort: round(comfort),
  };
}

const candidateSort = (
  metric: (candidate: ScoredCandidate) => number,
) => (a: ScoredCandidate, b: ScoredCandidate) =>
  metric(b) - metric(a) ||
  b.totalScore - a.totalScore ||
  outfitKey(a.garments).localeCompare(outfitKey(b.garments));

function reasonsFor(
  candidate: ScoredCandidate,
  context: NormalizedContext,
  label: Outfit["label"],
) {
  const { garments, scoreBreakdown } = candidate;
  const reasons = [
    `${round(average(outfitItems(garments).map((item) => item.breathability)))}/5 average breathability supports ${context.temperatureC}°C ${context.condition.toLowerCase()} weather.`,
    `Core formality is ${round(
      average([
        garments.top.formality,
        garments.bottom.formality,
        garments.shoes.formality,
      ]),
    )}/5 against the ${context.constraints.targetFormality}/5 event target.`,
  ];
  if (garments.layer) {
    reasons.push(
      `${garments.layer.name} is a ${garments.layer.warmth}/5 warmth, packable layer for the cool interior.`,
    );
  } else if (label === "More expressive") {
    reasons.push(
      `${garments.top.name} adds visual character while color compatibility remains ${scoreBreakdown.color}/100.`,
    );
  } else if (label === "Most comfortable") {
    reasons.push(
      `${garments.bottom.name} and ${garments.shoes.name} score ${candidate.comfort}/100 for comfort.`,
    );
  }
  return reasons;
}

function toOutfit(
  candidate: ScoredCandidate,
  context: NormalizedContext,
  label: Outfit["label"],
): Outfit {
  return {
    id: outfitKey(candidate.garments),
    garmentIds: candidate.garmentIds,
    totalScore: candidate.totalScore,
    scoreBreakdown: candidate.scoreBreakdown,
    title:
      label === "Best match"
        ? "Context-aware favorite"
        : label === "More expressive"
          ? "Creative alternative"
          : "Comfort-first option",
    label,
    reasons: reasonsFor(candidate, context, label),
  };
}

/**
 * Returns up to three distinct, deliberately differentiated recommendations.
 * Accepts either raw context input or an already normalized context.
 */
export function recommendOutfits(
  garments: Garment[],
  context: ContextInput | NormalizedContext,
  feedback: Feedback[] = [],
): Outfit[] {
  const normalized =
    "constraints" in context ? context : normalizeContext(context);
  const adjusted = contextWithFeedback(normalized, feedback);
  const candidates: ScoredCandidate[] = generateValidOutfits(
    garments,
    adjusted,
    feedback,
  ).map((outfit) => {
    const score = scoreOutfit(outfit, adjusted, feedback);
    return {
      garments: outfit,
      garmentIds: outfitItems(outfit).map((item) => item.id),
      ...score,
    };
  });
  if (!candidates.length) return [];

  const selected: ScoredCandidate[] = [];
  const pick = (sorted: ScoredCandidate[]) => {
    const candidate = sorted.find(
      (item) =>
        !selected.some(
          (chosen) => outfitKey(chosen.garments) === outfitKey(item.garments),
        ),
    );
    if (candidate) selected.push(candidate);
  };

  pick([...candidates].sort(candidateSort((item) => item.totalScore)));
  pick(
    [...candidates].sort(
      candidateSort(
        (item) =>
          item.creativity +
          (feedback.includes("more-creative") ? item.totalScore * 0.35 : 0),
      ),
    ),
  );
  pick([...candidates].sort(candidateSort((item) => item.comfort)));

  const labels: Outfit["label"][] = [
    "Best match",
    "More expressive",
    "Most comfortable",
  ];
  return selected.map((candidate, index) =>
    toOutfit(candidate, adjusted, labels[index]),
  );
}
