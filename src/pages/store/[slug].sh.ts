/**
 * GET /store/{slug}.sh: a listed setup's script, as plain text. What a computer downloads when the app runs a setup; the
 * line that downloads it checks its SHA-256 before running it. Unlisted setups are not served.
 */
import type { APIRoute } from "astro";
import { getRuntime } from "../../lib/billing/runtime.ts";
import { getListedSetup } from "../../lib/store/setups.ts";

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  const setup = await getListedSetup(getRuntime().pool, params.slug ?? "");
  if (!setup) return new Response("Not found\n", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return new Response(setup.script, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Script-SHA256": setup.sha256 },
  });
};
