"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { currentUserId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { computeInsights } from "@/lib/analytics";
import {
  TOPICS,
  getQuestion,
  getQuestions,
  type PortionFilter,
} from "@/lib/questions";
import {
  examSimulationSize,
  selectQuestions,
  type QuizMode,
} from "@/lib/selection";

const MODES: QuizMode[] = ["balanced", "weakness", "topic", "missed", "exam"];
const PORTIONS: PortionFilter[] = ["NATIONAL", "KY_STATE", "BOTH"];

async function requireUserId(): Promise<string> {
  const userId = await currentUserId();
  if (!userId) redirect("/signin");
  return userId;
}

/** Loads the history the selection and analytics engines need. */
async function loadHistory(userId: string) {
  const [stats, responses] = await Promise.all([
    prisma.questionStat.findMany({ where: { userId } }),
    prisma.response.findMany({
      where: { attempt: { userId } },
      select: { topic: true, portion: true, correct: true, answeredAt: true },
    }),
  ]);

  return {
    history: stats.map((s) => ({
      questionId: s.questionId,
      timesSeen: s.timesSeen,
      timesCorrect: s.timesCorrect,
      streak: s.streak,
      lastCorrect: s.lastCorrect,
      lastSeenAt: s.lastSeenAt,
    })),
    insights: computeInsights(responses, TOPICS),
  };
}

export async function createAttempt(formData: FormData) {
  const userId = await requireUserId();

  const rawMode = String(formData.get("mode") ?? "balanced") as QuizMode;
  const mode = MODES.includes(rawMode) ? rawMode : "balanced";

  const rawPortion = String(formData.get("portion") ?? "BOTH") as PortionFilter;
  const portion = PORTIONS.includes(rawPortion) ? rawPortion : "BOTH";

  const topics = formData
    .getAll("topics")
    .map(String)
    .filter((t) => TOPICS.includes(t));

  const requested = Number(formData.get("count") ?? 20);
  const count = Number.isFinite(requested)
    ? Math.min(Math.max(Math.trunc(requested), 1), 200)
    : 20;

  const timed = formData.get("timed") === "on";

  const { history, insights } = await loadHistory(userId);

  const questionIds = selectQuestions({
    mode,
    portion,
    count,
    topics,
    history,
    topicStats: insights.topics,
  });

  if (questionIds.length === 0) {
    redirect("/quiz/new?error=no-questions");
  }

  // The exam simulation fixes both its own portion mix and its time limit.
  const sim = examSimulationSize();
  let timeLimitSec: number | null = null;
  if (mode === "exam") {
    timeLimitSec = sim.minutes * 60;
  } else if (timed) {
    // PSI allows a little under two minutes per question.
    timeLimitSec = questionIds.length * 105;
  }

  const attempt = await prisma.attempt.create({
    data: {
      userId,
      mode,
      portion: mode === "exam" ? "BOTH" : portion,
      topics: mode === "topic" && topics.length ? JSON.stringify(topics) : null,
      questionIds: JSON.stringify(questionIds),
      totalCount: questionIds.length,
      timeLimitSec,
    },
  });

  redirect(`/quiz/${attempt.id}`);
}

export interface SubmittedAnswer {
  questionId: string;
  selected: string | null;
  seconds: number;
}

/**
 * Grades an attempt, records every response, and rolls the per-question
 * mastery counters forward. Idempotent: re-submitting a completed attempt is
 * ignored rather than double-counting it.
 */
export async function submitAttempt(
  attemptId: string,
  answers: SubmittedAnswer[]
) {
  const userId = await requireUserId();

  const attempt = await prisma.attempt.findFirst({
    where: { id: attemptId, userId },
  });
  if (!attempt) throw new Error("Attempt not found");
  if (attempt.completedAt) return { alreadyCompleted: true as const };

  const ids: string[] = JSON.parse(attempt.questionIds);
  const allowed = new Set(ids);

  const graded = answers
    .filter((a) => allowed.has(a.questionId))
    .map((a) => {
      const q = getQuestion(a.questionId)!;
      const selected = a.selected && q.choices[a.selected] ? a.selected : null;
      return {
        questionId: q.id,
        topic: q.topic,
        portion: q.portion,
        selected,
        correct: selected === q.answer,
        seconds: Math.max(0, Math.min(Math.trunc(a.seconds || 0), 3600)),
      };
    });

  const correctCount = graded.filter((g) => g.correct).length;

  await prisma.$transaction(async (tx) => {
    await tx.response.createMany({
      data: graded.map((g) => ({ ...g, attemptId })),
    });

    await tx.attempt.update({
      where: { id: attemptId },
      data: { completedAt: new Date(), correctCount },
    });

    // Upsert per-question mastery one row at a time; SQLite has no bulk upsert.
    for (const g of graded) {
      const existing = await tx.questionStat.findUnique({
        where: { userId_questionId: { userId, questionId: g.questionId } },
      });

      if (existing) {
        await tx.questionStat.update({
          where: { id: existing.id },
          data: {
            timesSeen: existing.timesSeen + 1,
            timesCorrect: existing.timesCorrect + (g.correct ? 1 : 0),
            streak: g.correct ? existing.streak + 1 : 0,
            lastCorrect: g.correct,
            lastSeenAt: new Date(),
          },
        });
      } else {
        await tx.questionStat.create({
          data: {
            userId,
            questionId: g.questionId,
            topic: g.topic,
            portion: g.portion,
            timesSeen: 1,
            timesCorrect: g.correct ? 1 : 0,
            streak: g.correct ? 1 : 0,
            lastCorrect: g.correct,
          },
        });
      }
    }
  });

  revalidatePath("/");
  revalidatePath("/progress");
  return { alreadyCompleted: false as const, correctCount };
}

/** Abandons an in-progress attempt without recording a score. */
export async function discardAttempt(attemptId: string) {
  const userId = await requireUserId();
  await prisma.attempt.deleteMany({
    where: { id: attemptId, userId, completedAt: null },
  });
  revalidatePath("/");
  redirect("/");
}

/** Wipes all study history for the signed-in user. */
export async function resetProgress() {
  const userId = await requireUserId();
  await prisma.$transaction([
    prisma.attempt.deleteMany({ where: { userId } }),
    prisma.questionStat.deleteMany({ where: { userId } }),
  ]);
  revalidatePath("/");
  revalidatePath("/progress");
  redirect("/progress");
}

export async function loadAttemptQuestions(attemptId: string) {
  const userId = await requireUserId();
  const attempt = await prisma.attempt.findFirst({
    where: { id: attemptId, userId },
  });
  if (!attempt) return null;
  return getQuestions(JSON.parse(attempt.questionIds));
}
