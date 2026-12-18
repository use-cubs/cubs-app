/**
 * Content collections.
 *
 * Why collections instead of 26 hand-written .astro pages: every
 * page of a type has the same skeleton, and the failure mode when you type the
 * skeleton 26 times is that page 19 quietly loses its FAQ structured data or its
 * "Read next" links. With a collection the skeleton exists once and the pages
 * only supply content, and a wrong page becomes a build error instead of a
 * missing block nobody notices.
 *
 * Compare pages carry their table in frontmatter rather than in the body. The
 * table is the actual product of the page — twelve pages must compare the same
 * seven dimensions or the whole section looks improvised — so the dimensions are
 * fixed by the schema below and each page only fills in cells.
 */
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
/* Astro 7 marks the re-exported `z` from astro:content as deprecated; schemas
   should use zod directly, which is what Astro passes at runtime anyway. */
import { z } from "zod";

/** Two or four questions, each with a short answer. Rendered as <details> and as FAQPage JSON-LD. */
const faq = z
  .array(
    z.object({
      q: z.string().min(8),
      a: z.string().min(40),
    }),
  )
  .min(3)
  .max(6);

const guides = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/guides" }),
  schema: z.object({
    title: z.string().min(10).max(70),
    /** Used verbatim as the meta description, so it has to stand alone. */
    description: z.string().min(60).max(180),
    published: z.coerce.date(),
    /** Frontmatter order for the guides index and "read next" defaults. */
    order: z.number().int(),
    /** One sentence under the H1, per template 7.2. */
    lead: z.string().min(30),
    /** Slugs of other guides, or absolute paths, shown as "Read next". */
    readNext: z.array(z.string()).length(3),
    faq,
    /** Only where the guide makes factual claims about other vendors. */
    sources: z
      .array(z.object({ label: z.string(), url: z.url() }))
      .default([]),
  }),
});

const compare = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/compare" }),
  schema: z.object({
    /** The competitor's display name, used in the H1 and the table header. */
    competitor: z.string().min(2),
    title: z.string().min(10).max(70),
    description: z.string().min(60).max(180),
    published: z.coerce.date(),
    /** The date every competitor fact on the page was checked. */
    checkedOn: z.coerce.date(),
    order: z.number().int(),
    lead: z.string().min(30),
    /** "The short version": one paragraph, no hedging. */
    shortVersion: z.string().min(120),
    /**
     * The side-by-side table. Fixed dimensions: every compare page answers the
     * same questions, which is what makes the twelve pages comparable instead of
     * twelve unrelated essays.
     */
    rows: z
      .array(
        z.object({
          label: z.string(),
          them: z.string(),
          us: z.string(),
        }),
      )
      .min(5),
    whenThem: z.array(z.string().min(20)).min(2),
    whenUs: z.array(z.string().min(20)).min(2),
    faq,
    sources: z.array(z.object({ label: z.string(), url: z.url() })).default([]),
    readNext: z.array(z.string()).length(3),
  }),
});

/**
 * Product news: one short post per shipped change. Newest first on /news/, so
 * order comes from `published`; `order` only breaks ties between posts of the
 * same day.
 */
const news = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/news" }),
  schema: z.object({
    /** Also drawn on the post's cover card, so keep it short enough for three lines. */
    title: z.string().min(10).max(60),
    description: z.string().min(60).max(180),
    published: z.coerce.date(),
    order: z.number().int().default(0),
    /** One sentence under the title on the card and the post. */
    summary: z.string().min(30).max(200),
  }),
});

export const collections = { guides, compare, news };
