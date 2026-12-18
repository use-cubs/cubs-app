/**
 * Web app manifest.
 *
 * The product should be installable on a phone. The manifest is the
 * part that has to exist before the app can be installed at all, and it is small enough
 * to get right now.
 *
 * Two things are deliberately absent:
 *   - `start_url` and `scope` are relative. A manifest with an absolute start_url would
 *     hard-code a host, and the domain is not chosen yet.
 *   - No `screenshots`, because the marketing screenshots are not phone-shaped.
 *
 * Icons are declared as "any maskable" only where the artwork actually has the 20% safe
 * margin a mask needs; the plate mark is inset, so it qualifies.
 */
import type { APIRoute } from "astro";
import { brand } from "../../brand.config";

export const prerender = true;

export const GET: APIRoute = () => {
  const manifest = {
    name: brand.name,
    short_name: brand.name,
    description: "A cloud Linux computer that stays on, with your coding agents on it.",
    start_url: "/app/",
    scope: "/",
    display: "standalone",
    background_color: "#171717",
    theme_color: "#171717",
    orientation: "any",
    icons: [
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-1024.png", sizes: "1024x1024", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };

  return new Response(JSON.stringify(manifest, null, 2), {
    headers: { "Content-Type": "application/manifest+json; charset=utf-8" },
  });
};
