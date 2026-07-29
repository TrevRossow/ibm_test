import bank from "../../data/questions.json";
import {
  PASS_THRESHOLD,
  topicLabel,
  type Portion,
  type PortionFilter,
  type Question,
} from "./question-utils";

// Re-exported so callers can keep importing everything from one module.
export {
  PASS_THRESHOLD,
  PORTION_LABEL,
  topicLabel,
  uniqueNotes,
} from "./question-utils";
export type { Portion, PortionFilter, Question } from "./question-utils";

export const QUESTIONS: Question[] = bank.questions as Question[];
export const TOPICS: string[] = bank.topics as string[];
export const BANK_SOURCE: string = bank.source;

const BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]));
export const getQuestion = (id: string) => BY_ID.get(id);
export const getQuestions = (ids: string[]) =>
  ids.map((id) => BY_ID.get(id)).filter((q): q is Question => Boolean(q));


export const EXAM_BLUEPRINT = {
  NATIONAL: {
    scoredQuestions: 80,
    minutes: 150,
    categories: {
      "Property Ownership": 7,
      "Land Use Controls": 5,
      "Valuation & Market Analysis": 8,
      Financing: 6,
      Agency: 10,
      "Property Condition & Disclosures": 8,
      Contracts: 11,
      "Transfer of Title": 5,
      "Practice of Real Estate": 12,
      "Real Estate Calculations": 6,
    } as Record<string, number>,
  },
  KY_STATE: {
    scoredQuestions: 40,
    minutes: 90,
    categories: {
      "Kentucky Law & Practice": 40,
    } as Record<string, number>,
  },
} as const;

/** Maps each bank topic onto its PSI content-outline category. */
export const TOPIC_TO_CATEGORY: Record<string, string> = {
  "Property, Estates & Bundle of Rights": "Property Ownership",
  "Encumbrances: Liens, Easements & Encroachments": "Property Ownership",
  "Legal Descriptions": "Property Ownership",
  "Land Use Controls & Government Powers": "Land Use Controls",
  "Valuation & Appraisal": "Valuation & Market Analysis",
  "Financing Concepts & Instruments": "Financing",
  "Financing Laws & Government Programs": "Financing",
  Agency: "Agency",
  Contracts: "Contracts",
  "Listing & Buyer Agreements": "Contracts",
  "Property Disclosures & Environmental": "Property Condition & Disclosures",
  "Transfer of Title, Deeds & Recording": "Transfer of Title",
  "Leasing & Property Management": "Practice of Real Estate",
  "Fair Housing": "Practice of Real Estate",
  "Practice of Real Estate: Antitrust, Ethics, Advertising & Trust Accounts":
    "Practice of Real Estate",
  "Real Estate Math (fully worked)": "Real Estate Calculations",
  "Kentucky Real Estate Commission (KREC)": "Kentucky Law & Practice",
  "Kentucky Licensing Requirements": "Kentucky Law & Practice",
  "Renewal, Continuing & Post-License Education": "Kentucky Law & Practice",
  "Brokerage, Escrow & Trust Accounts": "Kentucky Law & Practice",
  "Kentucky Agency, Disclosures & Advertising": "Kentucky Law & Practice",
  "Kentucky Discipline & Recovery Fund": "Kentucky Law & Practice",
};

export const categoryFor = (topic: string) => TOPIC_TO_CATEGORY[topic] ?? topic;


export function portionOfTopic(topic: string): Portion {
  return QUESTIONS.find((x) => x.topic === topic)?.portion ?? "NATIONAL";
}

/**
 * Each topic's share of its portion on the real exam.
 *
 * A category's blueprint weight is split across the topics feeding it, in
 * proportion to how many bank questions each has. This weights a topic by how
 * much it actually counts on test day rather than by how many questions we
 * happen to have for it. Weights sum to 1 within each portion.
 */
export const TOPIC_EXAM_WEIGHT: Record<string, number> = (() => {
  const weights: Record<string, number> = {};

  for (const portion of ["NATIONAL", "KY_STATE"] as const) {
    const categories = EXAM_BLUEPRINT[portion].categories;
    const total = Object.values(categories).reduce((a, b) => a + b, 0) || 1;

    for (const [category, categoryWeight] of Object.entries(categories)) {
      const topics = TOPICS.filter(
        (t) => categoryFor(t) === category && portionOfTopic(t) === portion
      );
      const counts = topics.map(
        (t) => QUESTIONS.filter((q) => q.topic === t).length
      );
      const countSum = counts.reduce((a, b) => a + b, 0) || 1;

      topics.forEach((topic, i) => {
        weights[topic] = (categoryWeight / total) * (counts[i] / countSum);
      });
    }
  }
  return weights;
})();

export function topicsForPortion(portion: PortionFilter): string[] {
  return TOPICS.filter(
    (t) => portion === "BOTH" || portionOfTopic(t) === portion
  );
}

export function questionsForPortion(portion: PortionFilter): Question[] {
  return QUESTIONS.filter((q) => portion === "BOTH" || q.portion === portion);
}



export const BANK_STATS = {
  total: QUESTIONS.length,
  national: QUESTIONS.filter((q) => q.portion === "NATIONAL").length,
  kentucky: QUESTIONS.filter((q) => q.portion === "KY_STATE").length,
  topics: TOPICS.length,
};
