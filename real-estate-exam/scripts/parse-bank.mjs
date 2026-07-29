#!/usr/bin/env node
/**
 * Parses the Kentucky Real Estate exam question bank (markdown exported from
 * Google Drive) into the structured JSON the app consumes.
 *
 *   node scripts/parse-bank.mjs [input.md] [output.json]
 *
 * Defaults: data/question-bank.raw.md -> data/questions.json
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const IN = resolve(process.argv[2] ?? "data/question-bank.raw.md");
const OUT = resolve(process.argv[3] ?? "data/questions.json");

/** Drop the mojibake flag emoji and escaped-bracket noise from the export. */
function clean(s) {
  return s
    .replace(/[\uD800-\uDFFF�]/g, "")
    .replace(/Ã°Å¸[^\s]*/g, "")
    .replace(/ð[^\s]*/g, "")
    .replace(/\\\[/g, "[")
    .replace(/\\\]/g, "]")
    .replace(/\\([_*.#&$%<>-])/g, "$1")
    .replace(/[ \t]+/g, " ")
    .trim();
}

/** Strip a leading portion tag such as "[NATIONAL]" left over on the text. */
function stripTag(s) {
  return s.replace(/^\s*\[(NATIONAL|KY STATE)\]\s*/i, "").trim();
}

const SECTION_RE = /^##\s*Section\s*\d+\s*[—-]\s*(.+?)\s*(?:·.*)?$/;
const QUESTION_RE = /^\*\*Q(\d+)\.\s*(.*?)\*\*\s*(.*)$/;
const CHOICE_RE = /^\s*[-*]\s*([A-D])\)\s*(.+)$/;
const ANSWER_RE = /^\*\*Answer:\s*([A-D])\b\.?\*\*\s*(.*)$/;
const NOTE_RE = /^\s*[-*]\s*\*\*(.+?)\*\*\s*(.*)$/;

const lines = readFileSync(IN, "utf8").split(/\r?\n/);

const questions = [];
let section = "General";
let cur = null;
/** Which part of a question block we are accumulating. */
let mode = null; // "stem" | "choices" | "explanation" | "notes"

function finish() {
  if (!cur) return;
  const choiceKeys = Object.keys(cur.choices);
  // Only keep well-formed items: 4 choices and a correct answer among them.
  if (choiceKeys.length >= 2 && cur.answer && cur.choices[cur.answer]) {
    cur.question = stripTag(cur.question);
    questions.push(cur);
  } else {
    process.stderr.write(
      `  skipped Q${cur.number} (choices=${choiceKeys.length} answer=${cur.answer ?? "-"})\n`
    );
  }
  cur = null;
  mode = null;
}

for (const rawLine of lines) {
  const line = rawLine.trimEnd();

  const sec = line.match(SECTION_RE);
  if (sec) {
    finish();
    section = clean(sec[1]);
    continue;
  }

  // A new "# PART" heading ends any open question.
  if (/^#\s/.test(line)) {
    finish();
    continue;
  }

  const q = line.match(QUESTION_RE);
  if (q) {
    finish();
    const header = q[2];
    const portion = /KY STATE/i.test(header) ? "KY_STATE" : "NATIONAL";
    cur = {
      id: `q${q[1].padStart(3, "0")}`,
      number: Number(q[1]),
      portion,
      topic: section,
      question: clean(q[3]),
      choices: {},
      answer: null,
      explanation: "",
      choiceNotes: {},
    };
    mode = "stem";
    continue;
  }

  if (!cur) continue;

  const c = line.match(CHOICE_RE);
  if (c) {
    cur.choices[c[1]] = clean(c[2]);
    mode = "choices";
    continue;
  }

  const a = line.match(ANSWER_RE);
  if (a) {
    cur.answer = a[1];
    cur.explanation = clean(a[2]);
    mode = "explanation";
    continue;
  }

  // Per-choice teaching notes, e.g. "- **A is wrong** — reason".
  if (mode === "explanation" || mode === "notes") {
    const n = line.match(NOTE_RE);
    if (n) {
      const label = clean(n[1]);
      const body = clean(n[2]).replace(/^[—–-]\s*/, "");
      // "A, B, C are wrong choices" -> attach the note to each letter mentioned.
      const letters = label.match(/\b([A-D])\b/g) ?? [];
      const text = body ? `${label} — ${body}` : label;
      if (letters.length) {
        for (const L of letters) {
          cur.choiceNotes[L] = cur.choiceNotes[L]
            ? `${cur.choiceNotes[L]} ${text}`
            : text;
        }
      }
      mode = "notes";
      continue;
    }
  }

  if (!line.trim()) continue;

  // Continuation text.
  const text = clean(line);
  if (!text) continue;
  if (mode === "stem") {
    cur.question = cur.question ? `${cur.question} ${text}` : text;
  } else if (mode === "explanation") {
    cur.explanation = cur.explanation ? `${cur.explanation} ${text}` : text;
  }
}
finish();

// ---- validate -------------------------------------------------------------
const seen = new Set();
for (const q of questions) {
  if (seen.has(q.id)) throw new Error(`duplicate question id ${q.id}`);
  seen.add(q.id);
  if (!q.question) throw new Error(`${q.id} has no question text`);
  if (!q.choices[q.answer]) throw new Error(`${q.id} answer not in choices`);
}

const topics = [...new Set(questions.map((q) => q.topic))];
const payload = {
  source: "Google Drive · Real Estate Exam · KY_Real_Estate_Question_Bank.md",
  generatedBy: "scripts/parse-bank.mjs",
  count: questions.length,
  topics,
  questions,
};

writeFileSync(OUT, JSON.stringify(payload, null, 2) + "\n");

const byPortion = questions.reduce((acc, q) => {
  acc[q.portion] = (acc[q.portion] ?? 0) + 1;
  return acc;
}, {});
console.log(`Parsed ${questions.length} questions -> ${OUT}`);
console.log(`  portions: ${JSON.stringify(byPortion)}`);
console.log(`  topics:   ${topics.length}`);
const missingNotes = questions.filter(
  (q) => Object.keys(q.choiceNotes).length === 0
).length;
console.log(`  without per-choice notes: ${missingNotes}`);
