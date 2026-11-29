export const initialSummaryQuestion = "Summarize this experiment for a product manager.";
export const variantKeys = ["guided", "instant"] as const;
export type VariantKey = typeof variantKeys[number];

export type Variant = {
  key: VariantKey;
  allocation: number | null;
  exposures: number | null;
  conversions: number | null;
  interval: [number, number] | null;
  winProbability: number | null;
};

export type Snapshot = {
  id: number;
  name: string;
  status: string;
  hypothesis: string;
  flag: string;
  rollout: number | null;
  rolloutEnabled: boolean | null;
  controlAllocation: number | null;
  metric: { id: number; name: string; aggregation: string; direction: string };
  variants: Variant[];
  asOf: string | null;
  resultsState: "available" | "missing" | "unavailable";
  sampleRatioPValue: number | null;
  lastResultError: string | null;
  derived: { rates: Record<VariantKey, number | null>; observedLeader: VariantKey | null; limitedSample: boolean };
};

export const evidenceLabels = {
  allocation: "Rollout and allocation",
  guided: "Guided exposures and conversions",
  instant: "Instant exposures and conversions",
  rates: "Conversion rates calculated from counts",
  inference: "Flagsmith inference and sample limits",
  freshness: "Results availability and snapshot time",
  history: "Flagsmith history buckets",
} as const;

export const categories = {
  continue: "Continue collecting data",
  insufficient: "Insufficient evidence",
  tracking: "Investigate tracking",
  configuration: "Review experiment configuration",
  funnel: "Review conversion funnel",
  report: "Prepare an experiment report",
  future: "Consider a future experiment",
  rehearsal: "Rehearse a configuration change",
} as const;

export type Insight = {
  interpretation: string;
  category: keyof typeof categories;
  recommendation: string;
  reason: string;
  evidence: (keyof typeof evidenceLabels)[];
  uncertainty: string;
  impact: string;
  risks: string;
  nextAction: string;
  action: "none" | "rehearse_rollout";
};

export type Proposal = {
  id: string;
  scope: "Isolated rehearsal";
  current: number;
  proposed: number;
  expiresAt: string;
};

export type Decision = { status: "rejected" | "verified"; rollout: number };
export type Turn = { role: "user" | "assistant"; content: string };

type Series = {
  granularity: string;
  points: { bucket: string; guided: number | null; instant: number | null }[];
};
export type History = { exposures: Series; conversions: Series };
