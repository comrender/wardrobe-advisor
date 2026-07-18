export type GarmentCategory =
  | "top"
  | "bottom"
  | "dress"
  | "layer"
  | "shoes"
  | "accessory";

export type Availability = "available" | "laundry" | "inactive";
export type FitStatus = "fits" | "snug" | "loose" | "unknown";

export type Garment = {
  id: string;
  name: string;
  imageUrl?: string;
  category: GarmentCategory;
  subcategory: string;
  colors: string[];
  colorHex: string;
  accentHex: string;
  material: string;
  warmth: 1 | 2 | 3 | 4 | 5;
  breathability: 1 | 2 | 3 | 4 | 5;
  formality: 1 | 2 | 3 | 4 | 5;
  seasons: string[];
  description: string;
  availability: Availability;
  fitStatus: FitStatus;
  lastWorn?: string;
  source?: "demo" | "fal";
  analysisEvidence?: FalEvidence;
};

export type ContextInput = {
  temperatureC: number;
  condition: string;
  event: string;
  intent: string;
};

export type NormalizedContext = ContextInput & {
  constraints: {
    targetFormality: number;
    heatPriority: number;
    walkingComfort: boolean;
    indoorLayer: boolean;
    styleKeywords: string[];
  };
};

export type ScoreBreakdown = {
  weather: number;
  occasion: number;
  color: number;
  intent: number;
  completeness: number;
};

export type Outfit = {
  id: string;
  garmentIds: string[];
  totalScore: number;
  scoreBreakdown: ScoreBreakdown;
  title: string;
  label: "Best match" | "More expressive" | "Most comfortable";
  reasons: string[];
  caveat?: string;
};

export type Feedback =
  | "too-warm"
  | "too-formal"
  | "more-creative"
  | "doesnt-fit";

export type FalEvidence = {
  mode: "live" | "prepared";
  endpoint: string;
  requestId: string;
  durationMs?: number;
  note?: string;
  cached?: boolean;
  outputUrl?: string;
};
