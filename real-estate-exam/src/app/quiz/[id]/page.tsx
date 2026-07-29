import { redirect } from "next/navigation";
import { currentUserId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getQuestions } from "@/lib/questions";
import { MODE_LABEL, type QuizMode } from "@/lib/selection";
import QuizRunner from "@/components/QuizRunner";

export default async function TakeQuizPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const userId = await currentUserId();
  if (!userId) redirect("/signin");

  const attempt = await prisma.attempt.findFirst({ where: { id, userId } });
  if (!attempt) redirect("/");
  if (attempt.completedAt) redirect(`/quiz/${id}/results`);

  const questions = getQuestions(JSON.parse(attempt.questionIds));
  if (questions.length === 0) redirect("/quiz/new?error=no-questions");

  const mode = attempt.mode as QuizMode;

  return (
    <QuizRunner
      attemptId={attempt.id}
      questions={questions}
      timeLimitSec={attempt.timeLimitSec}
      // In a simulation you don't learn the answer until the end, as on test day.
      instantFeedback={mode !== "exam"}
      modeLabel={MODE_LABEL[mode] ?? "Practice quiz"}
    />
  );
}
