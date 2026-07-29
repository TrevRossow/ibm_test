"use client";

import { useMemo, useState } from "react";
import { uniqueNotes, type Question } from "@/lib/question-utils";
import { RichText } from "./RichText";

const LETTERS = ["A", "B", "C", "D"] as const;

interface Props {
  questions: Question[];
  topics: string[];
  topicLabels: Record<string, string>;
  /** questionId -> "3/4" style history, for the signed-in user. */
  history: Record<string, { seen: number; correct: number }>;
}

export default function ReviewBrowser({
  questions,
  topics,
  topicLabels,
  history,
}: Props) {
  const [topic, setTopic] = useState("");
  const [query, setQuery] = useState("");
  const [onlyMissed, setOnlyMissed] = useState(false);
  const [revealAll, setRevealAll] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return questions.filter((item) => {
      if (topic && item.topic !== topic) return false;
      if (onlyMissed) {
        const h = history[item.id];
        if (!h || h.seen <= h.correct) return false;
      }
      if (!q) return true;
      const haystack = [
        item.question,
        item.explanation,
        ...Object.values(item.choices),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [questions, topic, query, onlyMissed, history]);

  const isOpen = (id: string) => revealAll || revealed[id];

  return (
    <div className="space-y-5">
      {/* controls */}
      <div className="card flex flex-wrap items-end gap-3 p-4">
        <label className="min-w-[12rem] flex-1">
          <span className="label">Search</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. escrow, MARIA, 43,560"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>

        <label className="min-w-[12rem] flex-1">
          <span className="label">Topic</span>
          <select
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">All topics</option>
            {topics.map((t) => (
              <option key={t} value={t}>
                {topicLabels[t] ?? t}
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-2 py-2 text-sm">
          <input
            type="checkbox"
            checked={onlyMissed}
            onChange={(e) => setOnlyMissed(e.target.checked)}
          />
          Only ones I&apos;ve missed
        </label>

        <button
          type="button"
          onClick={() => setRevealAll((v) => !v)}
          className="btn-secondary"
        >
          {revealAll ? "Hide answers" : "Show all answers"}
        </button>
      </div>

      <p className="text-sm text-ink-faint">
        {filtered.length} question{filtered.length === 1 ? "" : "s"}
        {onlyMissed && " you have missed at least once"}
      </p>

      {/* list */}
      <div className="space-y-4">
        {filtered.map((item) => {
          const open = isOpen(item.id);
          const h = history[item.id];

          return (
            <div key={item.id} className="card p-5">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-brand-50 px-2 py-0.5 font-medium text-brand-700">
                  {item.portion === "KY_STATE" ? "Kentucky" : "National"}
                </span>
                <span className="text-ink-faint">
                  {topicLabels[item.topic] ?? item.topic}
                </span>
                {h && (
                  <span
                    className={`ml-auto font-medium ${
                      h.correct === h.seen ? "text-emerald-700" : "text-rose-700"
                    }`}
                  >
                    your record {h.correct}/{h.seen}
                  </span>
                )}
              </div>

              <p className="font-medium leading-relaxed">
                <RichText text={item.question} />
              </p>

              <div className="mt-3 space-y-1.5 text-sm">
                {LETTERS.filter((l) => item.choices[l]).map((l) => (
                  <div
                    key={l}
                    className={`flex items-start gap-2 rounded-md px-2 py-1.5 ${
                      open && l === item.answer
                        ? "bg-emerald-50 text-emerald-900"
                        : "text-ink-soft"
                    }`}
                  >
                    <span className="font-semibold">{l}</span>
                    <span className="leading-relaxed">
                      <RichText text={item.choices[l]} />
                    </span>
                  </div>
                ))}
              </div>

              {open ? (
                <div className="mt-3 border-t border-slate-100 pt-3 text-sm leading-relaxed text-ink-soft">
                  <p>
                    <span className="font-semibold text-ink">
                      Answer: {item.answer}.
                    </span>{" "}
                    <RichText text={item.explanation} />
                  </p>
                  {uniqueNotes(item).length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {uniqueNotes(item).map((note) => (
                        <li key={note}>
                          <RichText text={note} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    setRevealed((r) => ({ ...r, [item.id]: true }))
                  }
                  className="mt-3 text-sm font-medium text-brand-600 hover:underline"
                >
                  Reveal answer and explanation
                </button>
              )}
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="card p-8 text-center text-sm text-ink-soft">
            Nothing matches those filters.
          </div>
        )}
      </div>
    </div>
  );
}
