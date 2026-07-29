# Kentucky Real Estate Exam Prep

A study aid for the **Kentucky Real Estate Sales Associate exam** (PSI). Sign in
with Google, generate quizzes from a bank of 200 fully-explained questions,
track every score, and get a running read on which topics are holding you back.

Built from the question bank in the **Real Estate Exam** folder of Google Drive.

## What it does

**Quiz generation** — five modes:

| Mode | What it draws |
| --- | --- |
| Exam-weighted | Questions in the same proportions PSI uses, so a score approximates a real sitting |
| Target my weak spots | Concentrates on your lowest-mastery topics and questions you've missed before |
| Specific topics | Drill one or more of the 22 sections |
| Questions I've missed | Pure error review |
| Full exam simulation | Timed, both portions, no feedback until the end |

**Score tracking** — every attempt is stored with per-question results, timing,
and a per-portion breakdown. The two portions are scored separately because you
must pass each on its own.

**Weakness analysis** — the part that makes this a study aid rather than a
quiz app:

- **Recency-weighted mastery.** Each answer loses half its influence every 14
  days, so a topic you've since learned stops being reported as weak.
- **Smoothed estimates.** Accuracy is pulled toward a 60% prior until you have
  real volume, so going 2-for-2 on a topic doesn't read as mastered — and a
  topic you've never touched surfaces as work to do rather than being silently
  treated as fine.
- **Real exam weighting.** Each topic carries its share of the official PSI
  content outline (Agency is 10 of 80 National questions; Legal Descriptions is
  about 1). Study priority is that weight multiplied by how far you are from
  comfortable, so effort goes where it actually moves your score.
- **Projected score per portion**, plotted against the 75% pass mark, plus a
  coverage figure so you can tell a genuine 82% from an 82% built on three
  questions.
- **Spaced repetition** at the question level: recently-missed questions are
  weighted up, and a question on a long correct streak decays out of rotation
  but never disappears entirely.

**Review mode** — search or filter the whole bank, with every answer choice
explained, including why each wrong option is wrong.

## Quick start

```bash
npm install
cp .env.example .env          # then edit AUTH_SECRET (see below)
npx prisma db push            # creates prisma/dev.db
npm run dev                   # http://localhost:3000
```

Generate a secret for `.env`:

```bash
openssl rand -base64 32
```

With `ALLOW_DEV_LOGIN=true` (already set in `.env.example`) you can sign in with
just an email address and use the app immediately. Set up Google SSO when you
want the real thing.

## Google SSO setup

1. Open [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials).
2. **Create credentials → OAuth client ID**, application type **Web application**.
3. Under **Authorized redirect URIs**, add:
   - `http://localhost:3000/api/auth/callback/google` for local use
   - `https://YOUR-DOMAIN/api/auth/callback/google` once deployed
4. Copy the client ID and secret into `.env`:

   ```
   AUTH_GOOGLE_ID="....apps.googleusercontent.com"
   AUTH_GOOGLE_SECRET="...."
   ```

5. Restart the dev server. The sign-in page will show **Continue with Google**.

If the app is still in "Testing" on the OAuth consent screen, add your Google
account under **Audience → Test users** or sign-in will be refused.

`ALLOW_DEV_LOGIN` is ignored whenever `NODE_ENV=production`, so it can't be used
to bypass Google on a deployed instance.

## Deploying

The app runs anywhere Next.js runs. For a hosted deploy you need Postgres
instead of SQLite:

1. In `prisma/schema.prisma`, change the datasource provider to `postgresql`.
2. Set `DATABASE_URL` to your Postgres connection string (Neon, Supabase, and
   Vercel Postgres all work).
3. Set `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, and
   `AUTH_URL=https://your-domain`.
4. Run `npx prisma db push` against the new database.

No model changes are needed — the schema is provider-agnostic.

## The question bank

200 questions — 176 National, 24 Kentucky — across 22 topic sections, each with
a full explanation *and* a note on why every wrong choice is wrong. That last
part matters: PSI builds distractors either as true statements that don't answer
the question, or as the right concept with one word swapped, so learning to
eliminate beats memorizing keys.

The bank is committed to the repo as `data/questions.json`, which means the app
works offline and the questions are version-controlled. It is generated from the
markdown export in `data/question-bank.raw.md`:

```bash
npm run parse:bank
```

To pull fresh content from Drive after editing the source document:

```bash
GOOGLE_OAUTH_TOKEN=ya29.... npm run sync:drive
```

That script finds the **Real Estate Exam** folder, exports the question-bank
document as markdown, and re-runs the parser. See the header of
`scripts/sync-drive.mjs` for how to get a token.

### A note on the Kentucky portion

The real state portion is 40 scored questions; the source bank has 24. The exam
simulation therefore runs 80 National + 24 Kentucky (104 total) and says so on
screen. Kentucky mastery is still weighted and scored correctly — there's just
less material to draw on. Adding ~16 more Kentucky questions to the Drive
document and re-running `sync:drive` would close the gap.

## Testing

```bash
npm run typecheck              # tsc --noEmit
npm run build                  # production build

# End-to-end: needs the dev server running with ALLOW_DEV_LOGIN=true
npm run dev &
node scripts/smoke-test.mjs
```

The smoke test drives a real browser through the whole loop — sign in, build a
quiz, answer it, check the score page, verify progress and review render, and
confirm the exam simulation withholds feedback and that unauthenticated visitors
are redirected.

## Layout

```
data/
  question-bank.raw.md    markdown exported from Google Drive
  questions.json          parsed bank the app imports
scripts/
  parse-bank.mjs          markdown -> questions.json
  sync-drive.mjs          Drive -> markdown -> questions.json
  smoke-test.mjs          end-to-end browser test
src/lib/
  question-utils.ts       types and pure helpers (safe for client bundles)
  questions.ts            the bank, PSI blueprint, exam weighting
  analytics.ts            mastery estimation and readiness projection
  selection.ts            quiz generation and spaced repetition
  auth.ts                 Auth.js config (Google + optional dev login)
src/app/
  page.tsx                dashboard: readiness and focus areas
  quiz/new                quiz builder
  quiz/[id]               taking a quiz
  quiz/[id]/results       score, per-topic breakdown, explained misses
  progress                per-topic mastery, trends, score history
  review                  searchable bank with explanations
```

## Caveats

- Mastery numbers are estimates from your own answers, not a predictor of your
  actual exam result. Treat the projected score as a study signal.
- Content reflects the source documents as of July 2026. Verify current
  requirements with the Kentucky Real Estate Commission and PSI before your
  exam date — statutory figures and CE rules change.
