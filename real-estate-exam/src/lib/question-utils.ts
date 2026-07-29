/**
 * Types and pure helpers for questions.
 *
 * Deliberately kept free of any import of data/questions.json so that client
 * components can use these helpers without pulling the whole question bank
 * into the browser bundle. Anything that needs the bank itself lives in
 * ./questions.ts instead.
 */

export type Portion = "NATIONAL" | "KY_STATE";
export type PortionFilter = Portion | "BOTH";

export interface Question {
  id: string;
  number: number;
  portion: Portion;
  topic: string;
  question: string;
  choices: Record<string, string>;
  answer: string;
  explanation: string;
  choiceNotes: Record<string, string>;
}

export const PASS_THRESHOLD = 0.75;

export const PORTION_LABEL: Record<PortionFilter, string> = {
  NATIONAL: "National",
  KY_STATE: "Kentucky",
  BOTH: "National + Kentucky",
};

/** Short display label — the full section names are unwieldy in tables. */
export function topicLabel(topic: string): string {
  return topic
    .replace(/\s*\(fully worked\)/, "")
    .replace(/^Encumbrances:.*/, "Encumbrances & Easements")
    .replace(/^Practice of Real Estate:.*/, "Antitrust, Ethics & Trust Accounts")
    .replace(/^Property, Estates & Bundle of Rights$/, "Property & Estates");
}

/**
 * The teaching notes for a question, de-duplicated and in A-D order.
 *
 * The source bank sometimes collapses several choices into one note ("A, C, D
 * are wrong — ..."), which the parser attaches to each letter it names. Listing
 * `choiceNotes` verbatim would therefore repeat that sentence once per letter.
 */
export function uniqueNotes(q: Question): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const letter of ["A", "B", "C", "D"]) {
    const note = q.choiceNotes[letter];
    if (!note || seen.has(note)) continue;
    seen.add(note);
    out.push(note);
  }
  return out;
}
