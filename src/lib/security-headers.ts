/**
 * The headers every response carries, in one place so the app and the web server say the same thing.
 *
 * `deploy/Caddyfile.cubs` repeats these values for the prerendered pages the app never sees, and `scripts/test-security-headers.mjs`
 * fails if the two drift apart.
 *
 * **Why the script and style rules are loose.** The pages' own scripts are inline and the terminal library writes its own `<style>`
 * elements at run time with sizes in them, so hashes cannot name them (a trial with hashes was blocked 610 times in one visit).
 * What the policy does stop is everything that matters after a script gets in: nothing loads from another origin, nothing is
 * sent to another origin but the edge relay (`connect-src`, `img-src`, `form-action`), nothing embeds the site (`frame-ancestors`), and `<base>` cannot
 * be rewritten. A frame may hold a `blob:` address, which only the page itself can make: it is how the file pane draws a PDF in the
 * browser's own viewer. Tightening the script rule needs nonces, which needs the pages to be rendered on request.
 */
export const EDGE_ORIGINS = ["https://term.usecubs.com", "wss://term.usecubs.com"] as const;

export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  /* The edge relay (src/edge), where terminals and files are opened with a ticket, at `term.` (DNS added 15 Dec 2026).
     EDGE_ORIGINS lists the same hosts for the test. */
  `connect-src 'self' ${EDGE_ORIGINS.join(" ")}`,
  "object-src 'none'",
  /* blob: for PDFs drawn in the file pane; DexScreener for the chart embed on /token/ (18 Dec 2026). */
  "frame-src blob: https://dexscreener.com",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export const PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()";

/**
 * The app's Point page shows the site that runs on the person's own computer in a frame: a preview's address, which opens for
 * the computer's owner only (src/relay/preview.ts). No other page may frame one.
 */
export const APP_PATHS: ReadonlySet<string> = new Set(["/app", "/app/"]);
const previews = process.env.CUBS_PREVIEW_DOMAIN ?? "";
export const PREVIEW_FRAMES = `https://*.${/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(previews) ? previews : "preview.usecubs.com"}`;
export const APP_CONTENT_SECURITY_POLICY = CONTENT_SECURITY_POLICY.replace("frame-src blob:", `frame-src blob: ${PREVIEW_FRAMES}`);

/**
 * The page where a visitor's own browser compares our $CUBS figures with the chain (/check/) may also ask the chain's
 * public node, which every other page may not. It sends no cookie and no referrer there (src/lib/token/chain-check.ts).
 */
export const CHECK_PATHS: ReadonlySet<string> = new Set(["/check", "/check/"]);
export const CHAIN_NODE_ORIGIN = "https://rpc.mainnet.chain.robinhood.com";
export const CHECK_CONTENT_SECURITY_POLICY = CONTENT_SECURITY_POLICY.replace("connect-src 'self'", `connect-src 'self' ${CHAIN_NODE_ORIGIN}`);

/** Set on every response the app produces. HSTS is the web server's, because only it knows the connection was TLS. */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "Content-Security-Policy": CONTENT_SECURITY_POLICY,
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": PERMISSIONS_POLICY,
};

/** The same response with the headers added. A response from `Response.redirect` has immutable headers, so it is rebuilt. */
export function withSecurityHeaders(response: Response): Response {
  const apply = (target: Response) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      /* A response that chose its own Referrer-Policy keeps it: the sign-in routes send no-referrer because their address holds a token. */
      if (name === "Referrer-Policy" && target.headers.has(name)) continue;
      target.headers.set(name, value);
    }
    return target;
  };
  try {
    return apply(response);
  } catch {
    return apply(new Response(response.body, { status: response.status, statusText: response.statusText, headers: new Headers(response.headers) }));
  }
}
