/**
 * Sitemap and robots.
 *
 * Static endpoints rather than a plugin, for two reasons: the site has no domain
 * yet, so a plugin would either crash or emit a host we do not own; and the list of
 * URLs must be derived from what was actually built, not from a hand-kept array
 * that drifts the moment a page is added.
 *
 * While brand.domains.marketing is empty, both endpoints say so honestly: a robots
 * file that points at a non-existent sitemap is a broken reference, and a sitemap
 * full of relative URLs is invalid. So they emit a comment and an empty urlset, and
 * `npm run test:links` asserts the moment that changes.
 */
import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { brand } from "../../brand.config";

export const prerender = true;

const site = brand.domains.marketing ? `https://${brand.domains.marketing}` : "";

/** Pages that should never be indexed: conversion steps and drafts. */
const NOINDEX = new Set(["/getcubs/", "/legal/", "/privacy/", "/terms/", "/refunds/"]);

export async function allPaths(): Promise<string[]> {
  const guides = await getCollection("guides");
  const compare = await getCollection("compare");
  const news = await getCollection("news");

  const paths = [
    "/",
    "/pricing/",
    "/docs/",
    "/licenses/",
    "/guides/",
    "/news/",
    "/make/",
    "/cubit/",
    "/raise/",
    "/den/",
    "/store/",
    "/store/by/cubs/",
    ...(brand.token.contract ? ["/token/"] : []),
    ...(brand.token.shareSince ? ["/holders/"] : []),
    ...(brand.token.stakeContract ? ["/stake/", "/vote/"] : []),
    ...(brand.token.bountiesContract ? ["/bounties/"] : []),
    ...(brand.token.turboContract ? ["/leaderboard/"] : []),
    "/x402/",
    "/referrals/",
    "/open/",
    "/stats/",
    "/security/",
    "/facts/",
    ...(brand.token.contract ? ["/check/"] : []),
    "/vs/",
    "/claude-code-cloud/",
    "/codex-cloud/",
    "/parallel-agents/",
    "/vps-for-ai-agents/",
    "/mac-mini-alternative/",
    "/claude-code-from-phone/",
    ...guides.map((entry) => `/guides/${entry.id}/`),
    ...compare.map((entry) => `/vs/${entry.id}/`),
    ...news.map((entry) => `/news/${entry.id}/`),
  ];

  return paths.filter((path) => !NOINDEX.has(path));
}

const body = (paths: string[]) => {
  const urls = paths
    .map((path) => {
      if (!site) return null;
      return `  <url><loc>${site}${path}</loc></url>`;
    })
    .filter(Boolean)
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- ${site ? `Generated for ${site}` : "No domain configured yet (brand.domains.marketing is empty), so URLs are omitted rather than invented."} -->
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
};

export const GET: APIRoute = async () => {
  const paths = await allPaths();
  return new Response(body(paths), {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
};
