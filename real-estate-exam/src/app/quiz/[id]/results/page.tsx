import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUserId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  PASS_THRESHOLD,
  getQuestion,
  topicLabel,
  uniqueNotes,
} from "@/lib/questions";
import { MODE_LABEL, type QuizMode } from "@/lib/selection";
import { pct } from "@/lib/analytics";
import { RichText } from "@/components/RichText";

export default async function ResultsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const userId = await currentUserId();
  if (!userId) redirect("/signin");

  const attempt = await prisma.attempt.findFirst({
    where: { id, userId },
    include: { responses: { orderBy: { answeredAt: "asc" } } },
  });
  if (!attempt) redirect("/");
  if (!attempt.completedAt) redirect(`/quiz/${id}`);

  const { responses } = attempt;
  const score = attempt.totalCount
    ? attempt.correctCount / attempt.totalCount
    : 0;
  const passed = score >= PASS_THRESHOLD;
  const mode = attempt.mode as QuizMode;

  // Per-portion breakdown matters because each portion is scored separately.
  const portions = (["NATIONAL", "KY_STATE"] as const)
    .map((p) => {
      const rows = responses.filter((r) => r.portion === p);
      return {
        portion: p,
        label: p === "NATIONAL" ? "National" : "Kentucky",
        total: rows.length,
        correct: rows.filter((r) => r.correct).length,
      };
    })
    .filter((p) => p.total > 0);

  const byTopic = new Map<string, { total: number; correct: number }>();
  for (const r of responses) {
    const entry = byTopic.get(r.topic) ?? { total: 0, correct: 0 };
    entry.total += 1;
    if (r.correct) entry.correct += 1;
    byTopic.set(r.topic, entry);
  }
  const topicRows = [...byTopic.entries()]
    .map(([topic, v]) => ({ topic, ...v, accuracy: v.correct / v.total }))
    .sort((a, b) => a.accuracy - b.accuracy);

  const missed = responses.filter((r) => !r.correct);
  const totalSeconds = responses.reduce((a, r) => a + (r.seconds ?? 0), 0);

  return (
    <div className="space-y-8">
      {/* score header */}
      <div className="card p-6">
        <div className="label">{MODE_LABEL[mode] ?? "Quiz"} · results</div>

        <div className="mt-3 flex flex-wrap items-end gap-6">
          <div>
            <div
              className={`text-5xl font-bold tabular-nums ${
                passed ? "text-emerald-600" : "text-rose-600"
              }`}
            >
              {pct(score)}
            </div>
            <div className="mt-1 text-sm text-ink-soft">
              {attempt.correctCount} of {attempt.totalCount} correct
            </div>
          </div>

          <div className="rounded-lg bg-slate-50 px-4 py-3 text-sm">
            <div className="label">Pass mark</div>
            <div className="mt-0.5 font-semibold">
              {pct(PASS_THRESHOLD)} per portion
            </div>
            <div
              className={`mt-1 font-medium ${
                passed ? "text-emerald-700" : "text-rose-700"
              }`}
            >
              {passed ? "Above the bar" : "Below the bar"}
            </div>
          </div>

          <div className="rounded-lg bg-slate-50 px-4 py-3 text-sm">
            <div className="label">Time</div>
            <div className="mt-0.5 font-semibold tabular-nums">
              {Math.floor(totalSeconds / 60)}m {totalSeconds % 60}s
            </div>
            <div className="mt-1 text-ink-faint">
              {attempt.totalCount
                ? `${Math.round(totalSeconds / attempt.totalCount)}s per question`
                : "—"}
            </div>
          </div>
        </div>

        {portions.length > 1 && (
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {portions.map((p) => {
              const acc = p.correct / p.total;
              const ok = acc >= PASS_THRESHOLD;
              return (
                <div key={p.portion} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm font-medium">{p.label} portion</span>
                    <span
                      className={`text-sm font-semibold tabular-nums ${
                        ok ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      {pct(acc)}
                    </span>
                  </div>
                  <div className="meter mt-2">
                    <div
                      className={`h-full ${ok ? "bg-emerald-500" : "bg-rose-500"}`}
                      style={{ width: `${acc * 100}%` }}
                    />
                  </div>
                  <div className="mt-1 text-xs text-ink-faint">
                    {p.correct}/{p.total} correct
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-6 flex flex-wrap gap-3">
          <Link className="btn-primary" href="/quiz/new">
            New quiz
          </Link>
          <Link className="btn-secondary" href="/progress">
            See progress
          </Link>
        </div>
      </div>

      {/* topic breakdown */}
      {topicRows.length > 1 && (
        <section>
          <h2 className="mb-3 text-lg">How each topic went</h2>
          <div className="card divide-y divide-slate-100">
            {topicRows.map((row) => (
              <div key={row.topic} className="flex items-center gap-4 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">
                    {topicLabel(row.topic)}
                  </div>
                  <div className="meter mt-1.5">
                    <div
                      className={`h-full ${
                        row.accuracy >= PASS_THRESHOLD
                          ? "bg-emerald-500"
                          : row.accuracy >= 0.5
                            ? "bg-amber-500"
                            : "bg-rose-500"
                      }`}
                      style={{ width: `${row.accuracy * 100}%` }}
                    />
                  </div>
                </div>
                <div className="shrink-0 text-sm tabular-nums text-ink-soft">
                  {row.correct}/{row.total}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* review the misses */}
      <section>
        <h2 className="mb-1 text-lg">
          {missed.length === 0
            ? "Nothing missed — clean sheet"
            : `Review your ${missed.length} miss${missed.length === 1 ? "" : "es"}`}
        </h2>
        <p className="mb-3 text-sm text-ink-faint">
          {missed.length === 0
            ? "Every question in this quiz was correct."
            : "Read why each wrong choice is wrong — that is what PSI tests."}
        </p>

        <div className="space-y-4">
          {missed.map((r) => {
            const q = getQuestion(r.questionId);
            if (!q) return null;
            return (
              <div key={r.id} className="card p-5">
                <div className="mb-2 text-xs text-ink-faint">
                  {topicLabel(q.topic)}
                </div>
                <p className="font-medium leading-relaxed">
                  <RichText text={q.question} />
                </p>

                <div className="mt-3 space-y-1.5 text-sm">
                  {(["A", "B", "C", "D"] as const)
                    .filter((l) => q.choices[l])
                    .map((l) => {
                      const isAnswer = l === q.answer;
                      const wasPicked = l === r.selected;
                      return (
                        <div
                          key={l}
                          className={`flex items-start gap-2 rounded-md px-2 py-1.5 ${
                            isAnswer
                              ? "bg-emerald-50 text-emerald-900"
                              : wasPicked
                                ? "bg-rose-50 text-rose-900"
                                : "text-ink-soft"
                          }`}
                        >
                          <span className="font-semibold">{l}</span>
                          <span className="leading-relaxed">
                            <RichText text={q.choices[l]} />
                          </span>
                          {isAnswer && (
                            <span className="ml-auto shrink-0 text-xs font-semibold">
                              correct
                            </span>
                          )}
                          {wasPicked && !isAnswer && (
                            <span className="ml-auto shrink-0 text-xs font-semibold">
                              you picked
                            </span>
                          )}
                        </div>
                      );
                    })}
                  {r.selected === null && (
                    <div className="px-2 text-xs italic text-ink-faint">
                      Left blank
                    </div>
                  )}
                </div>

                <div className="mt-3 border-t border-slate-100 pt-3 text-sm leading-relaxed text-ink-soft">
                  <RichText text={q.explanation} />
                  {uniqueNotes(q).length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {uniqueNotes(q).map((note) => (
                        <li key={note}>
                          <RichText text={note} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
