import { redirect } from "next/navigation";
import { currentUserId } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { computeInsights, pct } from "@/lib/analytics";
import {
  BANK_STATS,
  QUESTIONS,
  TOPICS,
  portionOfTopic,
  topicLabel,
} from "@/lib/questions";
import {
  MODE_DESCRIPTION,
  MODE_LABEL,
  examSimulationSize,
  type QuizMode,
} from "@/lib/selection";
import { createAttempt } from "@/app/actions";

const MODES: QuizMode[] = ["balanced", "weakness", "topic", "missed", "exam"];

export default async function NewQuizPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; mode?: string }>;
}) {
  const { error, mode: presetMode } = await searchParams;
  const userId = await currentUserId();
  if (!userId) redirect("/signin");

  const [responses, stats] = await Promise.all([
    prisma.response.findMany({
      where: { attempt: { userId } },
      select: { topic: true, portion: true, correct: true, answeredAt: true },
    }),
    prisma.questionStat.findMany({ where: { userId } }),
  ]);

  const insights = computeInsights(responses, TOPICS);
  const missedCount = stats.filter((s) => s.timesSeen > s.timesCorrect).length;
  const sim = examSimulationSize();

  const defaultMode: QuizMode =
    presetMode && MODES.includes(presetMode as QuizMode)
      ? (presetMode as QuizMode)
      : responses.length > 0
        ? "weakness"
        : "balanced";

  const focus = insights.focusTopics.slice(0, 3);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl">Build a quiz</h1>
        <p className="mt-1 text-sm text-ink-soft">
          {BANK_STATS.total} questions available · {BANK_STATS.national} National
          · {BANK_STATS.kentucky} Kentucky
        </p>
      </div>

      {error === "no-questions" && (
        <div className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
          No questions matched those filters. Try widening the portion or picking
          more topics.
        </div>
      )}

      {focus.length > 0 && insights.totalAnswered > 0 && (
        <div className="card bg-brand-50/60 p-4 text-sm">
          <span className="font-medium">Suggested focus: </span>
          <span className="text-ink-soft">
            {focus.map((t) => `${t.label} (${pct(t.mastery)})`).join(" · ")}
          </span>
        </div>
      )}

      <form action={createAttempt} className="space-y-6">
        {/* mode */}
        <fieldset className="card p-5">
          <legend className="label px-1">Quiz type</legend>
          <div className="mt-2 space-y-2">
            {MODES.map((m) => {
              const disabled = m === "missed" && missedCount === 0;
              return (
                <label
                  key={m}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50 ${
                    disabled
                      ? "cursor-not-allowed border-slate-200 opacity-50"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="radio"
                    name="mode"
                    value={m}
                    defaultChecked={m === defaultMode}
                    disabled={disabled}
                    className="mt-1"
                  />
                  <span>
                    <span className="block text-sm font-medium">
                      {MODE_LABEL[m]}
                      {m === "missed" && missedCount > 0 && (
                        <span className="ml-2 text-xs font-normal text-ink-faint">
                          {missedCount} available
                        </span>
                      )}
                      {m === "exam" && (
                        <span className="ml-2 text-xs font-normal text-ink-faint">
                          {sim.total} questions · {sim.minutes} min
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block text-xs text-ink-faint">
                      {MODE_DESCRIPTION[m]}
                      {m === "missed" && missedCount === 0 && (
                        <> Take a quiz first to unlock this.</>
                      )}
                      {m === "exam" && sim.kentucky < 40 && (
                        <>
                          {" "}
                          The bank has {sim.kentucky} Kentucky questions, so the
                          state portion is shorter than the real 40.
                        </>
                      )}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* portion + length */}
        <div className="grid gap-6 sm:grid-cols-2">
          <fieldset className="card p-5">
            <legend className="label px-1">Portion</legend>
            <div className="mt-2 space-y-2">
              {(
                [
                  ["BOTH", "National + Kentucky"],
                  ["NATIONAL", `National only (${BANK_STATS.national})`],
                  ["KY_STATE", `Kentucky only (${BANK_STATS.kentucky})`],
                ] as const
              ).map(([value, label]) => (
                <label
                  key={value}
                  className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 p-2.5 text-sm transition hover:bg-slate-50 has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50"
                >
                  <input
                    type="radio"
                    name="portion"
                    value={value}
                    defaultChecked={value === "BOTH"}
                  />
                  {label}
                </label>
              ))}
            </div>
            <p className="mt-3 text-xs text-ink-faint">
              Ignored for the full exam simulation, which always covers both.
            </p>
          </fieldset>

          <fieldset className="card p-5">
            <legend className="label px-1">Length</legend>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {[10, 20, 25, 40, 60, 80].map((n) => (
                <label
                  key={n}
                  className="flex cursor-pointer items-center justify-center rounded-lg border border-slate-200 py-2 text-sm transition hover:bg-slate-50 has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50 has-[:checked]:font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500 has-[:focus-visible]:ring-offset-2"
                >
                  <input
                    type="radio"
                    name="count"
                    value={n}
                    defaultChecked={n === 20}
                    className="sr-only"
                  />
                  {n}
                </label>
              ))}
            </div>

            <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm">
              <input type="checkbox" name="timed" className="mt-0.5" />
              <span>
                Timed
                <span className="mt-0.5 block text-xs text-ink-faint">
                  1:45 per question, matching PSI&apos;s pace.
                </span>
              </span>
            </label>
          </fieldset>
        </div>

        {/* topics */}
        <fieldset className="card p-5">
          <legend className="label px-1">
            Topics — only used for &ldquo;Specific topics&rdquo;
          </legend>
          <div className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-2">
            {TOPICS.map((topic) => {
              const stat = insights.topics.find((t) => t.topic === topic);
              const count = QUESTIONS.filter((q) => q.topic === topic).length;
              return (
                <label
                  key={topic}
                  className="flex cursor-pointer items-center gap-2 rounded px-1 py-1.5 text-sm hover:bg-slate-50"
                >
                  <input type="checkbox" name="topics" value={topic} />
                  <span className="min-w-0 flex-1 truncate">
                    {topicLabel(topic)}
                  </span>
                  <span className="shrink-0 text-xs text-ink-faint">
                    {portionOfTopic(topic) === "KY_STATE" ? "KY · " : ""}
                    {count}
                    {stat && stat.seen > 0 && ` · ${pct(stat.mastery)}`}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <button className="btn-primary px-6 py-2.5" type="submit">
          Start quiz
        </button>
      </form>
    </div>
  );
}
