/**
 * Repro for "Google auth not working": drive real Chrome to the deployed app,
 * click the Continue-with-Google button and capture exactly what the popup /
 * console / page do. Diagnostic evidence, no sign-in is performed.
 *
 * Usage: node scripts/probe-google-flow.mjs [url]
 */
import puppeteer from "puppeteer-core";

const url = process.argv[2] || "https://servox-phi.vercel.app";
const logs = [];
const log = (s) => logs.push(s);

const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--window-size=1280,900"],
});

const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });

page.on("console", (m) => log(`[console:${m.type()}] ${m.text().slice(0, 300)}`));
page.on("pageerror", (e) => log(`[pageerror] ${String(e.message).slice(0, 300)}`));

// Track popup windows created by signInWithPopup.
browser.on("targetcreated", async (target) => {
  if (target.type() !== "page") return;
  const p = await target.page();
  if (!p) return;
  const tag = `[popup]`;
  p.on("console", (m) => log(`${tag}[console:${m.type()}] ${m.text().slice(0, 300)}`));
  p.on("pageerror", (e) => log(`${tag}[pageerror] ${String(e.message).slice(0, 300)}`));
  p.on("framenavigated", (f) => {
    if (f === p.mainFrame()) log(`${tag} navigated -> ${f.url().slice(0, 200)}`);
  });
});

log(`opening ${url}`);
await page.goto(url, { waitUntil: "networkidle2", timeout: 60000 });

const clicked = await page.evaluate(() => {
  const els = [...document.querySelectorAll("button, a")];
  const b = els.find((el) => /google/i.test((el.textContent || "").trim()));
  if (!b) return null;
  b.click();
  return (b.textContent || "").trim().replace(/\s+/g, " ").slice(0, 60);
});
log(`[click] ${JSON.stringify(clicked)}`);

// Give the popup + any postMessage round-trip time to settle.
await new Promise((r) => setTimeout(r, 15000));

const errText = await page.evaluate(() =>
  [...document.querySelectorAll("div,p,span,li")]
    .map((el) => (el.textContent || "").trim())
    .filter((t) => t.length > 12 && t.length < 400)
    .filter((t) =>
      /error|blocked|not authoris|not authoriz|can't sign|couldn't|failed|went wrong|unavailable|try again/i.test(
        t
      )
    )
    .slice(0, 12)
);
log(`[page-error-text] ${JSON.stringify(errText, null, 1)}`);

console.log(logs.join("\n"));
await browser.close();
process.exit(0);
