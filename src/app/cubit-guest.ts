/** The public page of a Cubit: a stranger talks to it. What is said stays in this tab; its owner sees the questions on their computer. */
import { bodyWords, cubitShapes, type Bit } from "./cubit-body.ts";
import { ask, follow, growing } from "./cubit-talk.ts";
import { call, el } from "./wb-core.ts";

interface Glimpse { name: string; on: boolean; lessons: number; heart: number }

export function wireGuest(): void {
  const root = document.querySelector<HTMLElement>("[data-cg]");
  if (!root) return;
  const at = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-cg-${name}]`)!;
  const path = `/api/cubit/${root.dataset.cg}`, name = root.dataset.name!, figure = root.querySelector<SVGSVGElement>("[data-cg-body]")!;
  const log = at("log"), form = at<HTMLFormElement>("say"), field = at<HTMLTextAreaElement>("text"), send = at<HTMLButtonElement>("send"), status = at("status"), now = at("now"), lamp = at("lamp");
  const toEnd = follow(log), fit = growing(field, form), said: { role: "user" | "assistant"; text: string }[] = [];
  let speaking: AbortController | null = null, drawn = "";

  const tell = (text: string, is: "on" | "off"): void => { now.textContent = text; lamp.dataset.is = is; figure.dataset.doing = speaking ? "talking" : is === "on" ? "" : "asleep"; };
  async function look(): Promise<void> {
    const got = await call<Glimpse>(path);
    if (!got.ok) return tell(got.error.message, "off");
    const { on, lessons, heart } = got.data, key = `${lessons} ${heart}`;
    if (on && key !== drawn) {
      drawn = key;
      const all = Math.min(lessons, 400), bits: Bit[] = Array.from({ length: all }, (_, i) => (i < heart ? "heart" : "note"));
      figure.innerHTML = cubitShapes(bits);
      figure.setAttribute("aria-label", bodyWords(name, bits.map((bit) => ({ by: bit === "heart" ? "heart" : "notebook" }))));
      figure.querySelectorAll<SVGGElement>(".qb:not([data-is='free'])").forEach((bit, i) => { bit.style.animationDelay = `${Math.min(i * 35, 900)}ms`; bit.dataset.new = ""; bit.addEventListener("animationend", () => { delete bit.dataset.new; bit.style.animationDelay = ""; }, { once: true }); });
    }
    tell(on ? "Here" : `${name} is asleep. Its computer is switched off, so come back later`, on ? "on" : "off");
  }

  const add = (className: string, text: string): HTMLParagraphElement => { const line = el("p", className, text); line.translate = false; log.append(line); return line; };
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (speaking) return speaking.abort();
    const text = field.value.trim();
    if (text === "") return;
    status.textContent = "";
    const mine = add("cg-me", text), line = add("cg-it", ""), stop = (speaking = new AbortController());
    let woke = false;
    line.dataset.wait = "";
    field.value = "";
    fit();
    send.textContent = "Stop";
    log.scrollTop = log.scrollHeight;
    tell("Thinking", "on");
    const got = await ask(path, { messages: [...said, { role: "user", text }].slice(-8) }, {
      word(word) { if (woke) { line.textContent = ""; woke = false; } line.textContent += word; toEnd(); },
      waking() { woke = true; line.textContent = "Waking up… "; },
    }, stop.signal);
    speaking = null;
    delete line.dataset.wait;
    send.textContent = "Send";
    const answer = woke ? "" : line.textContent!.trim();
    if (answer === "") { line.remove(); mine.remove(); field.value = text; fit(); }
    else { line.textContent = answer; said.push({ role: "user", text }, { role: "assistant", text: answer }); toEnd(); }
    if (!got.ok) status.textContent = got.message;
    tell("Here", "on");
    if (!got.ok) void look();
    field.focus({ preventScroll: true });
  });
  void look();
}
