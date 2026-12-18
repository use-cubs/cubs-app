/**
 * Draws the banners at the top of the account emails, and the small mark used by the ones without a banner, from the
 * site's own mark and fonts. Same recipe as the sign-in banner: a quiet pattern, a coloured glow, the logo and the name.
 * Each banner has its own pattern and colour, so a payment mail and a credit warning do not look like the same message.
 *
 *   node brand/email-banners.mjs
 *
 * Writes to public/images/. Needs Chrome or Edge and `sharp`.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "public", "images");
const BROWSERS = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];
const browser = process.env.CHROME_BIN ?? BROWSERS.find((candidate) => existsSync(candidate));
if (!browser) throw new Error("No Chrome or Edge found. Set CHROME_BIN.");

const NIGHT = "#171717";
const PAPER = "#f2f2f2";
const mark = readFileSync(path.join(ROOT, "public", "favicon.svg"), "utf8").match(/<g[\s\S]*<\/g>/)[0];
const BOX = { x: 31.5, y: 30.5, w: 746.5, h: 783.5 };
const fontUrl = (file) => pathToFileURL(path.join(ROOT, "public", "fonts", file)).href;

function markSvg(height, fill) {
  const width = (height * BOX.w) / BOX.h;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}">${mark.replace('fill="#ffffff"', `fill="${fill}"`)}</svg>`;
}

const page = (width, height, body) => `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Geist; font-weight: 600; src: url("${fontUrl("geist-semibold.woff2")}"); }
* { box-sizing: border-box; margin: 0; }
html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: ${NIGHT}; font-family: Geist, sans-serif; -webkit-font-smoothing: antialiased; }
.layer { position: absolute; inset: 0; }
.lockup { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; gap: 30px; }
.tile { width: 116px; height: 116px; border-radius: 26px; background: #101010; border: 1px solid #2c2c2c; display: grid; place-items: center; box-shadow: 0 18px 50px rgba(0,0,0,.55); }
.name { font-weight: 600; font-size: 84px; letter-spacing: -0.03em; color: ${PAPER}; }
</style><body>${body}</body>`;

const W = 1120;
const H = 440;

/** One banner: a glow in `rgb`, a pattern layer, a vignette that keeps the edges dark, then the logo and the name. */
function banner(rgb, pattern) {
  return page(W, H, `
<div class="layer" style="background:radial-gradient(70% 95% at 50% 0%, rgba(${rgb},.26), rgba(${rgb},.06) 55%, transparent 80%)"></div>
<div class="layer">${pattern}</div>
<div class="layer" style="background:radial-gradient(60% 75% at 50% 50%, transparent 40%, rgba(17,17,17,.55) 80%, #111 100%)"></div>
<div class="lockup"><div class="tile">${markSvg(78, "#ffffff")}</div><div class="name">Cubs</div></div>`);
}

/** Credit added: a dot grid lit from the top, with rings around the logo. */
const dots = (rgb) => `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
<defs>
  <pattern id="d" width="28" height="28" patternUnits="userSpaceOnUse"><circle cx="14" cy="14" r="1.6" fill="rgba(${rgb},.55)"/></pattern>
  <radialGradient id="f" cx="50%" cy="35%" r="65%"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <mask id="m"><rect width="100%" height="100%" fill="url(#f)"/></mask>
</defs>
<rect width="100%" height="100%" fill="url(#d)" mask="url(#m)" opacity=".7"/>
${[150, 230, 320, 420, 530].map((r, i) => `<circle cx="${W / 2}" cy="${H / 2}" r="${r}" fill="none" stroke="rgba(${rgb},${0.34 - i * 0.05})" stroke-width="1.2"/>`).join("")}
</svg>`;

/** Credit warnings: a diagonal hatch that fades out from the top right, like tape around something to look at. */
const hatch = (rgb) => `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
<defs>
  <pattern id="h" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)"><rect width="22" height="22" fill="none"/><line x1="0" y1="0" x2="0" y2="22" stroke="rgba(${rgb},.5)" stroke-width="1.2"/></pattern>
  <linearGradient id="f" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".7" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <mask id="m"><rect width="100%" height="100%" fill="url(#f)"/></mask>
</defs>
<rect width="100%" height="100%" fill="url(#h)" mask="url(#m)"/>
<rect x="${W / 2 - 300}" y="${H / 2 - 120}" width="600" height="240" rx="120" fill="none" stroke="rgba(${rgb},.28)" stroke-width="1.2"/>
<rect x="${W / 2 - 390}" y="${H / 2 - 175}" width="780" height="350" rx="175" fill="none" stroke="rgba(${rgb},.16)" stroke-width="1.2"/>
</svg>`;

/** A payment waiting: offset rows of small coin rings, denser in the middle. */
const coins = (rgb) => {
  const rings = [];
  for (let row = 0; row < 12; row += 1) {
    for (let col = 0; col < 26; col += 1) {
      const x = col * 46 + (row % 2 ? 23 : 0) - 10;
      const y = row * 40 + 8;
      const d = Math.hypot((x - W / 2) / W, (y - H / 2) / H);
      const a = Math.max(0, 0.42 - d * 0.75);
      if (a > 0.02) rings.push(`<circle cx="${x}" cy="${y}" r="9" fill="none" stroke="rgba(${rgb},${a.toFixed(3)})" stroke-width="1.3"/>`);
    }
  }
  return `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${rings.join("")}</svg>`;
};

const BANNERS = [
  { file: "email-paid.jpg", html: banner("78,201,141", dots("78,201,141")) },
  { file: "email-credit.jpg", html: banner("224,170,90", hatch("224,170,90")) },
  { file: "email-payment.jpg", html: banner("185,155,141", coins("205,175,160")) },
];

const work = mkdtempSync(path.join(os.tmpdir(), "cubs-mail-"));
function shot(name, html, width, height, scale = 1) {
  const file = path.join(work, `${name}.html`);
  const png = path.join(work, `${name}.png`);
  writeFileSync(file, html);
  execFileSync(browser, ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--force-device-scale-factor=${scale}`, `--window-size=${width},${height}`, "--virtual-time-budget=4000", `--screenshot=${png}`, pathToFileURL(file).href], { stdio: "ignore" });
  return png;
}

try {
  for (const { file, html } of BANNERS) {
    const png = shot(file, html, W, H);
    await sharp(png).removeAlpha().jpeg({ quality: 86, mozjpeg: true }).toFile(path.join(OUT, file));
  }
  /* The mark for mails without a banner: 96 px, shown at 32, so it stays sharp on a phone. */
  const markPage = page(96, 96, `<div style="width:96px;height:96px;border-radius:22px;background:#101010;display:grid;place-items:center">${markSvg(62, "#ffffff")}</div>`).replace(`background: ${NIGHT};`, "background: #171717;");
  const png = shot("email-mark", markPage, 96, 96);
  await sharp(png).removeAlpha().png({ compressionLevel: 9 }).toFile(path.join(OUT, "email-mark.png"));
} finally {
  rmSync(work, { recursive: true, force: true });
}
console.log("email images written to", OUT);
