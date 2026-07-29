/**
 * End-to-end smoke test. Requires the app running on BASE_URL with
 * ALLOW_DEV_LOGIN=true.
 *
 *   npm run dev &
 *   node scripts/smoke-test.mjs
 *
 * Walks the whole study loop: sign in, build a quiz, answer it, check the
 * score page, then confirm progress and review render with real data.
 */
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const SHOTS = process.env.SHOT_DIR ?? "/tmp/re-shots";
const EMAIL = `smoke+${process.env.SMOKE_TAG ?? "1"}@example.com`;

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
});
const page = await browser.newPage({ viewport: { width: 1280, height: 1400 } });

page.on("pageerror", (e) => console.log(`  [pageerror] ${e.message}`));
page.on("console", (m) => {
  if (m.type() === "error") console.log(`  [console.error] ${m.text()}`);
});

try {
  // ---- sign in ------------------------------------------------------------
  await page.goto(`${BASE}/signin`, { waitUntil: "networkidle" });
  check("signin page renders", await page.locator("h1").isVisible());

  await page.fill('input[name="email"]', EMAIL);
  await page.click('button:has-text("Sign in without Google")');
  await page.waitForURL(`${BASE}/`, { timeout: 20000 });
  check("dev sign-in reaches dashboard", page.url() === `${BASE}/`);

  const body = await page.textContent("body");
  check("dashboard greets a new user", /Welcome/i.test(body ?? ""));
  check(
    "dashboard shows both portions",
    /National portion/.test(body ?? "") && /Kentucky portion/.test(body ?? "")
  );
  await page.screenshot({ path: `${SHOTS}/1-dashboard-empty.png`, fullPage: true });

  // ---- build a quiz -------------------------------------------------------
  await page.goto(`${BASE}/quiz/new`, { waitUntil: "networkidle" });
  check("quiz builder renders", /Build a quiz/.test(await page.textContent("body")));
  await page.screenshot({ path: `${SHOTS}/2-quiz-builder.png`, fullPage: true });

  await page.check('input[name="mode"][value="balanced"]');
  // The length radios are sr-only inside their labels, so click the label.
  await page.click('label:has(input[name="count"][value="10"])');
  check(
    "length selection registers",
    await page.locator('input[name="count"][value="10"]').isChecked()
  );
  await page.click('button:has-text("Start quiz")');
  await page.waitForURL(/\/quiz\/[^/]+$/, { timeout: 20000 });
  const quizUrl = page.url();
  check("quiz created and opened", /\/quiz\/\w+/.test(quizUrl));

  await page.waitForSelector('button:has-text("Flag for review")');
  const qText = await page.textContent("body");
  check("question 1 of 10 shown", /Question 1\s+of 10/.test(qText ?? ""));
  await page.screenshot({ path: `${SHOTS}/3-quiz-question.png`, fullPage: true });

  // ---- answer all 10, deliberately mixing right and wrong -----------------
  // The correct letter isn't exposed to the DOM before reveal, so we answer a
  // fixed letter each time and read the graded feedback afterwards.
  let sawCorrect = 0;
  let sawIncorrect = 0;

  for (let i = 0; i < 10; i++) {
    const letter = ["A", "B", "C", "D"][i % 4];
    const choice = page.locator(`button[aria-pressed] >> nth=${"ABCD".indexOf(letter)}`);
    await choice.click();

    // Instant feedback should appear and lock the choices.
    await page.waitForSelector("text=/Correct|Incorrect —/", { timeout: 5000 });
    const fb = await page.textContent("body");
    if (/Incorrect —/.test(fb ?? "")) sawIncorrect++;
    else sawCorrect++;

    if (i === 0) {
      await page.screenshot({
        path: `${SHOTS}/4-instant-feedback.png`,
        fullPage: true,
      });
    }

    if (i < 9) {
      await page.click('button:has-text("Next")');
      await page.waitForTimeout(120);
    }
  }
  check("instant feedback fired on every question", sawCorrect + sawIncorrect === 10,
    `${sawCorrect} correct / ${sawIncorrect} incorrect`);

  // ---- submit and score ---------------------------------------------------
  await page.click('button:has-text("Finish and score")');
  await page.waitForURL(/\/results$/, { timeout: 25000 });
  const results = await page.textContent("body");
  check("results page reached", /\/results$/.test(page.url()));
  check("score percentage displayed", /\d+%/.test(results ?? ""));
  check("correct-count line displayed", /\d+ of 10 correct/.test(results ?? ""));
  check(
    "misses are explained (or clean sheet)",
    /Review your \d+ miss/.test(results ?? "") ||
      /Nothing missed/.test(results ?? "")
  );
  await page.screenshot({ path: `${SHOTS}/5-results.png`, fullPage: true });

  // ---- progress -----------------------------------------------------------
  await page.goto(`${BASE}/progress`, { waitUntil: "networkidle" });
  const prog = await page.textContent("body");
  check("progress page has data", !/No progress yet/.test(prog ?? ""));
  check("progress shows lifetime accuracy", /lifetime accuracy/.test(prog ?? ""));
  check("progress explains the mastery model", /recency-weighted/i.test(prog ?? ""));
  await page.screenshot({ path: `${SHOTS}/6-progress.png`, fullPage: true });

  // ---- weakness-targeted quiz --------------------------------------------
  await page.goto(`${BASE}/quiz/new?mode=weakness`, { waitUntil: "networkidle" });
  const weakBuilder = await page.textContent("body");
  check("weakness mode suggests focus topics", /Suggested focus/.test(weakBuilder ?? ""));
  const weaknessChecked = await page
    .locator('input[name="mode"][value="weakness"]')
    .isChecked();
  check("weakness mode preselected from query param", weaknessChecked);

  // ---- missed-questions mode unlocked after a wrong answer ----------------
  const missedDisabled = await page
    .locator('input[name="mode"][value="missed"]')
    .isDisabled();
  check(
    "missed mode unlocked once questions were missed",
    sawIncorrect > 0 ? !missedDisabled : missedDisabled,
    `${sawIncorrect} missed`
  );

  // ---- review browser ----------------------------------------------------
  await page.goto(`${BASE}/review`, { waitUntil: "networkidle" });
  check("review page lists the bank", /200 questions with full explanations/.test(
    await page.textContent("body")
  ));

  await page.fill('input[placeholder*="escrow"]', "43,560");
  await page.waitForTimeout(400);
  const searchHits = await page.locator(".card").count();
  check("review search filters results", searchHits > 1, `${searchHits} cards`);

  await page.fill('input[placeholder*="escrow"]', "");
  await page.click('button:has-text("Show all answers")');
  await page.waitForTimeout(300);
  check(
    "review reveals answers",
    /Answer: [A-D]\./.test(await page.textContent("body"))
  );
  await page.screenshot({ path: `${SHOTS}/7-review.png`, fullPage: true });

  // ---- exam simulation defers feedback -----------------------------------
  await page.goto(`${BASE}/quiz/new`, { waitUntil: "networkidle" });
  await page.check('input[name="mode"][value="exam"]');
  await page.click('button:has-text("Start quiz")');
  await page.waitForURL(/\/quiz\/[^/]+$/, { timeout: 30000 });
  await page.waitForSelector('button:has-text("Flag for review")');
  const examBody = await page.textContent("body");
  check("exam simulation is 104 questions", /of 104/.test(examBody ?? ""));
  check("exam simulation is timed", /left/.test(examBody ?? ""));

  await page.locator("button[aria-pressed] >> nth=0").click();
  await page.waitForTimeout(400);
  check(
    "exam mode withholds instant feedback",
    !/Incorrect —/.test(await page.textContent("body"))
  );
  await page.screenshot({ path: `${SHOTS}/8-exam-sim.png`, fullPage: true });

  // ---- auth guard --------------------------------------------------------
  const anon = await browser.newContext();
  const anonPage = await anon.newPage();
  await anonPage.goto(`${BASE}/progress`, { waitUntil: "networkidle" });
  check("unauthenticated access redirects to sign-in", /\/signin/.test(anonPage.url()));
  await anon.close();
} catch (err) {
  check(`unexpected error: ${err.message}`, false);
  await page.screenshot({ path: `${SHOTS}/error.png`, fullPage: true }).catch(() => {});
} finally {
  await browser.close();
}

console.log(`\n${failures === 0 ? "ALL CHECKS PASSED" : `${failures} CHECK(S) FAILED`}`);
process.exit(failures === 0 ? 0 : 1);
