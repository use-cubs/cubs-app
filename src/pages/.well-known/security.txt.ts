/**
 * security.txt (RFC 9116): where to report a vulnerability. Built from the brand's contact address so it is never a
 * second copy of it; with no address configured the file does not exist rather than naming a fake one.
 */
import type { APIRoute } from "astro";
import { brand } from "../../../brand.config";

export const prerender = true;

export const GET: APIRoute = () => {
  if (!brand.contactEmail) return new Response("Not found", { status: 404 });
  const policy = brand.domains.marketing ? `Policy: https://${brand.domains.marketing}/security/\n` : "";
  const expires = new Date(Date.UTC(new Date().getUTCFullYear() + 1, new Date().getUTCMonth(), 1)).toISOString();
  return new Response(`Contact: mailto:${brand.contactEmail}\nExpires: ${expires}\nPreferred-Languages: en\n${policy}`, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
