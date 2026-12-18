/**
 * robots.txt
 *
 * Same reasoning as the sitemap: no domain means no absolute Sitemap line, because
 * pointing a crawler at a URL we do not own is worse than saying nothing.
 */
import type { APIRoute } from "astro";
import { brand } from "../../brand.config";

export const prerender = true;

export const GET: APIRoute = () => {
  const domain = brand.domains.marketing;

  const lines = [
    "User-agent: *",
    "Allow: /",
    /* Draft legal pages and the download step add nothing to a search index and
       are excluded from it, matching their noindex meta tag. */
    "Disallow: /getcubs/",
    "Disallow: /legal/",
    "Disallow: /privacy/",
    "Disallow: /terms/",
    "",
    domain ? `Sitemap: https://${domain}/sitemap.xml` : "# Sitemap omitted: no domain configured yet.",
    "",
  ];

  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
