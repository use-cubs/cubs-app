/**
 * RSS 2.0 feed of the News collection, newest first. Built by hand rather than with
 * a plugin: it is one small template, and it reads the same collection and order as
 * /news/, so the feed and the page cannot disagree. Readers such as HEY Research
 * count dated public entries as evidence that the product ships.
 */
import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { brand } from "../../../brand.config";

export const prerender = true;

const escapeXml = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

export const GET: APIRoute = async () => {
  const site = `https://${brand.domains.marketing}`;
  const posts = (await getCollection("news")).sort(
    (a, b) => b.data.published.getTime() - a.data.published.getTime() || a.data.order - b.data.order,
  );

  const items = posts
    .map((post) => {
      const url = `${site}/news/${post.id}/`;
      return [
        "    <item>",
        `      <title>${escapeXml(post.data.title)}</title>`,
        `      <link>${url}</link>`,
        `      <guid isPermaLink="true">${url}</guid>`,
        `      <pubDate>${post.data.published.toUTCString()}</pubDate>`,
        `      <description>${escapeXml(post.data.summary)}</description>`,
        "    </item>",
      ].join("\n");
    })
    .join("\n");

  const lastBuild = posts[0]?.data.published.toUTCString() ?? new Date(0).toUTCString();

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(`${brand.name} news`)}</title>
    <link>${site}/news/</link>
    <atom:link href="${site}/news/rss.xml" rel="self" type="application/rss+xml" />
    <description>${escapeXml(`What is new in ${brand.name}: features as they ship, with what changed and how to use it.`)}</description>
    <language>en-us</language>
    <lastBuildDate>${lastBuild}</lastBuildDate>
${items}
  </channel>
</rss>
`;

  return new Response(body, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
};
