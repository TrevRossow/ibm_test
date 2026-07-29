import {
  EXAM_BLUEPRINT,
  QUESTIONS,
  TOPIC_EXAM_WEIGHT,
  questionsForPortion,
  type PortionFilter,
  type Question,
} from "./questions";
import type { TopicStat } from "./analytics";

export type QuizMode = "balanced" | "weakness" | "topic" | "missed" | "exam";

export const MODE_LABEL: Record<QuizMode, string> = {
  balanced: "Exam-weighted",
  weakness: "Target my weak spots",
  topic: "Specific topics",
  missed: "Questions I've missed",
  exam: "Full exam simulation",
};

export const MODE_DESCRIPTION: Record<QuizMode, string> = {
  balanced:
    "Draws questions in the same proportions PSI uses, so your score approximates a real sitting.",
  weakness:
    "Concentrates on your lowest-mastery topics and questions you've missed before.",
  topic: "Drill one or more sections until they stick.",
  missed:
    "Pure error review — only questions you've answered incorrectly at least once.",
  exam: "Timed, full-length simulation of both scored portions.",
};

export interface QuestionHistory {
  questionId: string;
  timesSeen: number;
  timesCorrect: number;
  streak: number;
  lastCorrect: boolean;
  lastSeenAt: Date;
}

export interface SelectionInput {
  mode: QuizMode;
  portion: PortionFilter;
  count: number;
  topics?: string[];
  history: QuestionHistory[];
  topicStats?: TopicStat[];
  /** Injectable for deterministic tests. */
  random?: () => number;
}

/** Weighted sample without replacement. */
function weightedSample<T>(
  items: T[],
  weightOf: (item: T) => number,
  n: number,
  random: () => number
): T[] {
  const pool = items.map((item) => ({
    item,
    weight: Math.max(weightOf(item), 1e-6),
  }));
  const picked: T[] = [];

  while (picked.length < n && pool.length > 0) {
    const total = pool.reduce((a, p) => a + p.weight, 0);
    let roll = random() * total;
    let index = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      roll -= pool[i].weight;
      if (roll <= 0) {
        index = i;
        break;
      }
    }
    picked.push(pool[index].item);
    pool.splice(index, 1);
  }
  return picked;
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Spaced-repetition weight for a single question.
 *
 * Never-seen questions get a solid baseline. Questions answered wrong recently
 * are boosted hard. Questions on a long correct streak decay so they stop
 * crowding out material that still needs work — but never to zero, so nothing
 * disappears from rotation permanently.
 */
function questionWeight(
  q: Question,
  history: Map<string, QuestionHistory>,
  now: number
): number {
  const h = history.get(q.id);
  if (!h || h.timesSeen === 0) return 1.0;

  const accuracy = h.timesCorrect / h.timesSeen;
  // 0.25 when always right, 2.25 when always wrong.
  let weight = 0.25 + 2 * (1 - accuracy);

  // Recently missed questions are the highest-value review.
  if (!h.lastCorrect) weight *= 2;

  // Decay by streak: each consecutive correct answer halves the weight.
  weight *= Math.pow(0.5, Math.min(h.streak, 4));

  // Restore weight as time passes since the last sighting (forgetting curve).
  const daysSince = (now - h.lastSeenAt.getTime()) / 86_400_000;
  weight *= 1 + Math.min(daysSince / 7, 2);

  return Math.max(weight, 0.05);
}

/**
 * Builds a quiz. Returns question ids in presentation order.
 *
 * Selection happens in two stages: topics are weighted according to the mode,
 * then individual questions within a topic are weighted by spaced repetition.
 * This keeps a "weak topics" quiz from repeatedly serving the same handful of
 * questions.
 */
export function selectQuestions(input: SelectionInput): string[] {
  const {
    mode,
    portion,
    count,
    topics,
    history,
    topicStats = [],
    random = Math.random,
  } = input;
  const now = Date.now();
  const historyMap = new Map(history.map((h) => [h.questionId, h]));
  const masteryByTopic = new Map(topicStats.map((t) => [t.topic, t]));

  // ---- exam simulation: fixed per-portion counts, blueprint-weighted -------
  if (mode === "exam") {
    const national = drawForPortion(
      "NATIONAL",
      EXAM_BLUEPRINT.NATIONAL.scoredQuestions
    );
    const kentucky = drawForPortion(
      "KY_STATE",
      EXAM_BLUEPRINT.KY_STATE.scoredQuestions
    );
    // National first, then Kentucky, mirroring how the real exam is sat.
    return [...national, ...kentucky];
  }

  let candidates = questionsForPortion(portion);

  if (mode === "topic" && topics?.length) {
    candidates = candidates.filter((q) => topics.includes(q.topic));
  }

  if (mode === "missed") {
    const missed = new Set(
      history
        .filter((h) => h.timesSeen > h.timesCorrect)
        .map((h) => h.questionId)
    );
    candidates = candidates.filter((q) => missed.has(q.id));
    // Nothing missed yet (or all since mastered) — fall back to exam-weighted.
    if (candidates.length === 0) {
      return selectQuestions({ ...input, mode: "balanced" });
    }
  }

  if (candidates.length === 0) return [];

  const topicWeight = (topic: string): number => {
    if (mode === "topic" || mode === "missed") return 1;

    const examWeight = TOPIC_EXAM_WEIGHT[topic] ?? 0.01;
    if (mode === "balanced") return examWeight;

    // weakness: exam weight amplified by how far the topic is from solid.
    const stat = masteryByTopic.get(topic);
    const mastery = stat?.mastery ?? 0.6;
    const gap = Math.max(0.05, 0.95 - mastery);
    return examWeight * Math.pow(gap, 1.5) * 8;
  };

  const picked = weightedSample(
    candidates,
    (q) => topicWeight(q.topic) * questionWeight(q, historyMap, now),
    Math.min(count, candidates.length),
    random
  );

  return shuffle(picked, random).map((q) => q.id);

  /** Draws `n` questions for one portion, distributed by blueprint weight. */
  function drawForPortion(p: "NATIONAL" | "KY_STATE", n: number): string[] {
    const pool = QUESTIONS.filter((q) => q.portion === p);
    // The bank may hold fewer questions than the real portion has.
    const take = Math.min(n, pool.length);
    const drawn = weightedSample(
      pool,
      (q) => (TOPIC_EXAM_WEIGHT[q.topic] ?? 0.01) * 100,
      take,
      random
    );
    return shuffle(drawn, random).map((q) => q.id);
  }
}

/** How many questions an exam simulation will actually contain. */
export function examSimulationSize() {
  const national = Math.min(
    EXAM_BLUEPRINT.NATIONAL.scoredQuestions,
    QUESTIONS.filter((q) => q.portion === "NATIONAL").length
  );
  const kentucky = Math.min(
    EXAM_BLUEPRINT.KY_STATE.scoredQuestions,
    QUESTIONS.filter((q) => q.portion === "KY_STATE").length
  );
  return {
    national,
    kentucky,
    total: national + kentucky,
    minutes: EXAM_BLUEPRINT.NATIONAL.minutes + EXAM_BLUEPRINT.KY_STATE.minutes,
  };
}
