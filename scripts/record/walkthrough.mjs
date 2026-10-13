#!/usr/bin/env node
/**
 * Records a walkthrough of the running app as an MP4, in a fresh headless
 * Chrome (empty IndexedDB), driving the real screens. Needs the dev server
 * (npm run dev), Google Chrome (or CHROME=/path/to/chrome) and ffmpeg.
 *
 *   node scripts/record/walkthrough.mjs <scenario> [outDir] [width]
 *
 * Scenarios:
 *   fan-demo       the full loop from the fan-made demo pack in tests/fixtures/fan-demo:
 *                  paste results → graphic → contract → 3 promises → workbook import →
 *                  gaps and unchecked posts → report (about 65 s)
 *   example        the sponsor loop on the built-in fictional example (about 30 s)
 *   scratch        the sponsor loop from an empty device: contract → content → proof → report
 *   football-pack  football: add a result, then "Catch up this season so far" (downloads the ZIP)
 *   cricket-pack   cricket: Play-Cricket example data, a graphic, then "Rebuild the 2026 season"
 *
 * BASE_URL defaults to http://localhost:3000. Output: <outDir>/walkthrough-<scenario>-<width>.mp4,
 * the frames beside it, and any pack ZIP in <outDir>/downloads-<scenario>.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "./cdp.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const FIX = join(ROOT, "tests/fixtures/fan-demo");
const scenario = process.argv[2];
const out = resolve(process.argv[3] ?? join(ROOT, "recordings"));
const width = Number(process.argv[4] ?? 1440);
const BASE = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const SCENARIOS = ["fan-demo", "example", "scratch", "football-pack", "cricket-pack"];
if (!SCENARIOS.includes(scenario)) {
  console.error(`Usage: node scripts/record/walkthrough.mjs <${SCENARIOS.join("|")}> [outDir] [width]`);
  process.exit(2);
}
try {
  await fetch(BASE);
} catch {
  console.error(`Nothing is answering at ${BASE}. Start the app first (npm run dev), or set BASE_URL.`);
  process.exit(2);
}

const mobile = width < 600;
mkdirSync(out, { recursive: true });
const b = await open(out, { width, height: mobile ? 812 : 900, mobile });
const downloads = join(out, `downloads-${scenario}`);
await b.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: downloads }).catch(() => {});
const dir = join(out, `${scenario}-${width}`);
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const frames = [];
b.listeners.push((m) => {
  if (m.method !== "Page.screencastFrame") return;
  frames.push(m.params.metadata.timestamp);
  writeFileSync(join(dir, `f${String(frames.length).padStart(5, "0")}.jpg`), Buffer.from(m.params.data, "base64"));
  b.send("Page.screencastFrameAck", { sessionId: m.params.sessionId });
});

// Helpers injected into the page: find by visible text, a tap ring, typing, and scrolling only the
// content area (scrollIntoView would also scroll the app frame and hide the header).
const HELPERS = `
window.__find = (text, sel = 'button, a, label, summary') => [...document.querySelectorAll(sel)].find(b => (b.innerText || b.textContent).trim() === text && b.getClientRects().length);
window.__ring = (el) => { const r = el.getBoundingClientRect(); const d = document.createElement('div'); d.style.cssText = 'position:fixed;z-index:99999;pointer-events:none;border:3px solid #d7ff3f;border-radius:999px;left:' + (r.left + r.width/2 - 22) + 'px;top:' + (r.top + r.height/2 - 22) + 'px;width:44px;height:44px;box-shadow:0 0 0 4px rgba(10,17,14,.5);transition:transform .45s ease-out, opacity .45s ease-out;'; document.body.appendChild(d); requestAnimationFrame(() => { d.style.transform = 'scale(1.6)'; d.style.opacity = '0'; }); setTimeout(() => d.remove(), 600); };
window.__into = (el, block = 'start') => { const m = el.closest('main'); if (!m) return el.scrollIntoView({ block, behavior: 'smooth' }); const r = el.getBoundingClientRect(), mr = m.getBoundingClientRect(); const d = block === 'center' ? r.top - mr.top - (mr.height - r.height) / 2 : r.top - mr.top - 16; m.scrollTo({ top: m.scrollTop + d, behavior: 'smooth' }); };
window.__tap = async (target) => { const el = typeof target === 'string' ? __find(target) : target; if (!el) throw new Error('no ' + target); const m = el.closest('main'); const r = el.getBoundingClientRect(), mr = m ? m.getBoundingClientRect() : { top: 0, bottom: innerHeight }; if (r.top < mr.top || r.bottom > mr.bottom) __into(el, 'center'); await new Promise(r => setTimeout(r, 350)); __ring(el); await new Promise(r => setTimeout(r, 180)); el.click(); };
window.__type = async (sel, value, cps = 40) => { const el = document.querySelector(sel); el.focus(); const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; const set = Object.getOwnPropertyDescriptor(proto, 'value').set; for (let i = 1; i <= value.length; i += Math.max(1, Math.round(value.length / cps))) { set.call(el, value.slice(0, i)); el.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r, 22)); } set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); };
window.__setv = (el, v) => { const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
window.__byLabel = (text) => { const l = [...document.querySelectorAll('label')].find(x => x.textContent.trim().startsWith(text)); return l && (l.htmlFor ? document.getElementById(l.htmlFor) : l.querySelector('input,textarea,select')); };
window.__scroll = async (px, ms = 1200) => { const m = document.querySelector('main.sponsors') || document.querySelector('main') || document.scrollingElement; const steps = Math.round(ms / 16); for (let i = 0; i < steps; i++) { m.scrollBy(0, px / steps); await new Promise(r => setTimeout(r, 16)); } };
window.__tab = (name) => [...document.querySelectorAll('.season__tab')].find(x => x.textContent.trim() === name);
`;
const run = async (label, js, after = 600) => {
  try {
    await b.ev(`(async () => { ${js} })()`);
  } catch (e) {
    console.error("step failed:", label, e.message);
    b.close();
    process.exit(1);
  }
  await b.sleep(after);
  console.log("✓", label);
};

await b.goto("about:blank", 300);
await b.send("Page.startScreencast", { format: "jpeg", quality: 82, everyNthFrame: 1 });
await b.goto(scenario === "example" || scenario === "scratch" ? `${BASE}/?area=sponsors` : `${BASE}/?area=season`, 1800);
await b.ev(HELPERS);
const reinject = () => b.ev(HELPERS);

if (scenario === "fan-demo") {
  const PASTE = readFileSync(join(FIX, "arsenal-results-paste.txt"), "utf8");
  await b.sleep(800);
  // 1. Results in: the club, then the paste file.
  await run("club and team", `__setv(__byLabel('Club'), ''); await __type('#' + __byLabel('Club').id, 'Arsenal'); await __type('#' + __byLabel('League').id, 'Premier League'); __setv(__byLabel('Team'), 'First Team');`, 300);
  await run("start the season", `await __tap('Start the season')`, 1200);
  await run("add results", `await __tap('Add results')`, 800);
  await run("paste the results", `await __type('textarea', ${JSON.stringify(PASTE)}, 45)`, 500);
  await run("read them", `await __tap('Read the results')`, 1300);
  await run("they read cleanly", `await __scroll(420, 1200)`, 500);
  await run("confirm", `await __type('#' + __byLabel('Confirmed by').id, 'Demo reviewer', 20); await __tap([...document.querySelectorAll('.sp-lines__foot .btn--primary')][0])`, 1500);
  await run("the graphic", `await __scroll(420, 900); const btn = [...document.querySelectorAll('button')].filter(x => x.textContent.trim() === 'Graphic').at(-1); await __tap(btn); await new Promise(r => setTimeout(r, 300)); __into(document.querySelector('.result-preview'), 'center');`, 3000);
  // 2. The contract: Halden Bank's three promises.
  await run("to Sponsors", `await __tap(__tab('Sponsors'))`, 900);
  await run("add a deal", `await __tap('Add a deal')`, 700);
  await run("the deal", `await __type('#' + __byLabel('Sponsor').id, 'Halden Bank'); await __type('#' + __byLabel('Words on your graphics').id, 'Full-time, presented by Halden Bank'); __setv(__byLabel('Starts'), '2026-08-01'); __setv(__byLabel('Ends'), '2027-05-31'); await __type('#' + __byLabel('Worth').id, '1200000');`, 300);
  await b.setFiles(".sp-file input[type=file]", [join(FIX, "halden-bank-contract-DEMO.txt")]);
  await run("the contract, uploaded", `__into(document.querySelector('.sp-contract-input'), 'center')`, 1400);
  await run("next: what was promised", `await __tap('Next: what was promised')`, 1600);
  await run("tick the three promises", `for (const box of [...document.querySelectorAll('.pline__tick input')]) { __into(box.closest('.pline'), 'center'); await new Promise(r => setTimeout(r, 450)); __ring(box); box.click(); await new Promise(r => setTimeout(r, 250)); }`, 400);
  await run("confirm them", `const n = __byLabel('Confirmed by'); if (!n.value) await __type('#' + n.id, 'Demo reviewer', 20); await __tap([...document.querySelectorAll('.sp-lines__foot .btn--primary')][0])`, 1600);
  // 3. The club's workbook.
  await run("back to Sponsors", `await __tap('← Sponsors')`, 800);
  await run("import from spreadsheet", `await __tap('Import from spreadsheet')`, 800);
  await b.setFiles("input[type=file][multiple]", [join(FIX, "arsenal-demo-2026-27.xlsx")]);
  await run("the import summary", `for (let i = 0; i < 40 && !document.querySelector('.import-summary'); i++) await new Promise(r => setTimeout(r, 150)); __into(document.querySelector('.import-summary'), 'start');`, 2600);
  await run("add to the season", `await __tap('Add to the season')`, 1500);
  await run("gaps and links to check", `__into(document.getElementById('sp-gaps'), 'start')`, 3400);
  await run("more links to check", `await __scroll(520, 1400)`, 1600);
  await run("open Halden Bank", `await __scroll(-2400, 600); await __tap(document.querySelector('.sp-deal'))`, 1000);
  await run("Brighton: posted without the logo", `__into(document.querySelector('.sp-promises'), 'start')`, 3400);
  await run("open Stride Health", `await __tap('← Sponsors'); await new Promise(r => setTimeout(r, 700)); await __tap([...document.querySelectorAll('.sp-deal')].find(d => /STRIDE/i.test(d.textContent)))`, 1000);
  await run("Sunderland: no POTM card; Brighton's waiting", `__into(document.querySelector('.sp-promises'), 'start')`, 3400);
  // 4. The report.
  await run("share the report", `await __scroll(-2000, 400); await __tap('Share the report')`, 2000);
  await run("read the report", `await __scroll(1500, 4200)`, 1500);
} else if (scenario === "cricket-pack") {
  await b.sleep(800);
  await run("load the example season", `await __tap('Load the example season')`, 2200);
  await run("switch to the cricket XI", `const sel = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => /Cricket/.test(o.text))); __ring(sel); __setv(sel, [...sel.options].find(o => /Cricket/.test(o.text)).value);`, 1800);
  await run("the finished season", `await __scroll(650, 1800)`, 900);
  await run("add results: from Play-Cricket", `await __scroll(-650, 600); await __tap('Add results')`, 1000);
  await run("the example club's data", `const sel = document.querySelector('.sp-form select'); __ring(sel); __setv(sel, '__example');`, 900);
  await run("get the season's results", `await __tap([...document.querySelectorAll('button')].find(x => /Get the season's results/.test(x.textContent)))`, 1800);
  await run("the review step", `await __scroll(900, 2000)`, 900);
  await run("back to results", `await __tap('← Add results'); await new Promise(r => setTimeout(r, 500)); await __tap('← Results')`, 1200);
  await run("preview a result graphic", `const btn = [...document.querySelectorAll('button')].filter(x => x.textContent.trim() === 'Graphic')[13]; await __tap(btn); await new Promise(r => setTimeout(r, 300)); __into(document.querySelector('.result-preview'), 'center');`, 3200);
  await run("to the pack", `await __tap(__tab('Pack'))`, 1500);
  await run("what's in it", `await __scroll(500, 1200)`, 800);
  await run("rebuild the finished season", `await __tap([...document.querySelectorAll('button')].find(x => /Rebuild the 2026 season/.test(x.textContent)))`, 400);
  await run("drawing", `for (let i = 0; i < 160; i++) { await new Promise(r => setTimeout(r, 250)); if (![...document.querySelectorAll('button')].some(x => /Drawing \\d+ of/.test(x.textContent)) && i > 3) break; }`, 2500);
} else if (scenario === "football-pack") {
  await b.sleep(800);
  await run("load the example season", `await __tap('Load the example season')`, 2200);
  await run("the season so far", `await __scroll(700, 1600)`, 800);
  await run("back up", `await __scroll(-700, 700)`, 300);
  await run("add results", `await __tap('Add results')`, 800);
  await run("paste this week's result", `await __type('textarea', '[26/09/2026, 18:02] Sam: FT Riverside 3-1 Kingsbridge Town! Goals Okafor 2, Lee', 30)`, 500);
  await run("read the results", `await __tap('Read the results')`, 1400);
  await run("confirm", `await __tap([...document.querySelectorAll('.sp-lines__foot .btn--primary')][0])`, 1600);
  await run("to the pack", `await __tap(__tab('Pack'))`, 1500);
  await run("what's in it", `await __scroll(500, 1200)`, 800);
  await run("catch up this season so far", `await __tap([...document.querySelectorAll('button')].find(x => /Catch up this season so far|Rebuild the/.test(x.textContent)))`, 400);
  await run("drawing", `for (let i = 0; i < 80; i++) { await new Promise(r => setTimeout(r, 250)); if (![...document.querySelectorAll('button')].some(x => /Drawing \\d+ of/.test(x.textContent)) && i > 3) break; }`, 2500);
} else if (scenario === "scratch") {
  await b.sleep(900);
  // 1. Contract: add the deal and confirm what was promised.
  await run("add a deal", `await __tap('Add a deal')`, 700);
  await run("club and league", `await __type('#' + __byLabel('Your club').id, 'Riverside Athletic'); await __type('#' + __byLabel('Your league').id, 'Riverside & District League');`, 200);
  await run("sponsor", `await __type('#' + __byLabel('Sponsor').id, "Bramley's Bakery"); await __type('#' + __byLabel('Words on your graphics').id, "Proudly supported by Bramley's Bakery");`, 200);
  await run("term and value", `__setv(__byLabel('Starts'), '2026-07-01'); __setv(__byLabel('Ends'), '2027-06-30'); await __type('#' + __byLabel('Worth').id, '2400');`, 300);
  await b.setFiles(".sp-file input[type=file]", [join(ROOT, "public/demo/bramleys-bakery-sponsorship-2026-27.txt")]);
  await run("the contract, uploaded", `__into(document.querySelector('.sp-contract-input'), 'center')`, 1400);
  await run("next: what was promised", `await __tap('Next: what was promised')`, 1600);
  await run("tick each promise", `for (const box of [...document.querySelectorAll('.pline__tick input')]) { __into(box.closest('.pline'), 'center'); await new Promise(r => setTimeout(r, 380)); __ring(box); box.click(); await new Promise(r => setTimeout(r, 220)); }`, 500);
  await run("confirmed by", `await __type('#' + __byLabel('Confirmed by').id, 'Priya Shah')`, 300);
  await run("add the promises", `await __tap([...document.querySelectorAll('.sp-lines__foot .btn--primary')][0]); await new Promise(r => setTimeout(r, 400)); if (!document.querySelector('.sp-tally')) throw new Error('promises not added');`, 1600);
  // 2. Content: make the match graphic; the sponsor is on it; download it.
  await run("to Matchday", `await __tap(document.querySelector('.arealink'))`, 1200);
  await reinject();
  await run("see an example", `await __tap('See an example')`, 4200);
  await run("next: write the post", `await __tap('Next: write the post')`, 1200);
  await run("just download the images", `await __tap('Just download the images')`, 900);
  await run("download the feed post", `await __tap(document.querySelectorAll('.export-row button')[0])`, 1300);
  // 3. Proof: paste the live link.
  await run("posted it?", `await __tap('Posted it? Paste the link')`, 400);
  await run("paste the link", `await __type('.export-row__after input', 'https://www.instagram.com/p/RA-loop-0905/', 20)`, 500);
  await run("save link", `await __tap('Save link')`, 1800);
  await run("close the panel", `await __tap(document.querySelector('.tray__head button'))`, 600);
  await run("to Sponsors", `await __tap(document.querySelector('.arealink'))`, 1400);
  await reinject();
  await run("confirm the link", `await __tap('Confirm')`, 1600);
  await run("open the deal", `await __tap(document.querySelector('.sp-deal'))`, 1800);
  // 4. Renewal: the report.
  await run("share the report", `await __tap('Share the report')`, 1800);
  await run("read the report", `await __scroll(1400, 3200)`, 1200);
} else {
  await b.sleep(900);
  await run("load the example season", `await __tap('Load the example season')`, 1800);
  await run("links to check", `await __scroll(520, 1400)`, 1200);
  await run("confirm one", `await __tap('Confirm')`, 1400);
  await run("back up", `await __scroll(-600, 800)`, 400);
  await run("open Bramley's", `await __tap(document.querySelector('.sp-deal'))`, 2000);
  await run("share the report", `await __tap('Share the report')`, 1800);
  await run("read the report", `await __scroll(1600, 3600)`, 1200);
}

await b.send("Page.stopScreencast");
console.log("frames:", frames.length, "page errors:", b.errors.length ? b.errors.slice(0, 5) : "none");
const list = frames.map((t, i) => `file 'f${String(i + 1).padStart(5, "0")}.jpg'\nduration ${Math.max(0.001, (frames[i + 1] ?? t + 0.04) - t).toFixed(4)}`).join("\n");
writeFileSync(join(dir, "list.txt"), `${list}\nfile 'f${String(frames.length).padStart(5, "0")}.jpg'\n`);
const video = join(out, `walkthrough-${scenario}-${width}.mp4`);
execFileSync(process.env.FFMPEG ?? "ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", join(dir, "list.txt"), "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2,fps=30", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", video]);
console.log(`${video} (${(frames.at(-1) - frames[0]).toFixed(1)} s)`);
b.close();
