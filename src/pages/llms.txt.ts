/**
 * /llms.txt: the facts on /facts/ as plain Markdown, for programs that read a site before they describe it.
 * The format is the one at llmstxt.org.
 */
import type { APIRoute } from "astro";
import { brand } from "../../brand.config";
import { factGroups } from "../data/facts";

export const prerender = true;

const site = brand.domains.marketing ? `https://${brand.domains.marketing}` : "";
const url = (href: string) => (href.startsWith("/") ? `${site}${href}` : href);

export const GET: APIRoute = () => {
  const lines = [
    `# ${brand.name}`,
    "",
    "> Linux computers in the cloud for running coding agents such as Claude Code and Codex. The work keeps going after you close the tab.",
    "",
    `The same facts for people: ${url("/facts/")}`,
  ];

  for (const group of factGroups) {
    lines.push("", `## ${group.heading}`, "");
    for (const fact of group.facts) {
      const proof = fact.proof.map((p) => `[${p.label}](${url(p.href)})`).join(", ");
      lines.push(`- **${fact.name}**: ${fact.text}${proof ? ` ${proof}` : ""}`);
    }
  }

  return new Response(`${lines.join("\n")}\n`, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
