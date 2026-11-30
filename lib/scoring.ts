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
type LayerMode = "contextual" | "worn";

const MAX_COMBINATIONS = 1200;
const round = (value: number) => Math.round(value * 10) / 10;
const clamp100 = (value: number) => Math.max(0, Math.min(100, value));
const average = (values: number[]) =>
  values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : 0;
const isEligible = (garment: Garment) =>
  garment.availability === "available" && garment.fitStatus !== "snug";
const coreItems = (outfit: OutfitGarments) => [
  outfit.top,
  outfit.bottom,
  outfit.shoes,
];
const outfitItems = (outfit: OutfitGarments) =>
  [...coreItems(outfit), outfit.layer].filter((item): item is Garment =>
    Boolean(item),
  );
const outfitKey = (outfit: OutfitGarments) =>
  outfitItems(outfit)
    .map((item) => item.id)
    .join("+");
const isTrousers = (garment: Garment) =>
  /trouser|pants/i.test(`${garment.name} ${garment.subcategory}`);

function shortlist(
  garments: Garment[],
  context: NormalizedContext,
  limit: number,
) {
  const relevance = (garment: Garment) => {
    const formality =
      100 -
      Math.abs(garment.formality - context.constraints.targetFormality) * 18;
    const thermal =
      100 - Math.abs(garment.warmth - context.constraints.warmthNeed) * 12;
    const heat = garment.breathability * context.constraints.heatPriority * 2;
    const walking =
      context.constraints.walkingComfort &&
      garment.category === "shoes" &&
      /trainer|sneaker|walking|flexible|soft/i.test(
        `${garment.name} ${garment.description}`,
      )
        ? 25
        : 0;
    return formality + thermal + heat + walking;
  };
  return [...garments]
    .sort((a, b) => relevance(b) - relevance(a) || a.id.localeCompare(b.id))
    .slice(0, limit);
}

function meetsOccasionRules(
  outfit: OutfitGarments,
  context: NormalizedContext,
) {
  const { targetFormality, requiresTrousers } = context.constraints;
  if (requiresTrousers && !isTrousers(outfit.bottom)) return false;
  if (
    targetFormality >= 4 &&
    (outfit.top.formality < 3 ||
      outfit.bottom.formality < 3 ||
      outfit.shoes.formality < 3)
  )
    return false;
  return (
    Math.abs(
      average(coreItems(outfit).map((item) => item.formality)) -
        targetFormality,
    ) <= 1
  );
}

function isLayerAllowed(
  layer: Garment | undefined,
  context: NormalizedContext,
) {
  if (!layer) return true;
  if (context.constraints.warmthNeed >= 3) return true;
  return (
    context.constraints.indoorLayer &&
    layer.warmth <= 2 &&
    layer.breathability >= 3
  );
}

function meetsContextRules(outfit: OutfitGarments, context: NormalizedContext) {
  return (
    meetsOccasionRules(outfit, context) && isLayerAllowed(outfit.layer, context)
  );
}

/** Generates a bounded set of eligible combinations with phase-aware layers. */
export function generateValidOutfits(
  garments: Garment[],
  context: NormalizedContext,
): OutfitGarments[] {
  const eligible = garments.filter(isEligible);
  const tops = shortlist(
    eligible.filter((item) => item.category === "top"),
    context,
    6,
  );
  const bottoms = shortlist(
    eligible.filter((item) => item.category === "bottom"),
    context,
    6,
  );
  const shoes = shortlist(
    eligible.filter((item) => item.category === "shoes"),
    context,
    6,
  );
  const layerRequested =
    context.constraints.indoorLayer || context.constraints.warmthNeed >= 3;
  const layers = layerRequested
    ? shortlist(
        eligible.filter(
          (item) =>
            item.category === "layer" &&
            (!context.constraints.indoorLayer ||
              context.constraints.warmthNeed >= 3 ||
              (item.warmth <= 2 && item.breathability >= 3)),
        ),
        context,
        4,
      )
    : [];
  const layerOptions: Array<Garment | undefined> = layerRequested
    ? [undefined, ...layers]
    : [undefined];
  const combinations: OutfitGarments[] = [];
  outer: for (const top of tops)
    for (const bottom of bottoms)
      for (const shoe of shoes)
        for (const layer of layerOptions) {
          const outfit = { top, bottom, shoes: shoe, layer };
          if (meetsContextRules(outfit, context)) combinations.push(outfit);
          if (combinations.length >= MAX_COMBINATIONS) break outer;
        }
  return combinations.sort((a, b) => outfitKey(a).localeCompare(outfitKey(b)));
}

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
  const terms = [
    "architectural",
    "pleat",
    "cobalt",
    "clay",
    "textured",
    "sage",
    "wide",
  ];
  const matches = items.filter((item) =>
    terms.some((term) =>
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
  const shoes = items.find((item) => item.category === "shoes");
  const shoe = context.constraints.walkingComfort
    ? /trainer|sneaker|walking|flexible|soft/i.test(
        `${shoes?.name ?? ""} ${shoes?.description ?? ""}`,
      )
      ? 100
      : 72
    : 90;
  return clamp100(breathable * 0.5 + fit * 0.25 + shoe * 0.25);
}

function seasonForTemperature(temperatureC: number) {
  if (temperatureC <= 8) return "winter";
  if (temperatureC <= 17) return "autumn";
  if (temperatureC >= 27) return "summer";
  return "spring";
}

function weatherScore(
  garments: OutfitGarments,
  context: NormalizedContext,
  feedback: Feedback[],
  layerMode: LayerMode,
) {
  const { heatPriority, warmthNeed, indoorLayer, rainProtection } =
    context.constraints;
  const layerWornOutside = Boolean(
    garments.layer && (layerMode === "worn" || warmthNeed >= 3 || !indoorLayer),
  );
  const outsideItems = [
    ...coreItems(garments),
    ...(layerWornOutside && garments.layer ? [garments.layer] : []),
  ];
  const averageWarmth = average(outsideItems.map((item) => item.warmth));
  const averageBreathability = average(
    outsideItems.map((item) => item.breathability),
  );
  const requestedWarmth = Math.max(
    0.5,
    warmthNeed - (feedback.includes("too-warm") ? 0.5 : 0),
  );
  const warmthGap = averageWarmth - requestedWarmth;
  let thermal = 100;
  if (warmthGap < 0) thermal -= Math.abs(warmthGap) * 28;
  if (warmthGap > 0) thermal -= warmthGap * (heatPriority >= 4 ? 26 : 18);
  if (heatPriority >= 3)
    thermal += (averageBreathability - 3) * heatPriority * 3;
  const season = seasonForTemperature(context.temperatureC);
  const seasonal = average(
    outsideItems.map((item) =>
      item.seasons.some((value) => value.toLowerCase() === season) ? 100 : 45,
    ),
  );
  const protection = rainProtection
    ? average(
        outsideItems.map((item) =>
          /water|rain|weatherproof|rubber|leather/i.test(
            `${item.material} ${item.description}`,
          )
            ? 90
            : 45,
        ),
      )
    : 100;
  return clamp100(thermal * 0.65 + seasonal * 0.2 + protection * 0.15);
}

function feedbackWeights(feedback: Feedback[]) {
  const weights = {
    weather: 0.3,
    occasion: 0.25,
    color: 0.2,
    intent: 0.15,
    completeness: 0.1,
  };
  const flags = new Set(feedback);
  if (flags.has("too-warm")) weights.weather += 0.1;
  if (flags.has("too-formal")) weights.occasion += 0.05;
  if (flags.has("more-creative")) weights.intent += 0.1;
  const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
  return Object.fromEntries(
    Object.entries(weights).map(([key, value]) => [key, value / total]),
  ) as typeof weights;
}

function scoreEffectiveOutfit(
  garments: OutfitGarments,
  context: NormalizedContext,
  feedback: Feedback[],
  layerMode: LayerMode = "contextual",
): Omit<ScoredCandidate, "garments" | "garmentIds"> {
  const allItems = outfitItems(garments);
  const scoringItems =
    context.constraints.indoorLayer && context.constraints.warmthNeed < 3
      ? coreItems(garments)
      : allItems;
  const outfitFormality = round(
    average(coreItems(garments).map((item) => item.formality)),
  );
  const creative = creativityScore(allItems);
  const comfort = comfortScore(scoringItems, context);
  const weather = weatherScore(garments, context, feedback, layerMode);
  const occasion = clamp100(
    100 - Math.abs(outfitFormality - context.constraints.targetFormality) * 24,
  );
  const color = colorScore(allItems);
  const keywords = context.constraints.styleKeywords;
  const intentParts: number[] = [];
  if (keywords.includes("creative") || keywords.includes("colorful"))
    intentParts.push(creative);
  if (keywords.includes("comfortable") || context.constraints.walkingComfort)
    intentParts.push(comfort);
  if (keywords.includes("professional")) intentParts.push(occasion);
  if (keywords.includes("minimal")) intentParts.push(color);
  if (keywords.includes("relaxed"))
    intentParts.push(
      clamp100(
        100 -
          Math.abs(
            outfitFormality - Math.min(3, context.constraints.targetFormality),
          ) *
            20,
      ),
    );
  const intent = intentParts.length ? average(intentParts) : 80;
  const completeness =
    (context.constraints.indoorLayer || context.constraints.warmthNeed >= 3) &&
    !garments.layer
      ? 70
      : 100;
  const scoreBreakdown: ScoreBreakdown = {
    weather: round(weather),
    occasion: round(occasion),
    color: round(color),
    intent: round(intent),
    completeness,
  };
  const weights = feedbackWeights(feedback);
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

/** Applies feedback once, then scores every component against the same context. */
export function scoreOutfit(
  garments: OutfitGarments,
  context: NormalizedContext,
  feedback: Feedback[] = [],
) {
  return scoreEffectiveOutfit(
    garments,
    contextWithFeedback(context, feedback),
    feedback,
  );
}

const candidateSort =
  (metric: (candidate: ScoredCandidate) => number) =>
  (a: ScoredCandidate, b: ScoredCandidate) =>
    metric(b) - metric(a) ||
    b.totalScore - a.totalScore ||
    outfitKey(a.garments).localeCompare(outfitKey(b.garments));

function reasonsFor(
  candidate: ScoredCandidate,
  context: NormalizedContext,
  layerMode: LayerMode,
) {
  const { garments, scoreBreakdown } = candidate;
  const phaseReason =
    garments.layer &&
    layerMode === "contextual" &&
    context.constraints.indoorLayer &&
    context.constraints.warmthNeed < 3
      ? `${garments.layer.name} can be carried outside and worn in the cool interior.`
      : garments.layer
        ? `${garments.layer.name} adds insulation for the outdoor conditions.`
        : context.constraints.warmthNeed >= 3
          ? "No available outer layer fully covers the outdoor warmth need."
          : `${round(average(coreItems(garments).map((item) => item.breathability)))}/5 core breathability supports the outdoor heat.`;
  const reasons = [
    phaseReason,
    `Core formality is ${round(average(coreItems(garments).map((item) => item.formality)))}/5 against the ${context.constraints.targetFormality}/5 event target.`,
  ];
  if (context.constraints.rainProtection)
    reasons.push("Rain protection is limited in the available wardrobe.");
  if (scoreBreakdown.weather < 60)
    reasons.push(
      `This wardrobe cannot fully cover ${context.temperatureC}°C ${context.condition.toLowerCase()} conditions.`,
    );
  return reasons;
}

function toOutfit(
  candidate: ScoredCandidate,
  context: NormalizedContext,
  label: Outfit["label"],
  layerMode: LayerMode = "contextual",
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
    reasons: reasonsFor(candidate, context, layerMode),
    caveat:
      candidate.scoreBreakdown.weather < 60
        ? `Available items only score ${candidate.scoreBreakdown.weather}/100 for current weather.`
        : undefined,
  };
}

export function recommendOutfits(
  garments: Garment[],
  context: ContextInput | NormalizedContext,
  feedback: Feedback[] = [],
): Outfit[] {
  const normalized =
    "constraints" in context ? context : normalizeContext(context);
  const effective = contextWithFeedback(normalized, feedback);
  const candidates: ScoredCandidate[] = generateValidOutfits(
    garments,
    effective,
  ).map((outfit) => ({
    garments: outfit,
    garmentIds: outfitItems(outfit).map((item) => item.id),
    ...scoreEffectiveOutfit(outfit, effective, feedback),
  }));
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
  pick([...candidates].sort(candidateSort((item) => item.creativity)));
  pick([...candidates].sort(candidateSort((item) => item.comfort)));
  const labels: Outfit["label"][] = [
    "Best match",
    "More expressive",
    "Most comfortable",
  ];
  const labelled = selected.map((candidate, index) =>
    toOutfit(candidate, effective, labels[index]),
  );
  return [
    labelled[0],
    ...labelled.slice(1).sort((a, b) => b.totalScore - a.totalScore),
  ];
}

function outfitGarmentsFromIds(
  garmentIds: string[],
  garments: Garment[],
): OutfitGarments | null {
  if (new Set(garmentIds).size !== garmentIds.length) return null;
  const selected = garmentIds
    .map((id) => garments.find((item) => item.id === id))
    .filter((item): item is Garment => Boolean(item));
  if (
    selected.length !== garmentIds.length ||
    selected.some((item) => !isEligible(item))
  ) {
    return null;
  }
  const tops = selected.filter((item) => item.category === "top");
  const bottoms = selected.filter((item) => item.category === "bottom");
  const shoesList = selected.filter((item) => item.category === "shoes");
  const layers = selected.filter((item) => item.category === "layer");
  if (
    tops.length !== 1 ||
    bottoms.length !== 1 ||
    shoesList.length !== 1 ||
    layers.length > 1 ||
    selected.length !== 3 + layers.length
  ) {
    return null;
  }
  return {
    top: tops[0],
    bottom: bottoms[0],
    shoes: shoesList[0],
    layer: layers[0],
  };
}

/** Scores an owned starting look as worn, including a layer the user chose. */
export function buildScoredDraftOutfit(
  garments: Garment[],
  garmentIds: string[],
  context: ContextInput | NormalizedContext,
  title = "Maya's starting look",
): Outfit | null {
  const draftGarments = outfitGarmentsFromIds(garmentIds, garments);
  if (!draftGarments) return null;
  const normalized =
    "constraints" in context ? context : normalizeContext(context);
  if (!meetsOccasionRules(draftGarments, normalized)) return null;
  const candidate: ScoredCandidate = {
    garments: draftGarments,
    garmentIds: outfitItems(draftGarments).map((item) => item.id),
    ...scoreEffectiveOutfit(draftGarments, normalized, [], "worn"),
  };
  const draft = toOutfit(candidate, normalized, "Best match", "worn");
  const unsuitableLayer = !isLayerAllowed(draftGarments.layer, normalized);
  return {
    ...draft,
    id: `draft-${draft.id}`,
    title,
    reasons: [
      "This is Maya's own starting look, scored with its layer worn outside.",
      ...(unsuitableLayer && draftGarments.layer
        ? [
            `${draftGarments.layer.name} is heavier than the indoor layer this day calls for.`,
          ]
        : []),
      ...draft.reasons,
    ],
    caveat: unsuitableLayer
      ? "The selected layer conflicts with the hot outdoor phase."
      : draft.caveat,
  };
}

/** Locks every other piece and returns fully recalculated evidence for an explicit replacement. */
export function replaceOutfitGarment(
  outfit: Outfit,
  garments: Garment[],
  context: ContextInput | NormalizedContext,
  garmentId: string,
  replacementId: string,
  feedback: Feedback[] = [],
): Outfit | null {
  const current = garments.find((item) => item.id === garmentId);
  const replacement = garments.find((item) => item.id === replacementId);
  if (
    !current ||
    !replacement ||
    !outfit.garmentIds.includes(garmentId) ||
    outfit.garmentIds.includes(replacementId) ||
    current.category !== replacement.category ||
    !isEligible(replacement)
  )
    return null;
  const ids = outfit.garmentIds.map((id) =>
    id === garmentId ? replacementId : id,
  );
  if (!ids.includes(replacementId)) return null;
  const candidateGarments = outfitGarmentsFromIds(ids, garments);
  const currentGarments = outfitGarmentsFromIds(outfit.garmentIds, garments);
  if (!candidateGarments || !currentGarments) return null;
  const normalized =
    "constraints" in context ? context : normalizeContext(context);
  const effective = contextWithFeedback(normalized, feedback);
  if (!meetsContextRules(candidateGarments, effective)) return null;
  const candidate: ScoredCandidate = {
    garments: candidateGarments,
    garmentIds: outfitItems(candidateGarments).map((item) => item.id),
    ...scoreEffectiveOutfit(candidateGarments, effective, feedback),
  };
  if (feedback.includes("too-warm")) {
    const previous = scoreEffectiveOutfit(
      currentGarments,
      effective,
      feedback,
      "worn",
    );
    if (candidate.scoreBreakdown.weather <= previous.scoreBreakdown.weather) {
      return null;
    }
  }
  const rescored = toOutfit(candidate, effective, outfit.label);
  return {
    ...rescored,
    title: outfit.title,
    reasons: [
      `${replacement.name} replaces ${current.name}; every score below was recalculated.`,
      ...rescored.reasons,
    ],
  };
}
