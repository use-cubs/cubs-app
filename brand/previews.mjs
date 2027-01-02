/**
 * Frames the site's own pictures of the app (public/shots) on a dark backdrop, for READMEs and posts.
 *
 *   node brand/previews.mjs
 *
 * They are read from where the site has them, so a preview here cannot show an older app than the site does.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";

const OUT = import.meta.dirname;
const SHOTS = path.join(OUT, "..", "public", "shots");
const BROWSERS = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];
const browser = process.env.CHROME_BIN ?? BROWSERS.find((candidate) => existsSync(candidate));
if (!browser) throw new Error("No Chrome or Edge found. Set CHROME_BIN.");

const W = 1800;
const PAD = 96;
const work = mkdtempSync(path.join(os.tmpdir(), "cubs-previews-"));

async function frame(name, shot) {
  const source = path.join(SHOTS, shot);
  const { width, height } = await sharp(source).metadata();
  const innerW = W - PAD * 2;
  const innerH = Math.round((innerW * height) / width);
  const H = innerH + PAD * 2;
  const data = `data:image/webp;base64,${readFileSync(source).toString("base64")}`;
  const html = `<!doctype html><meta charset="utf-8"><style>
* { margin: 0; box-sizing: border-box; }
html, body { width: ${W}px; height: ${H}px; overflow: hidden; background: radial-gradient(120% 90% at 50% 0%, #232323 0%, #171717 55%, #101010 100%); }
.win { position: absolute; left: ${PAD}px; top: ${PAD}px; width: ${innerW}px; height: ${innerH}px; border-radius: 20px; overflow: hidden;
  border: 1px solid #3a3a3a; box-shadow: 0 2px 0 rgba(255,255,255,.04) inset, 0 40px 90px rgba(0,0,0,.55), 0 12px 28px rgba(0,0,0,.4); }
.win img { display: block; width: 100%; height: 100%; }
</style><div class="win"><img src="${data}"></div>`;
  const file = path.join(work, `${name}.html`);
  const png = path.join(work, `${name}.png`);
  writeFileSync(file, html);
  execFileSync(browser, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", `--window-size=${W},${H}`, "--virtual-time-budget=4000", `--screenshot=${png}`, pathToFileURL(file).href], { stdio: "ignore" });
  await sharp(png).removeAlpha().png({ compressionLevel: 9 }).toFile(path.join(OUT, `preview-${name}.png`));
}

try {
  await frame("workspace", "workspace.webp");
  await frame("crew", "docs-crew.webp");
} finally {
  rmSync(work, { recursive: true, force: true });
}
console.log("previews written to", OUT);
