"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { topicLabel, uniqueNotes, type Question } from "@/lib/question-utils";
import { submitAttempt, type SubmittedAnswer } from "@/app/actions";
import { RichText } from "./RichText";

const LETTERS = ["A", "B", "C", "D"] as const;

interface Props {
  attemptId: string;
  questions: Question[];
  timeLimitSec: number | null;
  /** Show the answer immediately after each pick (off for exam simulation). */
  instantFeedback: boolean;
  modeLabel: string;
}

type Answers = Record<string, string | null>;

function storageKey(attemptId: string) {
  return `quiz-progress:${attemptId}`;
}

function formatClock(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export default function QuizRunner({
  attemptId,
  questions,
  timeLimitSec,
  instantFeedback,
  modeLabel,
}: Props) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Answers>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [elapsed, setElapsed] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Per-question time spent, accumulated as the user moves around.
  const perQuestion = useRef<Record<string, number>>({});
  const lastTick = useRef<number>(Date.now());
  const submitted = useRef(false);

  const current = questions[index];
  const answeredCount = useMemo(
    () => Object.values(answers).filter((v) => v !== null && v !== undefined).length,
    [answers]
  );

  // ---- restore in-progress work across an accidental refresh --------------
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey(attemptId));
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        answers?: Answers;
        revealed?: Record<string, boolean>;
        flagged?: Record<string, boolean>;
        elapsed?: number;
        perQuestion?: Record<string, number>;
        index?: number;
      };
      if (saved.answers) setAnswers(saved.answers);
      if (saved.revealed) setRevealed(saved.revealed);
      if (saved.flagged) setFlagged(saved.flagged);
      if (typeof saved.elapsed === "number") setElapsed(saved.elapsed);
      if (saved.perQuestion) perQuestion.current = saved.perQuestion;
      if (typeof saved.index === "number") {
        setIndex(Math.min(Math.max(saved.index, 0), questions.length - 1));
      }
    } catch {
      // A corrupt cache should never block starting the quiz.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attemptId]);

  useEffect(() => {
    try {
      localStorage.setItem(
        storageKey(attemptId),
        JSON.stringify({
          answers,
          revealed,
          flagged,
          elapsed,
          index,
          perQuestion: perQuestion.current,
        })
      );
    } catch {
      // Private-mode / quota failures are non-fatal.
    }
  }, [attemptId, answers, revealed, flagged, elapsed, index]);

  const finish = useCallback(async () => {
    if (submitted.current) return;
    submitted.current = true;
    setSubmitting(true);
    setError(null);

    const payload: SubmittedAnswer[] = questions.map((q) => ({
      questionId: q.id,
      selected: answers[q.id] ?? null,
      seconds: Math.round(perQuestion.current[q.id] ?? 0),
    }));

    try {
      await submitAttempt(attemptId, payload);
      try {
        localStorage.removeItem(storageKey(attemptId));
      } catch {
        /* ignore */
      }
      router.push(`/quiz/${attemptId}/results`);
    } catch (e) {
      submitted.current = false;
      setSubmitting(false);
      setError(
        e instanceof Error ? e.message : "Could not submit. Please try again."
      );
    }
  }, [answers, attemptId, questions, router]);

  // ---- clock -------------------------------------------------------------
  useEffect(() => {
    const id = setInterval(() => {
      const now = Date.now();
      const delta = (now - lastTick.current) / 1000;
      lastTick.current = now;

      setElapsed((prev) => prev + delta);
      const qid = questions[index]?.id;
      if (qid) {
        perQuestion.current[qid] = (perQuestion.current[qid] ?? 0) + delta;
      }
    }, 1000);
    return () => clearInterval(id);
  }, [index, questions]);

  // Auto-submit when a timed attempt runs out.
  useEffect(() => {
    if (timeLimitSec && elapsed >= timeLimitSec && !submitted.current) {
      void finish();
    }
  }, [elapsed, timeLimitSec, finish]);

  const select = (letter: string) => {
    if (instantFeedback && revealed[current.id]) return; // locked after reveal
    setAnswers((a) => ({ ...a, [current.id]: letter }));
    if (instantFeedback) setRevealed((r) => ({ ...r, [current.id]: true }));
  };

  const go = (next: number) => {
    setIndex(Math.min(Math.max(next, 0), questions.length - 1));
  };

  // ---- keyboard shortcuts ------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;

      const key = e.key.toUpperCase();
      if ((LETTERS as readonly string[]).includes(key)) {
        e.preventDefault();
        if (current.choices[key]) select(key);
      } else if (e.key === "ArrowRight" || e.key === "Enter") {
        e.preventDefault();
        if (index < questions.length - 1) go(index + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        go(index - 1);
      } else if (key === "F") {
        setFlagged((f) => ({ ...f, [current.id]: !f[current.id] }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, index, questions.length, instantFeedback, revealed]);

  const isRevealed = instantFeedback && revealed[current.id];
  const chosen = answers[current.id] ?? null;
  const currentNotes = useMemo(() => uniqueNotes(current), [current]);
  const remaining = timeLimitSec ? timeLimitSec - elapsed : null;
  const lowTime = remaining !== null && remaining < 300;

  return (
    <div>
      {/* header */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div>
          <div className="label">{modeLabel}</div>
          <div className="text-lg font-semibold">
            Question {index + 1}{" "}
            <span className="text-ink-faint">of {questions.length}</span>
          </div>
        </div>

        <div className="ml-auto flex items-center gap-4 text-sm">
          <span className="text-ink-faint">{answeredCount} answered</span>
          <span
            className={`font-mono tabular-nums ${
              lowTime ? "font-semibold text-rose-600" : "text-ink-soft"
            }`}
            aria-live={lowTime ? "polite" : "off"}
          >
            {remaining !== null
              ? `${formatClock(remaining)} left`
              : formatClock(elapsed)}
          </span>
        </div>
      </div>

      <div className="meter mb-6">
        <div
          className="h-full bg-brand-500 transition-all"
          style={{ width: `${((index + 1) / questions.length) * 100}%` }}
        />
      </div>

      {/* question */}
      <div className="card p-6">
        <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-brand-50 px-2 py-0.5 font-medium text-brand-700">
            {current.portion === "KY_STATE" ? "Kentucky" : "National"}
          </span>
          <span className="text-ink-faint">{topicLabel(current.topic)}</span>
          <button
            type="button"
            onClick={() =>
              setFlagged((f) => ({ ...f, [current.id]: !f[current.id] }))
            }
            className={`ml-auto rounded-md px-2 py-1 font-medium transition ${
              flagged[current.id]
                ? "bg-amber-100 text-amber-800"
                : "text-ink-faint hover:bg-slate-100"
            }`}
          >
            {flagged[current.id] ? "Flagged" : "Flag for review"}
          </button>
        </div>

        <p className="text-lg leading-relaxed">
          <RichText text={current.question} />
        </p>

        <div className="mt-5 space-y-2">
          {LETTERS.filter((l) => current.choices[l]).map((letter) => {
            const isChosen = chosen === letter;
            const isCorrect = letter === current.answer;

            let cls =
              "border-slate-200 bg-white hover:border-brand-300 hover:bg-brand-50";
            if (isRevealed) {
              if (isCorrect) cls = "border-emerald-400 bg-emerald-50";
              else if (isChosen) cls = "border-rose-400 bg-rose-50";
              else cls = "border-slate-200 bg-white opacity-70";
            } else if (isChosen) {
              cls = "border-brand-500 bg-brand-50";
            }

            return (
              <button
                key={letter}
                type="button"
                onClick={() => select(letter)}
                disabled={Boolean(isRevealed)}
                aria-pressed={isChosen}
                className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left transition ${cls}`}
              >
                <span
                  className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md text-xs font-bold ${
                    isRevealed && isCorrect
                      ? "bg-emerald-600 text-white"
                      : isRevealed && isChosen
                        ? "bg-rose-600 text-white"
                        : isChosen
                          ? "bg-brand-600 text-white"
                          : "bg-slate-100 text-ink-soft"
                  }`}
                >
                  {letter}
                </span>
                <span className="text-sm leading-relaxed">
                  <RichText text={current.choices[letter]} />
                </span>
              </button>
            );
          })}
        </div>

        {/* instant feedback */}
        {isRevealed && (
          <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p
              className={`text-sm font-semibold ${
                chosen === current.answer ? "text-emerald-700" : "text-rose-700"
              }`}
            >
              {chosen === current.answer
                ? "Correct"
                : `Incorrect — the answer is ${current.answer}`}
            </p>
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">
              <RichText text={current.explanation} />
            </p>

            {currentNotes.length > 0 && (
              <ul className="mt-3 space-y-1.5 border-t border-slate-200 pt-3 text-sm text-ink-soft">
                {currentNotes.map((note) => (
                  <li key={note} className="leading-relaxed">
                    <RichText text={note} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {error && (
        <p className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
          {error}
        </p>
      )}

      {/* navigation */}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          className="btn-secondary"
          onClick={() => go(index - 1)}
          disabled={index === 0}
          type="button"
        >
          Previous
        </button>

        {index < questions.length - 1 ? (
          <button
            className="btn-primary"
            onClick={() => go(index + 1)}
            type="button"
          >
            Next
          </button>
        ) : (
          <button
            className="btn-primary"
            onClick={() => void finish()}
            disabled={submitting}
            type="button"
          >
            {submitting ? "Scoring…" : "Finish and score"}
          </button>
        )}

        <button
          className="btn-secondary ml-auto"
          onClick={() => void finish()}
          disabled={submitting}
          type="button"
        >
          {submitting ? "Scoring…" : "Finish early"}
        </button>
      </div>

      {/* question jump grid */}
      <div className="mt-8">
        <div className="label mb-2">Jump to question</div>
        <div className="flex flex-wrap gap-1.5">
          {questions.map((q, i) => {
            const done = answers[q.id] != null;
            const wasWrong =
              instantFeedback && revealed[q.id] && answers[q.id] !== q.answer;
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => go(i)}
                aria-label={`Question ${i + 1}${done ? ", answered" : ""}`}
                className={`h-8 w-8 rounded-md text-xs font-medium transition ${
                  i === index
                    ? "bg-brand-600 text-white"
                    : flagged[q.id]
                      ? "bg-amber-100 text-amber-800"
                      : wasWrong
                        ? "bg-rose-100 text-rose-700"
                        : done
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-100 text-ink-faint hover:bg-slate-200"
                }`}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
      </div>

      <p className="mt-6 text-xs text-ink-faint">
        Shortcuts: <kbd>A</kbd>–<kbd>D</kbd> answer · <kbd>←</kbd>/<kbd>→</kbd>{" "}
        navigate · <kbd>F</kbd> flag
      </p>
    </div>
  );
}
