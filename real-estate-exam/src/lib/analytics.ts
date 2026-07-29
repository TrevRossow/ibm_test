import {
  PASS_THRESHOLD,
  TOPIC_EXAM_WEIGHT,
  categoryFor,
  portionOfTopic,
  topicLabel,
  type Portion,
} from "./questions";

export interface ResponseRow {
  topic: string;
  portion: string;
  correct: boolean;
  answeredAt: Date;
}

/**
 * Bayesian prior. A topic with no history is assumed to sit at 60% — below the
 * 75% pass bar, so untouched material surfaces as something to study rather
 * than being silently treated as mastered.
 */
const PRIOR_ACCURACY = 0.6;
/** Prior strength in "pseudo-answers". ~6 real answers outweigh the prior. */
const PRIOR_WEIGHT = 4;
/** Half-life for recency weighting, in days. */
const HALF_LIFE_DAYS = 14;

export type MasteryLevel = "untested" | "weak" | "developing" | "solid" | "strong";

export interface TopicStat {
  topic: string;
  label: string;
category: string;
  portion: Portion;
  /** Raw counts across all history. */
  seen: number;
  correct: number;
  rawAccuracy: number;
  /** Recency-weighted, prior-smoothed estimate of true mastery (0-1). */
  mastery: number;
  level: MasteryLevel;
  /** This topic's share of its portion on the real exam (0-1). */
  examWeight: number;
  /**
   * How much studying this topic would improve the predicted score.
   * examWeight x mastery gap. Higher = study this first.
   */
  priority: number;
  /** Accuracy over the most recent 10 answers, for a trend arrow. */
  recentAccuracy: number | null;
  trend: "up" | "down" | "flat" | null;
  lastSeenAt: Date | null;
}

export interface PortionReadiness {
  portion: Portion;
  /** Exam-weighted predicted score (0-1). */
  predictedScore: number;
  passThreshold: number;
  onTrack: boolean;
  /** Share of this portion's exam weight covered by at least one answer. */
  coverage: number;
  answered: number;
  correct: number;
}

export interface Insights {
  topics: TopicStat[];
  readiness: PortionReadiness[];
  focusTopics: TopicStat[];
  strengths: TopicStat[];
  totalAnswered: number;
  totalCorrect: number;
  overallAccuracy: number;
}

function levelFor(mastery: number, seen: number): MasteryLevel {
  if (seen === 0) return "untested";
  if (mastery < 0.6) return "weak";
  if (mastery < PASS_THRESHOLD) return "developing";
  if (mastery < 0.88) return "solid";
  return "strong";
}

/** Exponential recency decay: an answer's weight halves every HALF_LIFE_DAYS. */
function recencyWeight(answeredAt: Date, now: number): number {
  const ageDays = Math.max(0, (now - answeredAt.getTime()) / 86_400_000);
  return Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
}

/**
 * Turns raw response history into per-topic mastery estimates and a readiness
 * projection for each exam portion.
 *
 * `allTopics` must list every topic in the bank so that never-attempted
 * material still appears (as "untested") instead of vanishing from the report.
 */
export function computeInsights(
  responses: ResponseRow[],
  allTopics: string[],
  now: number = Date.now()
): Insights {
  const byTopic = new Map<string, ResponseRow[]>();
  for (const topic of allTopics) byTopic.set(topic, []);
  for (const r of responses) {
    // Ignore rows for topics no longer in the bank (e.g. after a re-import).
    const bucket = byTopic.get(r.topic);
    if (bucket) bucket.push(r);
  }

  const topics: TopicStat[] = allTopics.map((topic) => {
    const rows = byTopic
      .get(topic)!
      .slice()
      .sort((a, b) => a.answeredAt.getTime() - b.answeredAt.getTime());

    const seen = rows.length;
    const correct = rows.filter((r) => r.correct).length;

    // Recency-weighted, prior-smoothed mastery.
    let wSum = 0;
    let wCorrect = 0;
    for (const r of rows) {
      const w = recencyWeight(r.answeredAt, now);
      wSum += w;
      if (r.correct) wCorrect += w;
    }
    const mastery =
      (wCorrect + PRIOR_WEIGHT * PRIOR_ACCURACY) / (wSum + PRIOR_WEIGHT);

    // Trend: last 10 vs the 10 before that.
    const recent = rows.slice(-10);
    const prior = rows.slice(-20, -10);
    const recentAccuracy = recent.length
      ? recent.filter((r) => r.correct).length / recent.length
      : null;
    let trend: TopicStat["trend"] = null;
    if (recent.length >= 4 && prior.length >= 4 && recentAccuracy !== null) {
      const priorAccuracy = prior.filter((r) => r.correct).length / prior.length;
      const delta = recentAccuracy - priorAccuracy;
      trend = delta > 0.1 ? "up" : delta < -0.1 ? "down" : "flat";
    }

    const examWeight = TOPIC_EXAM_WEIGHT[topic] ?? 0;
    // Gap to a comfortable margin above passing, not merely to the bar itself.
    const gap = Math.max(0, 0.85 - mastery);

    return {
      topic,
      label: topicLabel(topic),
      category: categoryFor(topic),
      portion: portionOfTopic(topic),
      seen,
      correct,
      rawAccuracy: seen ? correct / seen : 0,
      mastery,
      level: levelFor(mastery, seen),
      examWeight,
      priority: examWeight * gap,
      recentAccuracy,
      trend,
      lastSeenAt: rows.length ? rows[rows.length - 1].answeredAt : null,
    };
  });

  const readiness: PortionReadiness[] = (
    ["NATIONAL", "KY_STATE"] as Portion[]
  ).map((portion) => {
    const inPortion = topics.filter((t) => t.portion === portion);
    const weightSum = inPortion.reduce((a, t) => a + t.examWeight, 0) || 1;

    const predictedScore =
      inPortion.reduce((a, t) => a + t.examWeight * t.mastery, 0) / weightSum;
    const coverage =
      inPortion.reduce((a, t) => a + (t.seen > 0 ? t.examWeight : 0), 0) /
      weightSum;

    const answered = inPortion.reduce((a, t) => a + t.seen, 0);
    const correct = inPortion.reduce((a, t) => a + t.correct, 0);

    return {
      portion,
      predictedScore,
      passThreshold: PASS_THRESHOLD,
      onTrack: predictedScore >= PASS_THRESHOLD,
      coverage,
      answered,
      correct,
    };
  });

  const totalAnswered = topics.reduce((a, t) => a + t.seen, 0);
  const totalCorrect = topics.reduce((a, t) => a + t.correct, 0);

  return {
    topics,
    readiness,
    focusTopics: topics
      .slice()
      .sort((a, b) => b.priority - a.priority)
      .slice(0, 5),
    strengths: topics
      .filter((t) => t.seen >= 3)
      .sort((a, b) => b.mastery - a.mastery)
      .slice(0, 3),
    totalAnswered,
    totalCorrect,
    overallAccuracy: totalAnswered ? totalCorrect / totalAnswered : 0,
  };
}

export const LEVEL_STYLE: Record<
  MasteryLevel,
  { label: string; text: string; bg: string; bar: string }
> = {
  untested: {
    label: "Not started",
    text: "text-slate-500",
    bg: "bg-slate-100",
    bar: "bg-slate-300",
  },
  weak: {
    label: "Weak",
    text: "text-rose-700",
    bg: "bg-rose-50",
    bar: "bg-rose-500",
  },
  developing: {
    label: "Developing",
    text: "text-amber-700",
    bg: "bg-amber-50",
    bar: "bg-amber-500",
  },
  solid: {
    label: "Solid",
    text: "text-emerald-700",
    bg: "bg-emerald-50",
    bar: "bg-emerald-500",
  },
  strong: {
    label: "Strong",
    text: "text-emerald-800",
    bg: "bg-emerald-50",
    bar: "bg-emerald-600",
  },
};

export const pct = (n: number) => `${Math.round(n * 100)}%`;
