/**
 * The Live page: choose a terminal, see exactly what people would see, then let anyone with the link watch it. Also what
 * keeps the person aware of it: the terminal's header and the sidebar say when a terminal is live, and to how many.
 */
import { LiveView } from "./live-view.ts";
import { goTo } from "./shell.ts";
import { busy, button, call, copyRow, el, page, plural, say } from "./wb-core.ts";
import type { Step } from "../lib/workbench/live-screen.ts";

interface Live { id: string; path: string; computerId: string; terminal: string; title: string; views: number; startedAt: string; endsAt: string; watching: number }
interface Look { step: Step; covered: number; program: string }
interface Terminal { name: string; title: string }

const EVERY_MS = 20_000;
const until = (at: string) => new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

export function wireLive(): void {
  let terminals: Terminal[] = [], lives: Live[] = [], timer: ReturnType<typeof setTimeout> | undefined;
  let drawTerminals = (): void => {}, drawLives = (): void => {}, choose = (_name: string): void => {};
  const nameOf = (terminal: string) => terminals.find((one) => one.name === terminal)?.title ?? terminal;

  document.addEventListener("cubs:terminals", (event) => {
    terminals = (event as CustomEvent<{ terminals: Terminal[] }>).detail.terminals;
    drawTerminals();
  });

  page("live", ({ root, id, running, note }) => {
    const api = `/api/machines/${id}/live`;
    const at = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-lv-${name}]`)!;
    const form = at<HTMLFormElement>("form"), pick = at<HTMLSelectElement>("terminal"), title = at<HTMLInputElement>("title"), hours = at<HTMLSelectElement>("hours"), status = at("status"), none = at("none");
    const dialog = at<HTMLDialogElement>("dialog"), head = at("head"), text = at("text"), stage = at("stage"), dialogNote = at("note"), result = at("link"), go = at<HTMLButtonElement>("go"), see = form.querySelector<HTMLButtonElement>("[type=submit]")!;
    const view = new LiveView(stage);
    const tell = (words: string, tone: "" | "bad" = ""): void => { say(dialogNote, words, tone); dialogNote.hidden = words === ""; };

    drawTerminals = () => {
      const kept = pick.value;
      pick.replaceChildren(...terminals.map(({ name, title }) => Object.assign(el("option", "", title), { value: name })));
      if (terminals.some((one) => one.name === kept)) pick.value = kept;
      form.hidden = !running || terminals.length === 0;
      none.hidden = !running || terminals.length > 0;
    };
    choose = (name) => { pick.value = name; title.focus(); };

    drawLives = () => {
      at("now").hidden = lives.length === 0;
      at("list").replaceChildren(
        ...lives.map((live) => {
          const open = el("a", "wb-row__name", live.title);
          open.href = live.path;
          open.target = "_blank";
          open.rel = "noopener";
          const here = live.computerId === id;
          const stop = button("Stop", "wb-btn--small wb-btn--danger", async (self) => {
            const done = await busy(self, "Stopping…", () => call(`/api/live/${live.id}`, "DELETE"));
            if (!done.ok) note(done.error.message, "bad");
            await refresh();
          });
          stop.setAttribute("aria-label", `Stop ${live.title}`);
          return el("div", "wb-row",
            el("span", "wb-row__main", open, el("span", "wb-row__sub", [here ? nameOf(live.terminal) : "On another computer", `${live.watching} watching now`, `opened ${plural(live.views, "time")}`, `stops at ${until(live.endsAt)}`].join(" · "))),
            stop, copyRow(`${location.origin}${live.path}`));
        }),
      );
    };

    async function look(): Promise<void> {
      say(status, "");
      const got = await busy(see, "Looking…", () => call<Look>(api, "POST", { action: "look", terminal: pick.value }));
      if (!got.ok) return say(status, got.error.message, "bad");
      result.replaceChildren();
      go.hidden = false;
      head.textContent = "This is what people will see";
      text.hidden = stage.hidden = false;
      tell(got.data.covered > 0 ? `${plural(got.data.covered, "thing")} that looked private ${got.data.covered === 1 ? "is" : "are"} covered with dots right now.` : "");
      dialog.showModal();
      view.play([got.data.step]);
    }
    title.addEventListener("input", () => say(status, ""));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (title.value.trim() === "") { say(status, "Write what people will be watching.", "bad"); return title.focus(); }
      void look();
    });
    go.addEventListener("click", async () => {
      const got = await busy(go, "Starting…", () => call<{ path: string }>(api, "POST", { action: "start", terminal: pick.value, title: title.value, hours: Number(hours.value) }));
      if (!got.ok) return tell(got.error.message, "bad");
      const url = `${location.origin}${got.data.path}`;
      const open = el("a", "wb-btn wb-btn--small", "Open the page"), post = el("a", "wb-btn wb-btn--small", "Post on X");
      open.href = got.data.path;
      post.href = `https://x.com/intent/post?text=${encodeURIComponent(`${title.value.trim()}\n`)}&url=${encodeURIComponent(url)}`;
      open.target = post.target = "_blank";
      open.rel = post.rel = "noopener";
      go.hidden = text.hidden = stage.hidden = true;
      head.textContent = `${nameOf(pick.value)} is live`;
      tell("");
      result.replaceChildren(copyRow(url), el("div", "rc-share__acts", open, post));
      title.value = "";
      await refresh();
    });
    at("open").addEventListener("click", () => document.dispatchEvent(new CustomEvent("cubs:workspace", { detail: { act: "terminal" } })));

    drawTerminals();
    drawLives();
    return { load: () => void refresh() };
  });

  /** Asked for once when the app opens, then only while something is live. */
  async function refresh(): Promise<void> {
    clearTimeout(timer);
    const got = await call<{ lives: Live[] }>("/api/live");
    if (got.ok) {
      lives = got.data.lives;
      drawLives();
      const here = document.querySelector<HTMLElement>('[data-wb="live"]')?.dataset.id;
      document.dispatchEvent(new CustomEvent("cubs:live", { detail: Object.fromEntries(lives.filter((live) => live.computerId === here).map((live) => [live.terminal, live.watching])) }));
      for (const dot of document.querySelectorAll<HTMLElement>("[data-live-dot]")) dot.hidden = lives.length === 0;
    }
    if (lives.length > 0) timer = setTimeout(() => void refresh(), EVERY_MS);
  }

  /* "Go live" in a terminal's own menu, and the mark in its header. */
  document.addEventListener("cubs:ask-live", (event) => {
    goTo("live");
    choose((event as CustomEvent<{ name: string }>).detail.name);
  });
  if (document.querySelector('[data-wb="live"]')) void refresh();
}
