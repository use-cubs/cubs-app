/**
 * Showing a page made with Make (src/lib/workbench/make.ts): in the app before it goes online, and on /made/<id>/.
 *
 * The page is a stranger's, so it runs in a frame with an origin of its own: no cookies, no storage, nothing of this site. Its
 * first line is a policy that lets it load nothing and send nothing, and the policy of the page around it (frame-src in
 * security-headers.ts) keeps it from going to another address. All it can do is draw, make sound, and talk to this file, which
 * believes three kinds of message: something went wrong, here is a picture, and a game of The Den (engine/) is on the screen.
 */
const POLICY = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'";

/**
 * Runs in the frame before the page does. A page written for a tab expects a few things the frame does not have: storage,
 * which here lasts until the page is closed, and links, which would replace the page with an error.
 */
const INSIDE = `(() => {
  const ABOVE = null; /* lines above the page's script, when it has just one */
  const tell = (kind, data) => parent.postMessage({ cubs: kind, data }, "*");
  const store = () => { const kept = new Map(); return { getItem: (k) => kept.get(String(k)) ?? null, setItem: (k, v) => void kept.set(String(k), String(v)), removeItem: (k) => void kept.delete(String(k)), clear: () => kept.clear(), key: (i) => [...kept.keys()][i] ?? null, get length() { return kept.size; } }; };
  for (const name of ["localStorage", "sessionStorage"]) Object.defineProperty(window, name, { value: store(), configurable: true });
  let told = 0;
  const wrong = (text) => { if (told++ < 3) tell("error", String(text).slice(0, 300)); };
  addEventListener("error", (e) => { if (e.message) wrong(e.message + (ABOVE !== null && e.lineno ? " (line " + (ABOVE + e.lineno) + ")" : "")); });
  addEventListener("unhandledrejection", (e) => wrong(e.reason?.message ?? e.reason));
  /* Most games cancel a press, and the browser then leaves the keys with the page around this one, where Space scrolls. */
  const keys = window.focus.bind(window);
  addEventListener("pointerdown", () => keys(), true);
  addEventListener("click", (e) => {
    const link = e.target instanceof Element ? e.target.closest("a[href], area[href]") : null;
    if (!link) return;
    const to = link.getAttribute("href");
    if (/^javascript:/i.test(to)) return;
    e.preventDefault();
    if (to.startsWith("#")) (to === "#" ? document.documentElement : document.getElementById(decodeURIComponent(to.slice(1))))?.scrollIntoView({ behavior: "smooth" });
  }, true);
  const context = HTMLCanvasElement.prototype.getContext;
  /* Kept for the picture below. A game of The Den has a picture already, and keeping each frame would slow it down. */
  HTMLCanvasElement.prototype.getContext = function (kind, options) { return context.call(this, kind, /webgl/.test(kind) && !document.querySelector("script[data-engine]") ? { ...options, preserveDrawingBuffer: true } : options); };
  const picture = async () => {
    const w = innerWidth, h = innerHeight, out = document.createElement("canvas"), pen = out.getContext("2d");
    const scale = Math.min(2, 1200 / w);
    out.width = Math.round(w * scale); out.height = Math.round(h * scale);
    pen.scale(scale, scale);
    const back = [document.body, document.documentElement].map((n) => getComputedStyle(n).backgroundColor).find((c) => c && c !== "rgba(0, 0, 0, 0)");
    pen.fillStyle = back ?? "#fff"; pen.fillRect(0, 0, w, h);
    const area = (r) => r.width * r.height / (w * h);
    const drawn = [...document.querySelectorAll("canvas")].map((c) => [c, c.getBoundingClientRect()]).filter(([c, r]) => c.width && c.height && area(r) > 0.3);
    /* The words and buttons, as an image. Over a canvas, whatever fills the screen loses its background, or it would hide the canvas. */
    const page = async (over) => {
      const copy = document.documentElement.cloneNode(true), all = (n) => [n, ...n.querySelectorAll("*")], twins = all(copy);
      if (over) all(document.documentElement).forEach((n, i) => { if (n.tagName === "CANVAS" || area(n.getBoundingClientRect()) > 0.6) for (const k of ["background", "backdrop-filter"]) twins[i].style?.setProperty(k, "none", "important"); });
      for (const n of copy.querySelectorAll("script, noscript, iframe, meta")) n.remove();
      const still = document.createElement("style");
      still.textContent = "*,*::before,*::after{animation-delay:-20s!important;animation-play-state:paused!important;transition:none!important}";
      copy.querySelector("head")?.append(still);
      const image = new Image();
      image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '"><foreignObject width="100%" height="100%">' + new XMLSerializer().serializeToString(copy) + "</foreignObject></svg>");
      await image.decode();
      pen.drawImage(image, 0, 0, w, h);
    };
    for (const [c, r] of drawn) pen.drawImage(c, r.x, r.y, r.width, r.height);
    if (drawn.length) await page(true).catch(() => {}); else await page(false);
    return out.toDataURL("image/jpeg", 0.92);
  };
  addEventListener("message", (e) => {
    if (e.source !== parent) return;
    if (e.data === "cubs:picture") picture().then((data) => tell("picture", data), () => tell("picture", null));
    if (e.data === "cubs:rest" || e.data === "cubs:go") dispatchEvent(new CustomEvent("kit:rest", { detail: e.data === "cubs:rest" }));
  });
  addEventListener("kit:ready", () => tell("ready"));
})();`;

const attribute = (text: string): string => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;");

/**
 * The document of the frame. A browser may start a frame before telling it how large it is, and it does not say so later: a game
 * that measures the window once, as most do, would then stay blank. So the page is written into the frame when there is a size.
 */
export const framed = (html: string): string => {
  /* In a page that is written, the browser counts lines from the start of each script. */
  const scripts = [...html.matchAll(/<script\b[^>]*>/gi)];
  const above = scripts.length === 1 ? html.slice(0, scripts[0].index + scripts[0][0].length).split("\n").length - 1 : null;
  const head = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><script>${INSIDE.replace("ABOVE = null", `ABOVE = ${above}`)}</script>`;
  const page = JSON.stringify(head + html).replaceAll("<", "\\u003c");
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${attribute(POLICY)}"><script>
(function start() { if (!innerWidth || !innerHeight) return void setTimeout(start, 20); document.open(); document.write(${page}); document.close(); })();
</script>`;
};

export interface Player {
  /** From the beginning, as if just opened. */
  restart(): void;
  /** What it shows right now, as a JPEG data address. Null when that cannot be drawn. */
  picture(): Promise<string | null>;
  /** Give it the keys as soon as it can take them. Focus that is given while the frame still loads is lost. */
  focus(): void;
  /** Stand still while nobody can see it. Only a game of The Den knows how. */
  rest(on: boolean): void;
  /** Take it away, so nothing keeps running or making sound. */
  close(): void;
}

export function play(box: HTMLElement, html: string, title: string, onError: (text: string) => void = () => {}, onReady: () => void = () => {}): Player {
  let frame: HTMLIFrameElement | null = null;
  let waiting: ((data: string | null) => void) | null = null;
  let loaded = false, wanted = false;

  const heard = (event: MessageEvent): void => {
    if (!frame || event.source !== frame.contentWindow) return;
    const { cubs, data } = (event.data ?? {}) as { cubs?: unknown; data?: unknown };
    if (cubs === "error" && typeof data === "string") onError(data.slice(0, 300));
    if (cubs === "ready") onReady();
    if (cubs === "picture") { waiting?.(typeof data === "string" && data.startsWith("data:image/jpeg;base64,") ? data : null); waiting = null; }
  };
  const focus = (): void => {
    wanted = !loaded;
    if (loaded) frame?.focus({ preventScroll: true });
  };
  const open = (): void => {
    frame?.remove();
    loaded = false;
    frame = document.createElement("iframe");
    frame.addEventListener("load", () => { loaded = true; if (wanted) focus(); }, { once: true });
    frame.setAttribute("sandbox", "allow-scripts allow-pointer-lock");
    frame.allow = "autoplay; fullscreen; gamepad";
    frame.title = title;
    frame.srcdoc = framed(html);
    /* Arrow keys and space go to the page, not to the one around it, once it is pressed or tabbed into. */
    box.append(frame);
  };
  addEventListener("message", heard);
  open();
  return {
    restart: open,
    focus,
    picture: () =>
      new Promise((resolve) => {
        waiting?.(null);
        waiting = resolve;
        frame?.contentWindow?.postMessage("cubs:picture", "*");
        setTimeout(() => { if (waiting === resolve) { waiting = null; resolve(null); } }, 4000);
      }),
    rest: (on) => frame?.contentWindow?.postMessage(on ? "cubs:rest" : "cubs:go", "*"),
    close() {
      removeEventListener("message", heard);
      frame?.remove();
      frame = null;
    },
  };
}
