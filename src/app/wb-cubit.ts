/**
 * The Cubit page: talk to your own AI, tell it what is right, and see what it has learned (src/lib/workbench/cubit.ts).
 *
 * Everything it knows is on the computer. This page asks how it is every few seconds, only while it is on screen; asking does not wake it.
 */
import type { CubitState, Lesson, pageRow } from "../lib/workbench/cubit.ts";
import { bitsOf, bodyWords, cubitShapes, sideFor, type Bit } from "./cubit-body.ts";
import { ask, follow, growing } from "./cubit-talk.ts";
import { ago, busy, button, call, copyRow, el, page, plural, say, size } from "./wb-core.ts";

type Row = ReturnType<typeof pageRow>;
interface Now { row: Row | null; state: CubitState | null }
type Idea = { ask: string; say: string };

const SVG = "http://www.w3.org/2000/svg";
/** One small block, for a line of a list. */
function bit(is: Bit): SVGSVGElement {
  const node = document.createElementNS(SVG, "svg");
  node.setAttribute("viewBox", "-100 -100 200 200");
  node.setAttribute("class", "cubit cb-bit");
  node.setAttribute("aria-hidden", "true");
  node.innerHTML = cubitShapes([is], 1).replace(/--line:[\d.]+/, "--line:12");
  return node;
}
const day = (at: number) => new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
/** Press twice for what cannot be taken back. */
function twice(node: HTMLButtonElement, sure: string, run: () => void): void {
  const before = node.textContent;
  node.addEventListener("click", () => {
    if (node.dataset.sure === "1") { delete node.dataset.sure; node.textContent = before; return run(); }
    node.dataset.sure = "1";
    node.textContent = sure;
    setTimeout(() => { if (node.dataset.sure) { delete node.dataset.sure; node.textContent = before; } }, 4000);
  });
}
const link = (label: string, run: (self: HTMLButtonElement) => void): HTMLButtonElement => { const node = el("button", "cb-link", label); node.type = "button"; node.addEventListener("click", () => run(node)); return node; };

export function wireCubit(): void {
  page("cubit", ({ root, id, running, note }) => {
    const at = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-cb-${name}]`)!;
    const path = `/api/machines/${id}/cubit`, tabs = at("tabs"), born = at<HTMLFormElement>("new"), figure = root.querySelector<SVGSVGElement>("[data-cb-body]")!;
    const log = at("log"), form = at<HTMLFormElement>("say"), field = at<HTMLTextAreaElement>("text"), send = at<HTMLButtonElement>("send"), talkStatus = at("talk-status"), clear = at<HTMLButtonElement>("clear");
    const teach = at<HTMLFormElement>("teach"), read = at<HTMLFormElement>("read"), ideas = at("ideas"), take = at<HTMLButtonElement>("take"), list = at("list");
    const visit = at<HTMLFormElement>("page"), self = at<HTMLFormElement>("self"), practise = at<HTMLButtonElement>("practise"), again = at<HTMLButtonElement>("again");
    const input = (of: HTMLFormElement, name: string) => of.elements.namedItem(name) as HTMLInputElement;
    const toEnd = follow(log), fit = growing(field, form);

    let row: Row | null = null, state: CubitState | null = null, timer = 0, loaded = false, filled = "", drawnList = "", drawnAsked = "", drawnVersions = "";
    let bits: Bit[] = [], side = 0, speaking: AbortController | null = null, turn = 0;

    /* ── how it is ───────────────────────────────────────────────────── */
    async function load(): Promise<void> {
      clearTimeout(timer);
      const mine = (turn += 1), got = await call<Now>(path);
      if (mine !== turn) return;
      if (got.ok) { loaded = true; show(got.data); }
      else if (!loaded || running) note(got.error.message, "bad");
      const soon = state?.setup || state?.practice || (state && !state.met);
      if (row || !got.ok) timer = window.setTimeout(() => { if (!root.hidden && !document.hidden) void load(); }, soon ? 2000 : 7000);
    }
    document.addEventListener("visibilitychange", () => { if (!document.hidden && !root.hidden && loaded) void load(); });
    /** One thing asked of it. What comes back is how it is afterwards. */
    async function tell(body: object): Promise<{ ok: true; ideas?: Idea[] } | { ok: false; message: string }> {
      turn += 1;
      const got = await call<Now & { ideas?: Idea[] }>(path, "POST", body);
      if (!got.ok) return { ok: false, message: got.error.message };
      show({ row: got.data.row, state: got.data.state === undefined ? state : got.data.state });
      clearTimeout(timer);
      timer = window.setTimeout(() => void load(), 1500);
      return { ok: true, ideas: got.data.ideas };
    }

    function show(now: Now): void {
      const first = state === null;
      row = now.row;
      state = now.state;
      born.hidden = row !== null;
      tabs.hidden = row === null;
      at("title").textContent = row?.name ?? "Cubit";
      at("sub").textContent = row ? "Your own AI, on your own computer." : "Your own AI. It lives on this computer, and it learns what you teach it.";
      for (const pane of root.querySelectorAll<HTMLElement>("[data-cb-pane]")) pane.hidden = row === null || pane.dataset.cbPane !== tab;
      if (!row) return note(running ? "" : "This computer is switched off. Start it, then switch your Cubit on.");
      note(row.hidden ? "We closed the page of this Cubit. Write to us if you think that was a mistake." : state ? "" : "This computer is switched off. Start it, and your Cubit is back with everything it knows.");
      drawSide();
      if (!state) return;
      if (first) { drawTalk(); fit(); }
      drawLessons();
      drawVersions();
      drawVisitors();
      drawSettings();
    }

    function drawSide(): void {
      const lessons = state?.lessons ?? [], next = bitsOf(lessons, state?.practice?.ids), grown = sideFor(next.length);
      if (grown !== side) { figure.innerHTML = cubitShapes(next); side = grown; }
      else next.forEach((is, i) => {
        const node = figure.querySelector<SVGGElement>(`[data-at="${i}"]`)!;
        if (node.dataset.is === is) return;
        if (node.dataset.is === "free") { node.dataset.new = ""; node.addEventListener("animationend", () => delete node.dataset.new, { once: true }); }
        if (is === "heart" && node.dataset.is !== "free") { node.dataset.lit = ""; setTimeout(() => delete node.dataset.lit, 1500); }
        node.dataset.is = is;
      });
      if (bits.length > next.length) for (let i = next.length; i < bits.length; i += 1) { const node = figure.querySelector<SVGGElement>(`[data-at="${i}"]`); if (node) node.dataset.is = "free"; }
      bits = next;
      figure.setAttribute("aria-label", bodyWords(row?.name ?? "Your Cubit", lessons));
      const heart = lessons.filter((lesson) => lesson.by === "heart").length;
      at("count").textContent = lessons.length === 0 ? "No lessons yet" : heart === 0 ? `${plural(lessons.length, "lesson")} in its notebook` : `${plural(lessons.length, "lesson")}, ${heart === lessons.length ? "all" : heart} by heart`;

      const now = at("now"), lamp = at("lamp"), bar = at("bar"), p = state?.practice, tell = (text: string, is: string, part: number | null = null) => {
        now.textContent = text;
        lamp.dataset.is = is;
        bar.hidden = part === null;
        bar.querySelector("i")!.style.width = `${Math.round((part ?? 0) * 100)}%`;
      };
      /* A shared computer that did a lot is held back until it has saved up again. Whoever waits then should know why. */
      const slow = state?.slow === true ? ". It is slow for now: this computer has used up its spare strength, and saves up more while it is quiet" : "";
      if (!state) tell("Switched off", "off");
      else if (state.setup) tell(state.setup.step === "downloading" ? "Fetching its model" : "Reading its model from the disk", "busy", state.setup.done);
      else if (state.trouble && !p && !state.awake) tell(state.trouble.message, "bad");
      else if (speaking) tell("Talking", "busy");
      else if (p) tell(`${p.doing === "practising" ? `Practising ${plural(p.ids.length, "lesson")}` : p.doing === "being asked" ? "Being tested on what it practised" : "Getting ready to practise"}${p.pace === "rest" ? ". It is resting for a moment, so that the computer stays quick" : slow}`, "busy", p.steps > 0 ? Math.max(0.02, p.step / p.steps) : 0.02);
      else if (!state.awake) tell(state.waiting > 0 && state.self.practise ? `Asleep. It practises ${plural(state.waiting, "lesson")} when this computer is quiet` : "Asleep. Say something and it wakes up", "off");
      else if (state.waiting > 0) tell(state.self.practise ? `Awake. ${plural(state.waiting, "lesson")} to learn by heart, as soon as it is quiet` : `Awake. ${plural(state.waiting, "lesson")} to learn by heart${slow}`, "on");
      else tell(`Awake${slow}`, "on");
      practise.hidden = !state || (!p && state.waiting === 0) || Boolean(state.setup) || p?.pace === "full" || p?.soon === true;
      practise.textContent = p ? "Carry on now" : "Practise now";
      again.hidden = !state?.trouble || Boolean(p) || state.awake;
      figure.dataset.doing = speaking ? "talking" : !state || (!state.awake && !state.setup) ? "asleep" : "";
      badge("lessons", lessons.length);
      badge("visitors", row?.open ? (state?.asked.length ?? 0) : 0);
    }
    const badge = (name: string, n: number): void => { const node = tabs.querySelector<HTMLElement>(`[data-cb-badge="${name}"]`)!; node.hidden = n === 0; node.textContent = String(n); };
    practise.addEventListener("click", async () => {
      say(at("side-status"), "");
      const got = await busy(practise, "Starting…", () => tell({ action: "practise", now: true }));
      if (!got.ok) say(at("side-status"), got.message, "bad");
    });
    again.addEventListener("click", () => void busy(again, "Trying…", () => tell({ action: "wake" })));

    /* ── tabs ────────────────────────────────────────────────────────── */
    let tab = "talk";
    const all = [...tabs.querySelectorAll<HTMLButtonElement>("[data-cb-tab]")];
    function open(name: string): void {
      tab = name;
      for (const one of all) { const on = one.dataset.cbTab === name; one.setAttribute("aria-selected", String(on)); one.tabIndex = on ? 0 : -1; }
      for (const pane of root.querySelectorAll<HTMLElement>("[data-cb-pane]")) pane.hidden = pane.dataset.cbPane !== name;
      if (name === "talk") toEnd();
    }
    all.forEach((one, i) => {
      one.addEventListener("click", () => open(one.dataset.cbTab!));
      one.addEventListener("keydown", (event) => {
        const to = event.key === "ArrowRight" ? all[(i + 1) % all.length] : event.key === "ArrowLeft" ? all[(i + all.length - 1) % all.length] : null;
        if (to) { event.preventDefault(); open(to.dataset.cbTab!); to.focus(); }
      });
    });

    /* ── a new one ───────────────────────────────────────────────────── */
    born.addEventListener("submit", async (event) => {
      event.preventDefault();
      const status = at("new-status"), name = input(born, "name").value.trim();
      if (name === "") { say(status, "Give it a name first.", "bad"); return input(born, "name").focus(); }
      if (!running) return say(status, "This computer is switched off. Press Start first.", "bad");
      say(status, "");
      const got = await busy(at<HTMLButtonElement>("start"), "Switching it on…", () => tell({ action: "start", name, nature: input(born, "nature").value }));
      if (!got.ok) return say(status, got.message, "bad");
      born.reset();
      open("talk");
      field.focus({ preventScroll: true });
    });

    /* ── talking ─────────────────────────────────────────────────────── */
    const history = (): { role: "user" | "assistant"; text: string }[] => [...log.querySelectorAll<HTMLElement>("[data-role]")].map((node) => ({ role: node.dataset.role as "user", text: node.dataset.text! }));
    function add(role: "user" | "assistant", text: string): HTMLElement {
      log.querySelector(".cb-hello")?.remove();
      const node = el("div", `cb-msg cb-msg--${role === "user" ? "me" : "it"}`, role === "user" ? text : el("p", "", text));
      if (text !== "") { node.dataset.role = role; node.dataset.text = text; }
      if (role === "assistant" && text !== "") node.append(correct(node));
      log.append(node);
      clear.hidden = false;
      return node;
    }
    /** Under an answer: what to do when it is wrong. */
    function correct(node: HTMLElement): HTMLElement {
      const question = [...log.querySelectorAll<HTMLElement>("[data-role='user']")].at(-1)?.dataset.text ?? "";
      return link("Teach it", (opener) => {
        opener.hidden = true;
        const box = fix({ ask: question, say: node.dataset.text! }, "Teach it", () => { box.remove(); opener.replaceWith(el("p", "cb-learnt", "Noted. It knows this from now on.")); toEnd(); }, () => { box.remove(); opener.hidden = false; });
        node.append(box);
        toEnd();
        box.querySelector("textarea")!.select();
      });
    }
    /** Two fields for a lesson. */
    function fix(lesson: { id?: number; ask: string; say: string }, label: string, done: () => void, cancel: () => void): HTMLFormElement {
      const box = el("form", "cb-fix"), question = el("input"), answer = el("textarea"), status = el("p", "wb-status"), go = el("button", "wb-btn wb-btn--main wb-btn--small", label), stop = button("Cancel", "wb-btn--small", cancel);
      question.value = lesson.ask.slice(0, 300);
      question.maxLength = 300;
      answer.value = lesson.say.slice(0, 600);
      answer.maxLength = 600;
      answer.rows = 3;
      go.type = "submit";
      box.noValidate = true;
      box.append(el("label", "wb-field", el("span", "", "When somebody asks"), question), el("label", "wb-field", el("span", "", "The right answer is"), answer), status, el("div", "wb-card__row", go, stop));
      box.addEventListener("submit", async (event) => {
        event.preventDefault();
        say(status, "");
        const got = await busy(go, "Writing it down…", () => tell({ action: "teach", id: lesson.id, ask: question.value, say: answer.value }));
        if (!got.ok) return say(status, got.message, "bad");
        done();
      });
      return box;
    }
    function drawTalk(): void {
      log.replaceChildren();
      for (const message of state!.talk) add(message.role, message.text);
      clear.hidden = state!.talk.length === 0;
      if (state!.talk.length === 0) log.append(el("p", "cb-hello", el("b", "", `Say hello to ${row!.name}`), "It knows a little about the world and nothing about you yet. Ask it something about your day, your work or your people, and tell it the right answer."));
      field.placeholder = `Write to ${row!.name}`;
      toEnd();
    }
    /* It wakes up while the question is being written. */
    field.addEventListener("focus", () => { if (state && !state.awake && !state.setup && !speaking) void tell({ action: "wake" }); });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (speaking) return speaking.abort();
      const text = field.value.trim();
      if (text === "") return;
      if (!state) return say(talkStatus, "This computer is switched off. Start it first.", "bad");
      say(talkStatus, "");
      add("user", text);
      field.value = "";
      fit();
      const messages = history(), node = add("assistant", ""), line = node.querySelector("p")!, mine = (speaking = new AbortController());
      node.dataset.wait = "";
      send.textContent = "Stop";
      log.scrollTop = log.scrollHeight;
      drawSide();
      const got = await ask(path, { action: "talk", messages }, {
        word(word) { if (node.dataset.woke) { line.textContent = ""; delete node.dataset.woke; } line.textContent += word; toEnd(); },
        waking() { node.dataset.woke = "1"; line.textContent = "Waking up… "; },
      }, mine.signal);
      delete node.dataset.wait;
      const said = node.dataset.woke ? "" : line.textContent!.trim();
      speaking = null;
      send.textContent = "Send";
      if (said === "") node.remove();
      else { line.textContent = said; node.dataset.role = "assistant"; node.dataset.text = said; node.append(correct(node)); toEnd(); }
      if (!got.ok) { say(talkStatus, got.message, "bad"); if (said === "") { field.value = text; fit(); log.querySelector<HTMLElement>("[data-role='user']:last-child")?.remove(); } }
      void load();
    });
    clear.addEventListener("click", async () => {
      speaking?.abort();
      const got = await tell({ action: "clear", what: "talk" });
      if (!got.ok) return say(talkStatus, got.message, "bad");
      drawTalk();
      field.focus();
    });

    /* ── lessons ─────────────────────────────────────────────────────── */
    teach.addEventListener("submit", async (event) => {
      event.preventDefault();
      const status = at("teach-status");
      say(status, "");
      const got = await busy(at<HTMLButtonElement>("teach-go"), "Writing it down…", () => tell({ action: "teach", ask: input(teach, "ask").value, say: input(teach, "say").value }));
      if (!got.ok) return say(status, got.message, "bad");
      teach.reset();
      say(status, "Noted. It knows this from now on.");
      input(teach, "ask").focus();
    });
    read.addEventListener("submit", async (event) => {
      event.preventDefault();
      const status = at("read-status");
      say(status, "Reading it. This can take a minute or two.");
      const got = await busy(at<HTMLButtonElement>("read-go"), "Reading…", () => tell({ action: "ideas", text: input(read, "text").value }));
      if (!got.ok) return say(status, got.message, "bad");
      const found = got.ideas ?? [];
      say(status, found.length === 0 ? "It found nothing in there that it could learn. Try a text with facts in it." : `${plural(found.length, "lesson")} found. Look them over: it can get things wrong.`, found.length === 0 ? "bad" : "");
      ideas.hidden = take.hidden = found.length === 0;
      ideas.replaceChildren(...found.map((one) => {
        const tick = el("input");
        tick.type = "checkbox";
        tick.checked = true;
        const item = el("li", "", el("label", "wb-switch", tick, el("span", "", el("b", "", one.ask), one.say)));
        item.dataset.ask = one.ask;
        item.dataset.say = one.say;
        return item;
      }));
    });
    take.addEventListener("click", async () => {
      const chosen = [...ideas.querySelectorAll("li")].filter((item) => item.querySelector("input")!.checked), status = at("read-status");
      await busy(take, "Teaching it…", async () => {
        for (const item of chosen) {
          const got = await tell({ action: "teach", ask: item.dataset.ask, say: item.dataset.say });
          if (!got.ok) return say(status, got.message, "bad");
          item.remove();
        }
        ideas.replaceChildren();
        ideas.hidden = take.hidden = true;
        read.reset();
        say(status, chosen.length === 0 ? "" : `It knows ${chosen.length === 1 ? "this" : `these ${chosen.length}`} from now on.`);
      });
    });

    const learning = (lesson: Lesson): boolean => state!.practice?.ids.includes(lesson.id) ?? false;
    function how(lesson: Lesson): string {
      if (learning(lesson)) return "Being practised now";
      if (lesson.by === "heart") return `Known by heart${lesson.exam ? `. Asked “${lesson.exam.question}”, it said “${lesson.exam.answer}”` : ""}`;
      const where = lesson.out ? "Looked up when a question is about it" : "In its notebook";
      if (!lesson.exam) return where;
      return `${where}. ${lesson.tries >= 4 ? "It did not get this by heart, so it stays there" : "It practised this and needs another go"}. Without the notebook it said “${lesson.exam.answer}”`;
    }
    function drawLessons(): void {
      const lessons = state!.lessons;
      at("none").hidden = lessons.length > 0;
      at("room").textContent = lessons.length === 0 ? "" : `Outlined blocks are in its notebook, solid ones it knows by heart. The notebook is ${state!.notebook}% full.`;
      const key = JSON.stringify([lessons, state!.practice?.ids]);
      if (key === drawnList || list.querySelector(".cb-fix")) return;
      drawnList = key;
      list.replaceChildren(...[...lessons].reverse().map((lesson) => {
        const item = el("li"), forget = link("Forget", () => {});
        twice(forget, "Press again to forget", async () => {
          const got = await tell({ action: "forget", id: lesson.id });
          if (!got.ok) note(got.message, "bad");
        });
        const change = link("Change", () => {
          const box = fix(lesson, "Save", () => { box.remove(); drawnList = ""; drawLessons(); }, () => { box.remove(); drawnList = ""; drawLessons(); });
          item.append(box);
          box.querySelector("textarea")!.focus();
        });
        item.append(bit(learning(lesson) ? "learning" : lesson.by === "heart" ? "heart" : "note"), el("div", "cb-line", el("b", "", lesson.ask), el("span", "", lesson.say), el("small", "", how(lesson))), el("div", "cb-acts", change, forget));
        return item;
      }));
    }
    function drawVersions(): void {
      const { versions, version } = state!, key = JSON.stringify([versions, version]);
      at("versions-box").hidden = versions.length === 0;
      if (key === drawnVersions) return;
      drawnVersions = key;
      const goBack = (n: number, label: string): HTMLButtonElement => {
        const node = link(label, () => {});
        twice(node, "Press again", async () => { const got = await tell({ action: "back", n }); if (!got.ok) note(got.message, "bad"); });
        return node;
      };
      at("versions").replaceChildren(...[...versions].reverse().map((one) => {
        const file = el("a", "cb-link", "Download");
        file.href = `${path}?version=${one.n}`;
        file.download = "";
        const old = one.old.asked > 0 ? ` Older lessons: ${one.old.right} of ${one.old.asked} right.` : "";
        return el("li", "", bit(one.n === version ? "heart" : "note"), el("div", "cb-line", el("b", "", `Version ${one.n}${one.n === version ? ", what it is now" : ""}`), el("span", "", `${plural(one.heart, "lesson")} by heart, ${one.learned} of them new.`), el("small", "", `${day(one.at)} · ${size(one.bytes)} · General questions afterwards: ${one.general.kept} of ${one.general.asked} as good as before.${old}`)), el("div", "cb-acts", file, one.n === version ? null : goBack(one.n, "Go back to it")));
      }), ...(version > 0 ? [el("li", "", bit("free"), el("div", "cb-line", el("b", "", "Where it began"), el("span", "", "Nothing by heart. Your lessons stay in its notebook.")), el("div", "cb-acts", goBack(0, "Go back to it")))] : []));
    }

    /* ── visitors ────────────────────────────────────────────────────── */
    function drawVisitors(): void {
      const was = JSON.stringify([row!.open, row!.hello, row!.path]);
      if (visit.dataset.was !== was) {
        visit.dataset.was = was;
        input(visit, "open").checked = row!.open;
        input(visit, "hello").value = row!.hello;
        const address = at("address"), where = `${location.origin}${row!.path}`, go = el("a", "wb-btn wb-btn--small", "Open its page");
        go.href = row!.path;
        go.target = "_blank";
        go.rel = "noopener";
        address.hidden = !row!.open;
        address.replaceChildren(copyRow(where, where.replace(/^https?:\/\//, "")), el("div", "wb-card__row", go));
      }
      const asked = state!.asked;
      at("answers").textContent = row!.answers > 0 ? `${plural(row!.answers, "answer")} given so far. The newest questions are kept on your computer.` : "";
      at("asked-none").hidden = asked.length > 0;
      at("asked-clear").hidden = asked.length === 0;
      const box = at("asked"), key = JSON.stringify(asked);
      if (key === drawnAsked || box.querySelector(".cb-fix")) return;
      drawnAsked = key;
      box.replaceChildren(...[...asked].reverse().map((one) => {
        const item = el("li"), right = link("Teach it", () => {
          const form = fix({ ask: one.ask, say: one.said }, "Teach it", () => { form.remove(); right.replaceWith(el("p", "cb-learnt", "Noted")); }, () => form.remove());
          if (!item.querySelector(".cb-fix")) item.append(form);
          form.querySelector("textarea")!.select();
        });
        item.append(bit("free"), el("div", "cb-line", el("b", "", one.ask), el("span", "", one.said), el("small", "", ago(one.at))), el("div", "cb-acts", right));
        return item;
      }));
    }
    visit.addEventListener("submit", async (event) => {
      event.preventDefault();
      const status = at("page-status"), was = row!.open, want = input(visit, "open").checked;
      say(status, "");
      const got = await busy(at<HTMLButtonElement>("page-go"), "Saving…", () => tell({ action: "page", open: want, hello: input(visit, "hello").value }));
      say(status, got.ok ? (want && !was ? "Its page is open." : !want && was ? "Its page is closed." : "Saved.") : got.message, got.ok ? "" : "bad");
    });
    at("asked-clear").addEventListener("click", () => void tell({ action: "clear", what: "asked" }));

    /* ── settings ────────────────────────────────────────────────────── */
    function drawSettings(): void {
      const now = JSON.stringify(state!.self), made = state!.model ? `It starts from ${state!.model.name}, an open model by Alibaba’s Qwen team under the Apache 2.0 licence.` : "";
      at("made").textContent = made;
      const where = `http://127.0.0.1:${state!.port}/v1`, base = at("base");
      if (base.textContent?.includes(where) !== true) base.replaceChildren(copyRow(where));
      if (filled === now || self.contains(document.activeElement)) return;
      filled = now;
      input(self, "name").value = state!.self.name;
      input(self, "nature").value = state!.self.nature;
      input(self, "practise").checked = state!.self.practise;
    }
    self.addEventListener("submit", async (event) => {
      event.preventDefault();
      const status = at("self-status");
      say(status, "");
      const got = await busy(at<HTMLButtonElement>("self-go"), "Saving…", () => tell({ action: "self", name: input(self, "name").value, nature: input(self, "nature").value, practise: input(self, "practise").checked }));
      say(status, got.ok ? "Saved." : got.message, got.ok ? "" : "bad");
    });
    twice(at<HTMLButtonElement>("off"), "Press again to delete it for good", async () => {
      speaking?.abort();
      const got = await tell({ action: "remove" });
      if (!got.ok) return say(at("off-status"), got.message, "bad");
      bits = [];
      side = 0;
      drawnList = drawnVersions = drawnAsked = filled = "";
      delete visit.dataset.was;
    });

    return { load: () => void load() };
  });
}
