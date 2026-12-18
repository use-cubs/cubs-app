/**
 * Draws the profile picture and banners from the site's own mark and fonts (public/favicon.svg, public/fonts), so they
 * match the site and can be redrawn after a change. Needs Chrome or Edge and `sharp` (already a dependency of the site).
 *
 *   node brand/build.mjs
 *
 * Every file is opaque: social sites crop avatars to a circle and show a transparent one on grey.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = import.meta.dirname;
const BROWSERS = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];
const browser = process.env.CHROME_BIN ?? BROWSERS.find((candidate) => existsSync(candidate));
if (!browser) throw new Error("No Chrome or Edge found. Set CHROME_BIN.");

const INK = "#171717";
const PAPER = "#f2f2f2";
const FAINT = "#8c8c8c";
const mark = readFileSync(path.join(ROOT, "public", "favicon.svg"), "utf8").match(/<g[\s\S]*<\/g>/)[0];
/** The mark's own box inside the 810 x 847 drawing, measured once: it is not centred in it. */
const BOX = { x: 31.5, y: 30.5, w: 746.5, h: 783.5 };
const fontUrl = (file) => pathToFileURL(path.join(ROOT, "public", "fonts", file)).href;

/** The mark drawn `height` px tall, as an <svg> that can sit anywhere. */
function markSvg(height, fill) {
  const width = (height * BOX.w) / BOX.h;
  const body = mark.replace('fill="#ffffff"', `fill="${fill}"`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}">${body}</svg>`;
}

const page = (width, height, body) => `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Geist; font-weight: 500; src: url("${fontUrl("geist-medium.woff2")}"); }
@font-face { font-family: Geist; font-weight: 600; src: url("${fontUrl("geist-semibold.woff2")}"); }
@font-face { font-family: "Geist Mono"; font-weight: 400; src: url("${fontUrl("geist-mono-regular.woff2")}"); }
* { box-sizing: border-box; margin: 0; }
html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: ${INK}; font-family: Geist, sans-serif; -webkit-font-smoothing: antialiased; }
</style><body>${body}</body>`;

const avatar = (bg, fg) => page(1024, 1024, `<div style="width:1024px;height:1024px;background:${bg};display:grid;place-items:center">${markSvg(580, fg)}</div>`).replace(`background: ${INK};`, `background: ${bg};`);

/** X shows the profile picture over the lower left and crops the top and bottom on a phone, so the words sit right of centre and in the middle band. */
const xBanner = page(1500, 500, `
<div style="position:absolute;right:-30px;top:10px">${markSvg(480, "#1d1d1d")}</div>
<div style="position:absolute;left:470px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;gap:22px">
  <div style="font-weight:600;font-size:62px;line-height:1.08;letter-spacing:-0.025em;color:${PAPER}">Cloud computers for<br>running your agents.</div>
  <div style="font-family:'Geist Mono',monospace;font-size:21px;letter-spacing:0.01em;color:${FAINT}">usecubs.com</div>
</div>`);

const githubCard = page(1280, 640, `
<div style="position:absolute;right:-50px;top:50%;transform:translateY(-50%)">${markSvg(560, "#1d1d1d")}</div>
<div style="position:absolute;left:88px;top:84px">${markSvg(84, PAPER)}</div>
<div style="position:absolute;left:88px;bottom:96px;display:flex;flex-direction:column;gap:26px">
  <div style="font-weight:600;font-size:76px;line-height:1.06;letter-spacing:-0.028em;color:${PAPER}">Cloud computers for<br>running your agents.</div>
  <div style="font-family:'Geist Mono',monospace;font-size:24px;color:${FAINT}">usecubs.com</div>
</div>`);

const work = mkdtempSync(path.join(os.tmpdir(), "cubs-brand-"));
function shot(name, html, width, height, scale = 1) {
  const file = path.join(work, `${name}.html`);
  const png = path.join(work, `${name}.png`);
  writeFileSync(file, html);
  execFileSync(browser, ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--force-device-scale-factor=${scale}`, `--window-size=${width},${height}`, "--virtual-time-budget=4000", `--screenshot=${png}`, pathToFileURL(file).href], { stdio: "ignore" });
  return png;
}

mkdirSync(OUT, { recursive: true });

try {
  const dark = shot("avatar-dark", avatar(INK, "#ffffff"), 1024, 1024);
  await sharp(dark).removeAlpha().png({ compressionLevel: 9 }).toFile(path.join(OUT, "avatar-dark.png"));
  const light = shot("avatar-light", avatar(PAPER, INK), 1024, 1024);
  await sharp(light).removeAlpha().png({ compressionLevel: 9 }).toFile(path.join(OUT, "avatar-light.png"));
  const banner = shot("x-banner", xBanner, 1500, 500, 2);
  await sharp(banner).removeAlpha().png({ compressionLevel: 9 }).toFile(path.join(OUT, "x-banner-3000x1000.png"));
  await sharp(banner).removeAlpha().resize(1500, 500).png({ compressionLevel: 9 }).toFile(path.join(OUT, "x-banner-1500x500.png"));
  const card = shot("github-card", githubCard, 1280, 640);
  await sharp(card).removeAlpha().png({ compressionLevel: 9 }).toFile(path.join(OUT, "github-social-1280x640.png"));
} finally {
  rmSync(work, { recursive: true, force: true });
}
console.log("brand files written to", OUT);
