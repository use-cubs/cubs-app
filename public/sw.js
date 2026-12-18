/* Service worker for the installed app.
 *
 * Its job is small and honest: it makes the app installable and gives a clear
 * message when the network is gone. It does not cache pages or API answers, so
 * balances, machines and sign-in state are never served stale. */
const OFFLINE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#171717;color:#f2f2f2;font-family:system-ui,sans-serif;text-align:center"><div><h1 style="font-weight:500;font-size:1.5rem">You are offline</h1><p style="color:#adadad">Your computers keep running. Reconnect and reload to see them.</p></div></body>`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    fetch(event.request).catch(
      () => new Response(OFFLINE, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }),
    ),
  );
});
