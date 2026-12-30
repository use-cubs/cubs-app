/**
 * The Fork page: one press makes a second computer with everything on this one (src/lib/billing/fork.ts).
 *
 * The three steps are three requests, so each is ticked off when it has happened. The blocks that light up on the copy are a
 * picture and not a measurement, because nobody says how far the copying is: they slow down and wait for the answer.
 */
import { call, el, page, say } from "./wb-core.ts";

interface Relative { id: string | null; name: string; status: string; at: string }
interface Family { name: string; from: Relative | null; copies: Relative[] }
interface Copy { id: string; name: string }
type Step = "copy" | "start" | "settle";

/** How long the copy may take to answer after its start before we stop watching. The minute job on the server goes on. */
const ANSWER_WITHIN_MS = 60_000;
/** Copying takes about this long, which only sets the pace of the picture. */
const USUAL_MS = 18_000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const when = (at: string) => new Date(at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const WORDS: Record<string, string> = { running: "Running", paused: "Paused", setting_up: "Stopped", needs_attention: "Needs attention", deleted: "Deleted" };

export function wireFork(): void {
  page("fork", ({ root, id, note }) => {
    const api = `/api/machines/${id}/fork`;
    const at = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-fk-${name}]`)!;
    const form = at<HTMLFormElement>("form"), name = at<HTMLInputElement>("name"), go = at<HTMLButtonElement>("go"), status = at("status"), steps = at("steps"), ask = at("ask"), made = at("made"), open = at<HTMLAnchorElement>("open");
    const blocks = [...at("disk").children] as HTMLElement[];
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let busy = false, painting = 0, next = "";

    function paint(began: number): void {
      const order = blocks.map((block) => ({ block, by: Math.random() })).sort((a, b) => a.by - b.by).map(({ block }) => block);
      let shown = 0;
      const draw = () => {
        /* Fast at first, slower and slower, and never the last few. */
        const target = Math.floor(order.length * 0.94 * (1 - Math.exp((-2.2 * (Date.now() - began)) / USUAL_MS)));
        for (; shown < target; shown += 1) light(order[shown]!);
        painting = requestAnimationFrame(draw);
      };
      if (!calm) draw();
    }
    function light(block: HTMLElement): void {
      if (block.classList.contains("is-in")) return;
      block.classList.add("is-in");
      if (calm) return;
      block.classList.add("is-new");
      setTimeout(() => block.classList.remove("is-new"), 260);
    }
    const settlePicture = (whole: boolean) => {
      cancelAnimationFrame(painting);
      for (const block of blocks) {
        if (whole) light(block);
        else block.classList.remove("is-in", "is-new");
      }
    };

    function show(step: Step | null): void {
      const rows = [...steps.children] as HTMLElement[];
      const now = rows.findIndex((row) => row.dataset.fkStep === step);
      steps.hidden = false;
      for (const [n, row] of rows.entries()) {
        row.toggleAttribute("data-done", step === null || n < now);
        row.toggleAttribute("data-now", n === now);
        if (n === now) row.setAttribute("aria-current", "step");
        else row.removeAttribute("aria-current");
      }
    }
    const free = () => {
      busy = false;
      name.disabled = go.disabled = false;
    };

    function finish(copy: Copy, words: string, tone: "" | "bad" = ""): void {
      form.dataset.state = "done";
      open.href = `/app/?c=${copy.id}`;
      open.textContent = `Open ${copy.name}`;
      ask.hidden = true;
      made.hidden = false;
      say(status, words, tone);
      open.focus();
      busy = false;
      void family();
    }

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (busy) return;
      if (name.value.trim() === "") {
        say(status, "Give the copy a name.", "bad");
        return name.focus();
      }
      busy = true;
      name.disabled = go.disabled = true;
      note("");
      const began = Date.now();
      const clock = setInterval(() => say(status, `${Math.round((Date.now() - began) / 1000)} seconds. It usually takes about a minute, and you can go on working here.`), 1000);
      try {
        form.dataset.state = "copying";
        show("copy");
        paint(began);
        const copied = await call<{ computer: Copy }>(api, "POST", { name: name.value.trim() });
        if (!copied.ok) {
          clearInterval(clock);
          settlePicture(false);
          form.dataset.state = "ready";
          steps.hidden = true;
          say(status, copied.error.message, "bad");
          free();
          go.focus();
          /* A connection that broke says nothing about the copy, which the server goes on making. */
          return void family();
        }
        settlePicture(true);
        const copy = copied.data.computer, its = `/api/machines/${copy.id}`;
        form.dataset.state = "starting";
        show("start");
        const started = await call(`${its}/resume`, "POST");
        if (!started.ok) {
          clearInterval(clock);
          steps.hidden = true;
          return finish(copy, `${copy.name} is made, but it did not start. ${started.error.message}`, "bad");
        }
        show("settle");
        const until = Date.now() + ANSWER_WITHIN_MS;
        let ready = false;
        while (!ready && Date.now() < until) {
          ready = (await call(`${its}/fork`, "POST", { settle: true })).ok;
          if (!ready) await wait(1500);
        }
        clearInterval(clock);
        show(null);
        finish(copy, ready ? `${copy.name} is running, ${Math.round((Date.now() - began) / 1000)} seconds after you asked.` : `${copy.name} is made and still starting. Give it a moment.`);
      } finally {
        clearInterval(clock);
      }
    });
    at("again").addEventListener("click", () => {
      settlePicture(false);
      form.dataset.state = "ready";
      steps.hidden = made.hidden = true;
      ask.hidden = false;
      say(status, "");
      free();
      name.value = next;
      name.focus();
      name.select();
    });
    name.addEventListener("input", () => say(status, ""));

    async function family(): Promise<void> {
      const got = await call<Family>(api);
      if (!got.ok) return note(got.error.message, "bad");
      const { from, copies } = got.data;
      /* What someone typed stays as it is, and so does the name on the copy that was just made. */
      if (name.value === next && !busy && form.dataset.state !== "done") name.value = got.data.name;
      next = got.data.name;
      const row = (one: Relative, line: string) => {
        const title = el(one.id ? "a" : "span", "wb-row__name", one.name);
        if (title instanceof HTMLAnchorElement) title.href = `/app/?c=${one.id}`;
        const tag = el("span", "wb-tag", WORDS[one.status] ?? one.status);
        if (one.status === "running") tag.dataset.tone = "good";
        return el("div", "wb-row", el("span", "wb-row__main", title, el("span", "wb-row__sub", `${line} ${when(one.at)}`)), tag);
      };
      at("family").hidden = !from && copies.length === 0;
      at("family-title").textContent = from ? "Its family" : "Copies of this computer";
      at("copies").replaceChildren(...(from ? [row(from, "This computer was copied from it on")] : []), ...copies.map((copy) => row(copy, "Copied from this one on")));
    }

    return { load: () => void family() };
  });
}
