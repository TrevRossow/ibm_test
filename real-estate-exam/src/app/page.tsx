import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { LEVEL_STYLE, computeInsights, pct } from "@/lib/analytics";
import { BANK_STATS, PASS_THRESHOLD, TOPICS } from "@/lib/questions";
import { MODE_LABEL, type QuizMode } from "@/lib/selection";

function ReadinessCard({
  label,
  score,
  coverage,
  answered,
}: {
  label: string;
  score: number;
  coverage: number;
  answered: number;
}) {
  const onTrack = score >= PASS_THRESHOLD;
  const untouched = answered === 0;

  return (
    <div className="card p-5">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-medium">{label} portion</span>
        <span
          className={`text-2xl font-bold tabular-nums ${
            untouched
              ? "text-slate-400"
              : onTrack
                ? "text-emerald-600"
                : "text-amber-600"
          }`}
        >
          {untouched ? "—" : pct(score)}
        </span>
      </div>

      <div className="meter relative mt-3">
        <div
          className={`h-full transition-all ${
            onTrack ? "bg-emerald-500" : "bg-amber-500"
          }`}
          style={{ width: untouched ? "0%" : `${Math.min(score, 1) * 100}%` }}
        />
        {/* pass mark */}
        <div
          className="absolute top-0 h-full w-0.5 bg-ink/40"
          style={{ left: `${PASS_THRESHOLD * 100}%` }}
          aria-hidden="true"
        />
      </div>

      <p className="mt-2 text-xs text-ink-faint">
        {untouched
          ? "No questions answered yet"
          : `${pct(coverage)} of exam weight covered · ${answered} answered`}
      </p>
      <p className="mt-1 text-xs text-ink-faint">
        Pass mark {pct(PASS_THRESHOLD)} (marked)
      </p>
    </div>
  );
}

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user) redirect("/signin");
  const userId = session.user.id;

  const [responses, attempts, inProgress] = await Promise.all([
    prisma.response.findMany({
      where: { attempt: { userId } },
      select: { topic: true, portion: true, correct: true, answeredAt: true },
    }),
    prisma.attempt.findMany({
      where: { userId, completedAt: { not: null } },
      orderBy: { completedAt: "desc" },
      take: 5,
    }),
    prisma.attempt.findFirst({
      where: { userId, completedAt: null },
      orderBy: { startedAt: "desc" },
    }),
  ]);

  const insights = computeInsights(responses, TOPICS);
  const isNew = insights.totalAnswered === 0;
  const national = insights.readiness.find((r) => r.portion === "NATIONAL")!;
  const kentucky = insights.readiness.find((r) => r.portion === "KY_STATE")!;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl">
            {isNew
              ? `Welcome, ${session.user.name?.split(" ")[0] ?? "there"}`
              : "Your readiness"}
          </h1>
          <p className="mt-1 text-sm text-ink-soft">
            {isNew
              ? `${BANK_STATS.total} explained questions are loaded. Take a quiz and this page fills in.`
              : `${insights.totalAnswered} questions answered · ${pct(insights.overallAccuracy)} lifetime accuracy`}
          </p>
        </div>
        <Link className="btn-primary" href="/quiz/new">
          New quiz
        </Link>
      </div>

      {inProgress && (
        <div className="card flex flex-wrap items-center gap-4 border-brand-300 bg-brand-50 p-4">
          <div className="text-sm">
            <span className="font-medium">You have a quiz in progress</span>
            <span className="ml-2 text-ink-faint">
              {MODE_LABEL[inProgress.mode as QuizMode]} ·{" "}
              {inProgress.totalCount} questions
            </span>
          </div>
          <Link className="btn-primary ml-auto" href={`/quiz/${inProgress.id}`}>
            Resume
          </Link>
        </div>
      )}

      {/* readiness */}
      <section className="grid gap-4 sm:grid-cols-2">
        <ReadinessCard
          label="National"
          score={national.predictedScore}
          coverage={national.coverage}
          answered={national.answered}
        />
        <ReadinessCard
          label="Kentucky"
          score={kentucky.predictedScore}
          coverage={kentucky.coverage}
          answered={kentucky.answered}
        />
      </section>

      {!isNew && (
        <p className="-mt-4 text-xs text-ink-faint">
          Projected scores weight each topic by its share of the real PSI exam
          and discount older answers, so they track current mastery rather than
          lifetime totals.
        </p>
      )}

      {/* focus areas */}
      <section>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-lg">
            {isNew ? "Where to start" : "Focus on these next"}
          </h2>
          <Link
            className="text-sm text-brand-600 hover:underline"
            href="/progress"
          >
            All topics →
          </Link>
        </div>

        <div className="card divide-y divide-slate-100">
          {insights.focusTopics.map((t) => {
            const style = LEVEL_STYLE[t.level];
            return (
              <div key={t.topic} className="flex items-center gap-4 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">
                      {t.label}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${style.bg} ${style.text}`}
                    >
                      {style.label}
                    </span>
                    {t.portion === "KY_STATE" && (
                      <span className="shrink-0 text-xs text-ink-faint">KY</span>
                    )}
                  </div>
                  <div className="meter mt-1.5">
                    <div
                      className={`h-full ${style.bar}`}
                      style={{ width: t.seen ? `${t.mastery * 100}%` : "0%" }}
                    />
                  </div>
                </div>
                <div className="shrink-0 text-right text-sm">
                  <div className="font-semibold tabular-nums">
                    {t.seen > 0 ? pct(t.mastery) : "—"}
                  </div>
                  <div className="text-xs text-ink-faint">
                    {t.seen > 0 ? `${t.correct}/${t.seen}` : "untested"}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <Link className="btn-secondary" href="/quiz/new?mode=weakness">
            Drill my weak spots
          </Link>
          <Link className="btn-secondary" href="/quiz/new?mode=exam">
            Full exam simulation
          </Link>
        </div>
      </section>

      {/* history */}
      {attempts.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg">Recent quizzes</h2>
          <div className="card divide-y divide-slate-100">
            {attempts.map((a) => {
              const score = a.totalCount ? a.correctCount / a.totalCount : 0;
              return (
                <Link
                  key={a.id}
                  href={`/quiz/${a.id}/results`}
                  className="flex items-center gap-4 px-4 py-3 transition hover:bg-slate-50"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">
                      {MODE_LABEL[a.mode as QuizMode] ?? a.mode}
                    </div>
                    <div className="text-xs text-ink-faint">
                      {a.completedAt?.toLocaleDateString()} · {a.totalCount}{" "}
                      questions
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-sm font-semibold tabular-nums ${
                      score >= PASS_THRESHOLD
                        ? "text-emerald-600"
                        : "text-rose-600"
                    }`}
                  >
                    {pct(score)}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
