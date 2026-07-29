import { redirect } from "next/navigation";
import { currentUserId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { BANK_STATS, QUESTIONS, TOPICS, topicLabel } from "@/lib/questions";
import ReviewBrowser from "@/components/ReviewBrowser";

export default async function ReviewPage() {
  const userId = await currentUserId();
  if (!userId) redirect("/signin");

  const stats = await prisma.questionStat.findMany({
    where: { userId },
    select: { questionId: true, timesSeen: true, timesCorrect: true },
  });

  const history = Object.fromEntries(
    stats.map((s) => [s.questionId, { seen: s.timesSeen, correct: s.timesCorrect }])
  );
  const topicLabels = Object.fromEntries(TOPICS.map((t) => [t, topicLabel(t)]));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl">Review the bank</h1>
        <p className="mt-1 text-sm text-ink-soft">
          All {BANK_STATS.total} questions with full explanations. Search a term,
          filter to a topic, or narrow to questions you have missed.
        </p>
      </div>

      <ReviewBrowser
        questions={QUESTIONS}
        topics={TOPICS}
        topicLabels={topicLabels}
        history={history}
      />
    </div>
  );
}
