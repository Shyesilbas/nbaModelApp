// Confidence of the WIN model's pick, from the favorite's probability (>= 0.5).
// Same cut points as the backend's confidence_bucket (src/inference/win_predictor.py).
export type ConfidenceBucket = "TOSSUP" | "SLIGHT" | "MODERATE" | "STRONG";

export function confidenceBucket(favoriteProb: number): ConfidenceBucket {
  if (favoriteProb >= 0.7) return "STRONG";
  if (favoriteProb >= 0.6) return "MODERATE";
  if (favoriteProb >= 0.55) return "SLIGHT";
  return "TOSSUP";
}

const LABELS: Record<ConfidenceBucket, { tr: string; en: string }> = {
  STRONG: { tr: "Yüksek güven", en: "Strong confidence" },
  MODERATE: { tr: "Orta güven", en: "Moderate confidence" },
  SLIGHT: { tr: "Hafif üstünlük", en: "Slight edge" },
  TOSSUP: { tr: "Başabaş", en: "Toss-up" },
};

export function confidenceLabel(bucket: string | undefined, tr: boolean): string {
  const key = (bucket ?? "").toUpperCase() as ConfidenceBucket;
  const label = LABELS[key] ?? LABELS.TOSSUP;
  return tr ? label.tr : label.en;
}

