/**
 * A game of The Den in its frame (src/components/DenStage.astro): on /den/ and on its own page.
 *
 * Its picture covers it until somebody presses play. On a computer with a real graphics card the newest game opens behind the
 * picture by itself and shows its title, so that the picture comes alive; it stands still while it is out of sight.
 */
import { copyText } from "./clipboard.ts";
import { withEngine } from "./den-engine.ts";
import { play, type Player } from "./made-frame.ts";

export interface Stage {
  /** Somebody has pressed play or clicked into it, so nothing may take it away. */
  busy(): boolean;
  close(): void;
}

/** Only where it costs nothing: a mouse, a large window, a graphics card of its own, and nobody who asked for less. */
function strong(): boolean {
  const is = (query: string): boolean => matchMedia(query).matches, { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (!is("(hover: hover) and (pointer: fine) and (min-width: 64rem)") || is("(prefers-reduced-motion: reduce)") || connection?.saveData) return false;
  const gl = document.createElement("canvas").getContext("webgl2", { powerPreference: "high-performance", failIfMajorPerformanceCaveat: true });
  if (!gl) return false;
  const named = gl.getExtension("WEBGL_debug_renderer_info"), card = String(gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return /RTX|GTX|Quadro|Radeon (RX|Pro)|Apple M\d|Arc.*[AB]\d{3}/i.test(card);
}

export function stage(figure: HTMLElement, { alive = false } = {}): Stage {
  const at = <T extends HTMLElement>(name: string): T => figure.querySelector<T>(`[data-ds-${name}]`)!;
  const view = at("view"), cover = at<HTMLButtonElement>("play"), label = at("label"), full = at<HTMLButtonElement>("full"), restart = at<HTMLButtonElement>("restart"), copy = at<HTMLButtonElement>("copy"), file = at<HTMLButtonElement>("file");
  const title = figure.dataset.title ?? "", link = `${location.origin}/den/${figure.dataset.ds}/`;
  let html: Promise<string> | null = null, player: Player | null = null, wanted = false, shown = false, counted = false, closed = false, away = false;
  const page = (): Promise<string> => {
    html ??= fetch(`/api/den/games/${figure.dataset.ds}`).then((response) => (response.ok ? response.text() : Promise.reject(new Error(String(response.status))))).then(withEngine);
    html.catch(() => { html = null; });
    return html;
  };
  const focus = (): void => view.querySelector("iframe")?.focus();
  /** Somebody plays it, which counts once for each time the page is opened. */
  const count = (): void => {
    if (counted || !wanted || !shown) return;
    counted = true;
    void fetch(`/api/den/games/${figure.dataset.ds}`, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" } }).catch(() => {});
  };

  const reveal = (): void => {
    if (shown || !player) return;
    shown = true;
    cover.classList.add("is-gone");
    setTimeout(() => { cover.hidden = true; }, 900);
    restart.hidden = false;
    if (away) player.rest(true);
    if (wanted) focus();
    count();
  };
  const open = async (): Promise<void> => {
    if (player) return;
    const code = await page();
    if (player || closed) return;
    player = play(view, code, title, undefined, reveal);
    /* A game that is slow to build shows its own progress after a while. The first games say nothing when they are ready. */
    setTimeout(reveal, figure.dataset.is3d === undefined ? 0 : 12_000);
  };

  cover.addEventListener("click", async () => {
    wanted = true;
    label.textContent = "Opening…";
    if (matchMedia("(pointer: coarse)").matches && !document.fullscreenElement) whole(true);
    try {
      await open();
      if (shown) focus();
    } catch {
      wanted = false;
      whole(false);
      label.textContent = "It could not be opened. Press to try again.";
    }
  });
  restart.addEventListener("click", () => { player?.restart(); focus(); });
  copy.addEventListener("click", async () => {
    copy.textContent = await copyText(link).then(() => "Copied", () => "Copy it from the address bar");
    setTimeout(() => (copy.textContent = "Copy link"), 2000);
  });
  file.addEventListener("click", async () => {
    const code = await page().catch(() => null);
    if (code === null) { file.textContent = "Try again"; return; }
    const save = document.createElement("a"), address = URL.createObjectURL(new Blob([code], { type: "text/html" }));
    save.href = address;
    save.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "game"}.html`;
    save.click();
    setTimeout(() => URL.revokeObjectURL(address), 10_000);
  });

  /* A phone may have no full screen for anything but a film, so there the frame covers the page instead. */
  const whole = (on: boolean): void => {
    figure.classList.toggle("is-full", on);
    document.documentElement.style.overflow = on ? "hidden" : "";
    full.textContent = on ? "Exit full screen" : "Full screen";
  };
  full.addEventListener("click", () => {
    if (document.fullscreenElement) return void document.exitFullscreen();
    if (document.fullscreenEnabled && !figure.classList.contains("is-full")) return void figure.requestFullscreen().then(focus, () => whole(true));
    whole(!figure.classList.contains("is-full"));
  });
  const gone = new AbortController(), { signal } = gone;
  document.addEventListener("fullscreenchange", () => whole(document.fullscreenElement === figure), { signal });
  addEventListener("keydown", (event) => { if (event.key === "Escape" && figure.classList.contains("is-full")) whole(false); }, { signal });
  /* A click into the frame is heard here only as the window losing its focus to it. */
  addEventListener("blur", () => { if (view.querySelector("iframe") && document.activeElement === view.querySelector("iframe")) { wanted = true; count(); } }, { signal });
  const seen = new IntersectionObserver((entries) => { away = !entries.at(-1)!.isIntersecting; player?.rest(away); }, { threshold: 0.12 });
  seen.observe(figure);

  if (alive && figure.dataset.is3d !== undefined && strong()) (window.requestIdleCallback ?? setTimeout)(() => void open().catch(() => {}), { timeout: 2500 });
  return {
    busy: () => wanted,
    close() {
      closed = true;
      gone.abort();
      seen.disconnect();
      player?.close();
      player = null;
    },
  };
}
