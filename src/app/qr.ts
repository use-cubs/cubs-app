/**
 * A QR code for a payment address, drawn as one SVG path.
 *
 * The code holds the address only, not a payment link with the amount. Wallets read payment links for tokens (USDC on
 * Base, USDT on BNB Smart Chain) in different ways, and one that drops the token part would send the network's own coin
 * instead, which is lost. An address is read the same way by every wallet; the amount stays on screen to type or paste.
 *
 * Error correction is the highest level (H, about 30%), so the coin's mark laid over the middle does not stop it scanning.
 */
import { encode } from "uqr";

/** The path for `text`'s dark modules, one rectangle per run in a row, and the side length in modules. */
export function qrPath(text: string): { d: string; size: number; dark: number } {
  const { data, size } = encode(text, { ecc: "H", border: 0 });
  const parts: string[] = [];
  let dark = 0;
  for (let y = 0; y < size; y += 1) {
    let x = 0;
    while (x < size) {
      if (!data[y][x]) {
        x += 1;
        continue;
      }
      const start = x;
      while (x < size && data[y][x]) x += 1;
      dark += x - start;
      parts.push(`M${start} ${y}h${x - start}v1h-${x - start}z`);
    }
  }
  return { d: parts.join(""), size, dark };
}

/** Draw `text` into `svg`, unless it already shows it (the payment is re-rendered on every poll). */
export function drawQr(svg: SVGSVGElement, text: string): void {
  if (svg.dataset.qrFor === text) return;
  svg.replaceChildren();
  svg.dataset.qrFor = text;
  if (!text) return;
  const { d, size } = qrPath(text);
  svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", d);
  path.setAttribute("fill", "currentColor");
  svg.append(path);
}
