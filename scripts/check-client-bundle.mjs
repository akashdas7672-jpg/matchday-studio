#!/usr/bin/env node
/**
 * Proves no Play-Cricket token reaches the browser. Run after a build made
 * with a canary token in the environment:
 *
 *   PLAY_CRICKET_CLUBS=canary PLAY_CRICKET_CANARY_SITE_ID=1 \
 *   PLAY_CRICKET_CANARY_TOKEN=canary-token-do-not-ship-5d41402a npm run build
 *   node scripts/check-client-bundle.mjs canary-token-do-not-ship-5d41402a
 *
 * It searches everything the browser can load (.next/static, and the
 * prerendered HTML and RSC payloads) for the token and for the token's
 * variable name. Exit code 1 if either is found.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const token = process.argv[2] || process.env.PLAY_CRICKET_CANARY_TOKEN;
if (!token) {
  console.error("Pass the canary token the build was made with.");
  process.exit(2);
}
const root = path.resolve(".next");
const roots = [path.join(root, "static"), path.join(root, "server", "app")];
const clientFile = (f) => f.includes(`${path.sep}static${path.sep}`) || /\.(html|rsc|body|meta)$/.test(f);

const files = [];
const walk = (dir) => {
  let entries = [];
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const e of entries) {
    const f = path.join(dir, e);
    if (statSync(f).isDirectory()) walk(f);
    else if (clientFile(f)) files.push(f);
  }
};
roots.forEach(walk);
if (!files.length) {
  console.error("No build output found: run the build first.");
  process.exit(2);
}
const hits = [];
for (const f of files) {
  const text = readFileSync(f, "latin1");
  if (text.includes(token)) hits.push(`${path.relative(".", f)}: the token`);
  if (/PLAY_CRICKET_[A-Z0-9_]*TOKEN/.test(text)) hits.push(`${path.relative(".", f)}: a token variable name`);
}
if (hits.length) {
  console.error(`Token found in what the browser loads:\n${hits.join("\n")}`);
  process.exit(1);
}
console.log(`No Play-Cricket token in the client bundle: ${files.length} files checked (.next/static and prerendered pages).`);
