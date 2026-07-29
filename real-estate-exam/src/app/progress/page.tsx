import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUserId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { LEVEL_STYLE, computeInsights, pct } from "@/lib/analytics";
import { PASS_THRESHOLD, TOPICS } from "@/lib/questions";
import { MODE_LABEL, type QuizMode } from "@/lib/selection";
import { resetProgress } from "@/app/actions";

const TREND_MARK = { up: "▲", down: "▼", flat: "—" } as const;
const TREND_STYLE = {
  up: "text-emerald-600",
  down: "text-rose-600",
  flat: "text-ink-faint",
} as const;

export default async function ProgressPage() {
  const userId = await currentUserId();
  if (!userId) redirect("/signin");

  const [responses, attempts] = await Promise.all([
    prisma.response.findMany({
      where: { attempt: { userId } },
      select: { topic: true, portion: true, correct: true, answeredAt: true },
    }),
    prisma.attempt.findMany({
      where: { userId, completedAt: { not: null } },
      orderBy: { completedAt: "asc" },
    }),
  ]);

  const insights = computeInsights(responses, TOPICS);

  if (insights.totalAnswered === 0) {
    return (
      <div className="card p-8 text-center">
        <h1 className="text-xl">No progress yet</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-ink-soft">
          Take your first quiz and this page will show per-topic mastery, trends,
          and a projected score for each exam portion.
        </p>
        <Link className="btn-primary mt-5" href="/quiz/new">
          Take a quiz
        </Link>
      </div>
    );
  }

  const groups = (["NATIONAL", "KY_STATE"] as const).map((portion) => ({
    portion,
    label: portion === "NATIONAL" ? "National portion" : "Kentucky portion",
    topics: insights.topics
      .filter((t) => t.portion === portion)
      .sort((a, b) => b.priority - a.priority),
    readiness: insights.readiness.find((r) => r.portion === portion)!,
  }));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl">Progress</h1>
          <p className="mt-1 text-sm text-ink-soft">
            {insights.totalAnswered} answers across {attempts.length} quiz
            {attempts.length === 1 ? "" : "zes"} ·{" "}
            {pct(insights.overallAccuracy)} lifetime accuracy
          </p>
        </div>
        <Link className="btn-primary" href="/quiz/new?mode=weakness">
          Drill weak spots
        </Link>
      </div>

      {/* score history */}
      {attempts.length > 1 && (
        <section className="card p-5">
          <h2 className="text-sm font-semibold">Score history</h2>
          <div className="mt-4 flex items-end gap-1.5" style={{ height: 120 }}>
            {attempts.map((a) => {
              const score = a.totalCount ? a.correctCount / a.totalCount : 0;
              return (
                <div
                  key={a.id}
                  className="group relative flex-1"
                  style={{ minWidth: 8 }}
                >
                  <div
                    className={`w-full rounded-t ${
                      score >= PASS_THRESHOLD ? "bg-emerald-500" : "bg-amber-500"
                    }`}
                    style={{ height: Math.max(score * 120, 3) }}
                    title={`${pct(score)} — ${MODE_LABEL[a.mode as QuizMode]} — ${a.completedAt?.toLocaleDateString()}`}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-ink-faint">
            <span>Oldest</span>
            <span>Green = at or above the {pct(PASS_THRESHOLD)} pass mark</span>
            <span>Newest</span>
          </div>
        </section>
      )}

      {/* per-portion topic tables */}
      {groups.map((group) => (
        <section key={group.portion}>
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg">{group.label}</h2>
            <span className="text-sm text-ink-soft">
              Projected{" "}
              <span
                className={`font-semibold ${
                  group.readiness.onTrack ? "text-emerald-600" : "text-amber-600"
                }`}
              >
                {group.readiness.answered ? pct(group.readiness.predictedScore) : "—"}
              </span>{" "}
              · need {pct(PASS_THRESHOLD)}
            </span>
          </div>

          <div className="card overflow-hidden">
            <div className="hidden items-center gap-4 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium uppercase tracking-wide text-ink-faint sm:flex">
              <span className="flex-1">Topic</span>
              <span className="w-20 text-right">Mastery</span>
              <span className="w-16 text-right">Answered</span>
              <span className="w-14 text-right">Trend</span>
              <span className="w-20 text-right">Exam wt.</span>
            </div>

            <div className="divide-y divide-slate-100">
              {group.topics.map((t) => {
                const style = LEVEL_STYLE[t.level];
                return (
                  <div
                    key={t.topic}
                    className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:flex-nowrap"
                  >
                    <div className="min-w-0 flex-1 basis-full sm:basis-auto">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">
                          {t.label}
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${style.bg} ${style.text}`}
                        >
                          {style.label}
                        </span>
                      </div>
                      <div className="meter mt-1.5 max-w-sm">
                        {/* An untested topic's mastery is only the prior, so
                            show an empty bar rather than implying progress. */}
                        <div
                          className={`h-full ${style.bar}`}
                          style={{ width: t.seen ? `${t.mastery * 100}%` : "0%" }}
                        />
                      </div>
                    </div>

                    <span className="w-20 text-right text-sm font-semibold tabular-nums">
                      {t.seen ? pct(t.mastery) : "—"}
                    </span>
                    <span className="w-16 text-right text-sm tabular-nums text-ink-soft">
                      {t.seen ? `${t.correct}/${t.seen}` : "0"}
                    </span>
                    <span
                      className={`w-14 text-right text-sm ${
                        t.trend ? TREND_STYLE[t.trend] : "text-ink-faint"
                      }`}
                      title={
                        t.trend
                          ? `Recent 10 answers vs the 10 before: ${t.trend}`
                          : "Not enough history for a trend"
                      }
                    >
                      {t.trend ? TREND_MARK[t.trend] : "·"}
                    </span>
                    <span className="w-20 text-right text-xs text-ink-faint tabular-nums">
                      {pct(t.examWeight)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      ))}

      <section className="card p-5">
        <h2 className="text-sm font-semibold">How mastery is calculated</h2>
        <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-ink-soft">
          <li>
            Answers are <strong>recency-weighted</strong> — each one loses half
            its influence every 14 days, so mastery reflects where you are now.
          </li>
          <li>
            Estimates are <strong>smoothed toward 60%</strong> until you have
            real volume, so 2-for-2 on a topic does not read as mastered.
          </li>
          <li>
            <strong>Exam wt.</strong> is the topic&apos;s share of its portion on
            the real PSI outline. Focus order multiplies that weight by how far
            you are from comfortable, so effort goes where it moves your score.
          </li>
        </ul>
      </section>

      <form action={resetProgress}>
        <button
          className="btn-secondary text-rose-700 hover:bg-rose-50"
          type="submit"
        >
          Reset all my progress
        </button>
      </form>
    </div>
  );
}
