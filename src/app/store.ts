/**
 * Agents & Tools → Store: the setups anyone may run, the account's own setups, and publishing one.
 *
 * Running a setup asks the server first (POST /api/store/run), which records the run and answers with the line to type.
 * That line goes into a new terminal on this computer, like an agent install: download the script, check its SHA-256,
 * run it. Everything is drawn with textContent; nothing a setup's author wrote is ever parsed as HTML.
 */
import { goTo } from "./shell.ts";
import { showAgentsTab } from "./agents.ts";

interface StoreSetup {
  slug: string;
  name: string;
  summary: string;
  category: string;
  official: boolean;
  authorName: string;
  authorHandle: string | null;
  logo: string | null;
  after: string | null;
  script: string;
  sha256: string;
  runs: number;
  status: string;
  line: string;
}

interface MySetup extends StoreSetup {
  reviewNote: string | null;
  payoutWallet: string | null;
  earnedMicro: number;
  paidMicro: number;
}

interface MineAnswer {
  setups: MySetup[];
  payouts: { tx: string; usdMicro: number; paidAt: string }[];
}

type Answer<T> = { ok: true; data: T } | { ok: false; error?: { message?: string } };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function call<T>(path: string, init?: RequestInit): Promise<Answer<T>> {
  try {
    const response = await fetch(path, { credentials: "same-origin", ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
    return (await response.json()) as Answer<T>;
  } catch {
    return { ok: false, error: { message: "Could not reach Cubs. Check your connection and try again." } };
  }
}

const usd = (micro: number) => `$${(micro / 1_000_000).toFixed(2)}`;
const runsLabel = (n: number) => (n === 1 ? "1 run" : `${n.toLocaleString("en-US")} runs`);
const STATUS: Record<string, string> = { pending: "Waiting for review", listed: "Listed", rejected: "Not listed" };

export function wireStore(): void {
  const found = document.querySelector<HTMLElement>("[data-store]");
  if (!found) return;
  const panel: HTMLElement = found;
  const canRun = panel.dataset.canRun === "1";
  const list = panel.querySelector<HTMLElement>("[data-store-list]")!;
  const alertBox = panel.querySelector<HTMLElement>("[data-store-alert]")!;
  const alertText = panel.querySelector<HTMLElement>("[data-store-alert-text]")!;
  const runDialog = panel.querySelector<HTMLDialogElement>("[data-store-run-dialog]")!;
  const pubDialog = panel.querySelector<HTMLDialogElement>("[data-store-pub-dialog]")!;
  const pubForm = panel.querySelector<HTMLFormElement>("[data-store-pub-form]")!;
  const pubStatus = panel.querySelector<HTMLElement>("[data-store-pub-status]")!;
  const runStatus = panel.querySelector<HTMLElement>("[data-store-run-status]")!;
  const runGo = panel.querySelector<HTMLButtonElement>("[data-store-run-go]")!;
  let setups: StoreSetup[] = [];
  let picked: StoreSetup | null = null;
  let editing: string | null = null;
  let loaded = false;

  const say = (text: string) => {
    alertText.textContent = text;
    alertBox.hidden = text === "";
  };
  if (!canRun) say(`Start ${panel.dataset.computerName ?? "this computer"} to run a setup on it.`);

  function tile(setup: Pick<StoreSetup, "logo" | "name">): HTMLElement {
    const box = el("span", "arow__tile scard__tile");
    box.setAttribute("aria-hidden", "true");
    if (setup.logo) {
      const img = el("img", "arow__logo arow__logo--file");
      img.src = `/store/${setup.logo}`;
      img.alt = "";
      img.width = 28;
      img.height = 28;
      img.decoding = "async";
      box.append(img);
    } else box.textContent = setup.name.slice(0, 1).toUpperCase();
    return box;
  }

  function card(setup: StoreSetup): HTMLElement {
    const item = el("article", "box scard");
    item.dataset.slug = setup.slug;
    const head = el("div", "scard__head");
    const titles = el("div", "scard__titles");
    titles.append(el("h3", "scard__name", setup.name));
    const by = el("p", "scard__by");
    if (setup.official) by.append(el("span", "scard__badge", "By Cubs"));
    else by.textContent = `by ${setup.authorName}`;
    titles.append(by);
    head.append(tile(setup), titles);
    const actions = el("div", "scard__actions");
    const read = el("a", "ws-btn ws-btn--quiet", "Script");
    read.href = `/store/${setup.slug}/`;
    read.target = "_blank";
    read.rel = "noopener";
    const run = el("button", "ws-btn ws-btn--primary", "Run");
    run.type = "button";
    run.disabled = !canRun;
    run.title = canRun ? `Run ${setup.name} on this computer` : "Start this computer first";
    run.addEventListener("click", () => openRun(setup));
    actions.append(read, run);
    item.append(head, el("p", "scard__summary", setup.summary), el("div", "scard__foot"));
    item.querySelector(".scard__foot")!.append(el("span", "scard__runs mono", runsLabel(setup.runs)), actions);
    return item;
  }

  function draw(): void {
    list.replaceChildren();
    if (setups.length === 0) {
      list.append(el("p", "box__text", "Nothing in the Store yet."));
      return;
    }
    for (const setup of setups) list.append(card(setup));
  }

  function openRun(setup: StoreSetup): void {
    if (!canRun) return;
    picked = setup;
    panel.querySelector("[data-store-run-title]")!.textContent = `Run ${setup.name}`;
    panel.querySelector("[data-store-run-lead]")!.textContent = setup.summary;
    panel.querySelector("[data-store-run-line]")!.textContent = setup.line;
    panel.querySelector("[data-store-run-sha]")!.textContent = setup.sha256;
    panel.querySelector<HTMLAnchorElement>("[data-store-run-view]")!.href = `/store/${setup.slug}/`;
    runStatus.textContent = "";
    runGo.disabled = false;
    runDialog.showModal();
  }

  runGo.addEventListener("click", async () => {
    if (!picked) return;
    runGo.disabled = true;
    runStatus.textContent = "Starting…";
    const answer = await call<{ line: string; name: string; after: string | null }>("/api/store/run", { method: "POST", body: JSON.stringify({ slug: picked.slug }) });
    if (!answer.ok) {
      runStatus.textContent = answer.error?.message ?? "That did not work. Try again.";
      runGo.disabled = false;
      return;
    }
    runDialog.close();
    document.dispatchEvent(new CustomEvent("cubs:workspace", { detail: { act: "terminal", run: answer.data.line, title: answer.data.name, numberIfTaken: true } }));
    say(answer.data.after ? `${answer.data.name} is installing in a terminal. ${answer.data.after}` : `${answer.data.name} is running in a terminal.`);
    void load();
  });
  panel.querySelector("[data-store-run-cancel]")?.addEventListener("click", () => runDialog.close());

  /* ── the account's own setups ── */

  async function mine(): Promise<void> {
    const box = panel.querySelector<HTMLElement>("[data-store-mine]")!;
    const answer = await call<MineAnswer>("/api/store/mine");
    if (!answer.ok || answer.data.setups.length === 0) {
      box.hidden = true;
      return;
    }
    const own = answer.data.setups;
    const earned = own.reduce((sum, setup) => sum + setup.earnedMicro, 0);
    const paid = own.reduce((sum, setup) => sum + setup.paidMicro, 0);
    const earnedBox = panel.querySelector<HTMLElement>("[data-store-earned]")!;
    earnedBox.replaceChildren(earned > 0 ? `${usd(earned)} earned · ${usd(paid)} paid` : "");
    /* The public author page exists once something is listed (src/pages/store/by/[handle]/index.astro). */
    const listed = own.find((setup) => setup.status === "listed" && setup.authorHandle);
    if (listed) {
      if (earned > 0) earnedBox.append(" · ");
      const page = el("a", "", "Your author page");
      page.href = `/store/by/${listed.authorHandle}/`;
      page.target = "_blank";
      page.rel = "noopener";
      earnedBox.append(page);
    }
    const rows = panel.querySelector<HTMLElement>("[data-store-mine-list]")!;
    rows.replaceChildren();
    for (const setup of own) {
      const row = el("li", "smine__row");
      const text = el("div", "smine__text");
      text.append(el("span", "smine__name", setup.name));
      const state = el("span", `smine__state smine__state--${setup.status}`, STATUS[setup.status] ?? setup.status);
      text.append(state);
      const meta = `${runsLabel(setup.runs)} · ${usd(setup.earnedMicro)} earned${setup.payoutWallet ? "" : " · add a payout wallet to be paid"}`;
      text.append(el("span", "smine__meta mono", meta));
      if (setup.status === "rejected" && setup.reviewNote) text.append(el("span", "smine__note", setup.reviewNote));
      const edit = el("button", "ws-btn ws-btn--quiet", "Edit");
      edit.type = "button";
      edit.addEventListener("click", () => openPublish(setup));
      const remove = el("button", "ws-btn ws-btn--quiet", "Remove");
      remove.type = "button";
      remove.addEventListener("click", async () => {
        if (!confirm(`Remove ${setup.name} from the Store? Rewards already earned stay yours.`)) return;
        const done = await call(`/api/store/setups/${encodeURIComponent(setup.slug)}/remove`, { method: "POST", body: "{}" });
        if (done.ok) void refresh();
      });
      const buttons = el("div", "smine__actions");
      buttons.append(edit, remove);
      row.append(text, buttons);
      rows.append(row);
    }
    const payouts = panel.querySelector<HTMLElement>("[data-store-payouts]")!;
    payouts.replaceChildren();
    if (answer.data.payouts.length > 0) {
      payouts.append(`Paid in $CUBS: `);
      answer.data.payouts.forEach((payout, index) => {
        if (index > 0) payouts.append(", ");
        const link = el("a", "", `${usd(payout.usdMicro)} on ${payout.paidAt.slice(0, 10)}`);
        link.href = `${panel.dataset.explorer ?? ""}/tx/${payout.tx}`;
        link.target = "_blank";
        link.rel = "noopener";
        payouts.append(link);
      });
    }
    box.hidden = false;
  }

  /* ── publishing ── */

  function openPublish(setup?: MySetup): void {
    editing = setup?.slug ?? null;
    pubForm.reset();
    pubStatus.textContent = "";
    panel.querySelector("[data-store-pub-title]")!.textContent = setup ? `Edit ${setup.name}` : "Publish a setup";
    const field = (name: string) => pubForm.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
    if (setup) {
      field("name").value = setup.name;
      field("summary").value = setup.summary;
      field("category").value = setup.category;
      field("authorName").value = setup.authorName;
      field("script").value = setup.script;
      field("payoutWallet").value = setup.payoutWallet ?? "";
    }
    /* The slug comes from the name and stays when a setup is edited, so the name of a published setup is not changed here. */
    (field("name") as HTMLInputElement).readOnly = Boolean(setup);
    pubDialog.showModal();
  }

  panel.querySelector("[data-store-publish]")?.addEventListener("click", () => openPublish());
  panel.querySelector("[data-store-pub-cancel]")?.addEventListener("click", () => pubDialog.close());
  pubForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const go = panel.querySelector<HTMLButtonElement>("[data-store-pub-go]")!;
    go.disabled = true;
    pubStatus.textContent = "Sending…";
    const data = Object.fromEntries(new FormData(pubForm).entries());
    const path = editing ? `/api/store/setups/${encodeURIComponent(editing)}` : "/api/store/setups";
    const answer = await call<{ slug: string }>(path, { method: "POST", body: JSON.stringify(data) });
    go.disabled = false;
    if (!answer.ok) {
      pubStatus.textContent = answer.error?.message ?? "That did not work. Try again.";
      return;
    }
    pubDialog.close();
    say("Sent for review. It shows in the Store once it has been read, usually within a day.");
    void mine();
  });

  async function load(): Promise<void> {
    const answer = await call<{ setups: StoreSetup[] }>("/api/store/setups");
    if (!answer.ok) {
      list.replaceChildren(el("p", "box__text", answer.error?.message ?? "The Store could not be loaded. Try again."));
      return;
    }
    setups = answer.data.setups;
    draw();
  }

  async function refresh(): Promise<void> {
    await Promise.all([load(), mine()]);
  }

  async function firstLook(): Promise<void> {
    if (loaded) return;
    loaded = true;
    await refresh();
  }

  /* Loaded the first time the tab is opened, not with the page. */
  document.addEventListener("click", (event) => {
    if ((event.target as HTMLElement).closest?.("[data-atab='store']")) void firstLook();
  });

  /* A link from /store/{slug}/ arrives as ?store={slug}#keys: open the Store and ask to run that setup. */
  const params = new URLSearchParams(location.search);
  const wanted = params.get("store");
  const [view, tab] = location.hash.slice(1).split("/");
  if (wanted || (view === "keys" && tab === "store")) {
    if (wanted) {
      params.delete("store");
      const rest = params.toString();
      history.replaceState(null, "", `${location.pathname}${rest ? `?${rest}` : ""}#keys/store`);
      goTo("keys");
    }
    showAgentsTab("store");
    void firstLook().then(() => {
      const setup = setups.find((entry) => entry.slug === wanted);
      if (setup) openRun(setup);
    });
  }
}
