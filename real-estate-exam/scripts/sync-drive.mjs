#!/usr/bin/env node
/**
 * Re-imports the question bank from the "Real Estate Exam" Google Drive folder,
 * then regenerates data/questions.json.
 *
 *   GOOGLE_OAUTH_TOKEN=ya29.... npm run sync:drive
 *
 * The app itself does not talk to Drive at runtime — the bank is committed to
 * the repo so the app works offline and the questions are version-controlled.
 * Run this only when you add or edit questions in Drive.
 *
 * Getting a token, the quick way:
 *   1. Visit https://developers.google.com/oauthplayground
 *   2. Authorize the scope https://www.googleapis.com/auth/drive.readonly
 *   3. Exchange the code for an access token and export it as above.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const TOKEN = process.env.GOOGLE_OAUTH_TOKEN;
const FOLDER_NAME = process.env.DRIVE_FOLDER ?? "Real Estate Exam";
const OUT = "data/question-bank.raw.md";

if (!TOKEN) {
  console.error("GOOGLE_OAUTH_TOKEN is not set. See the header of this file.");
  process.exit(1);
}

const api = async (path, params = {}) => {
  const url = new URL(`https://www.googleapis.com/drive/v3/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  });
  if (!res.ok) {
    throw new Error(`Drive API ${res.status}: ${await res.text()}`);
  }
  return res;
};

// 1. Find the folder.
const folders = await (
  await api("files", {
    q: `name = '${FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    fields: "files(id,name)",
  })
).json();

if (!folders.files?.length) {
  console.error(`No Drive folder named "${FOLDER_NAME}".`);
  process.exit(1);
}
const folderId = folders.files[0].id;
console.log(`Folder: ${FOLDER_NAME} (${folderId})`);

// 2. List its files.
const listing = await (
  await api("files", {
    q: `'${folderId}' in parents and trashed = false`,
    fields: "files(id,name,mimeType,modifiedTime)",
  })
).json();

for (const f of listing.files ?? []) {
  console.log(`  - ${f.name} [${f.mimeType}]`);
}

// 3. Export the question bank document as markdown.
const bank = (listing.files ?? []).find((f) =>
  /question[_ -]?bank/i.test(f.name)
);
if (!bank) {
  console.error(
    'No file matching "question bank" in that folder. Files listed above.'
  );
  process.exit(1);
}

const isGoogleDoc = bank.mimeType === "application/vnd.google-apps.document";
const res = isGoogleDoc
  ? await api(`files/${bank.id}/export`, { mimeType: "text/markdown" })
  : await api(`files/${bank.id}`, { alt: "media" });

const markdown = await res.text();
writeFileSync(OUT, markdown);
console.log(`\nWrote ${markdown.length} chars to ${OUT}`);

// 4. Re-run the parser so questions.json matches.
execFileSync(process.execPath, ["scripts/parse-bank.mjs"], {
  stdio: "inherit",
});
