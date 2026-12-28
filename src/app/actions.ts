/**
 * The workspace's actions: the buttons that change state, wired to the API.
 *
 * Every handler follows the same three steps, and the third is the one that is usually skipped:
 *
 *   1. Disable the control, so a double click cannot send two requests.
 *   2. Call the endpoint and read the answer — including the failure message, which the server
 *      wrote for a person to read.
 *   3. Reload, so the page shows what the server now holds rather than what the browser hopes.
 *
 * That last step is the difference between a button that appears to work and one that does. A UI
 * that updates itself optimistically can disagree with the database, and the disagreement is
 * discovered by a customer rather than by a test.
 *
 * No caching and no client store: the server is the only source of truth, and a full reload is
 * cheap for a page this size.
 */
import { drawQr } from "./qr.ts";
import { copyText } from "./clipboard.ts";
import { firstStartKey } from "./agent-status-core.ts";
import { browserWallet, payWithWallet } from "./wallet-pay.ts";

/** POST and return a message a person can read, whatever happened. */
/** Start a computer that has never run. It installs Claude Code and Codex by itself then, and the Agents page says so. */
async function firstStart(id: string): Promise<{ ok: boolean; message: string }> {
  const result = await act(`/api/machines/${encodeURIComponent(id)}/resume`);
  if (result.ok) sessionStorage.setItem(firstStartKey(id), String(Date.now()));
  return result;
}

async function act(url: string, body?: unknown): Promise<{ ok: boolean; message: string }> {
  return actWith("POST", url, body);
}

/**
 * The same, but keeping `data`.
 *
 * `act` throws the payload away and returns only a sentence, which is right for a button whose job is to say
 * "saved". It is wrong for anything that has to *do* something with the answer — a checkout URL, an applied amount.
 * Kept separate rather than changing `act`, because every other handler reads only the message and a wider return
 * type would invite them to depend on fields that are not there.
 */
async function actWithData(
  url: string,
  body?: unknown,
): Promise<{ ok: boolean; message: string; data?: Record<string, unknown> }> {
  return actWith("POST", url, body, true);
}

/**
 * The same, with the method spelled out.
 *
 * `act` was POST-only, which is most of the workspace — but removing a key is a DELETE, and adding a
 * second near-identical helper would have been the start of a third. One function with the method as an
 * argument keeps the error handling, the message extraction and the "server is the only truth" reload in
 * a single place.
 */
async function actWith(
  method: string,
  url: string,
  body?: unknown,
  keepData = false,
): Promise<{ ok: boolean; message: string; data?: Record<string, unknown> }> {
  try {
    const response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    const payload = (await response.json().catch(() => null)) as
      | { ok?: boolean; data?: Record<string, unknown>; error?: { message?: string } }
      | null;

    if (response.ok && payload?.ok) {
      const message = typeof payload.data?.message === "string" ? payload.data.message : "Done.";
      /* `keepData` decides whether the caller gets the payload. Off by default so a handler that only shows a
         sentence cannot accidentally depend on a field another route happens to send. */
      return keepData ? { ok: true, message, data: payload.data } : { ok: true, message };
    }

    return {
      ok: false,
      message: payload?.error?.message ?? (response.status === 401 ? "Sign in first." : "That did not work. Try again."),
    };
  } catch {
    return { ok: false, message: "The server did not answer. Check your connection and try again." };
  }
}

/** Where a status line can be written, creating one when the markup has none. */
function statusLine(host: HTMLElement): HTMLElement {
  const existing = host.querySelector<HTMLElement>("[data-action-status]");
  if (existing) return existing;
  const line = document.createElement("p");
  line.dataset.actionStatus = "";
  line.setAttribute("role", "status");
  line.setAttribute("aria-live", "polite");
  line.className = "action-status mono";
  host.append(line);
  return line;
}

/** Disable a control while its request is in flight, restoring it whatever happens. */
async function withBusy(button: HTMLButtonElement, task: () => Promise<void>): Promise<void> {
  if (button.disabled) return;
  /* The original nodes, not the text: restoring `textContent` flattened a button with structure inside it (an amount
     tile's figure and note) into one run of text after its first click. They are put back only if the task changed them. */
  const label = button.textContent;
  const nodes = Array.from(button.childNodes);
  button.disabled = true;
  button.dataset.busy = "true";
  try {
    await task();
  } finally {
    delete button.dataset.busy;
    button.disabled = false;
    if (button.textContent !== label) button.replaceChildren(...nodes);
  }
}

/* ── paying inside the app ────────────────────────────────────────────── */
/*
 * The dialog asks for a coin, shows where to send it, and then watches the payment. It only ever *reads* the outcome:
 * credit is granted by the server when the provider confirms, so nothing here can add to a balance. Closing the dialog
 * does not cancel anything; the payment is still completed by the server, and reopening shows it again.
 */
const PAY_KEY = "cubs.pay.order";

/* Tells the server a payment on screen is being left behind, so it stops counting as open (see DELETE /api/billing/pay). */
function releasePayment(order: string): void {
  if (!order) return;
  void fetch(`/api/billing/pay?order=${encodeURIComponent(order)}`, { method: "DELETE", credentials: "same-origin" }).catch(() => {});
}

/**
 * The payment the dialog is about right now. The dialog's buttons are wired on its first opening and kept, so what they
 * act on lives here, not in that first opening's variables: with those, Add $20, Close, then Add $100 opened a $20
 * payment under a $100 heading, and a payment finished on a later opening did not refresh the balance.
 */
const payNow = { usd: 0, credit: 0, order: "", expiresAt: 0, paid: false, timer: undefined as number | undefined, clock: undefined as number | undefined };

function transactionLink(href: string): HTMLAnchorElement {
  const link = document.createElement("a");
  link.className = "pay__txlink";
  link.href = href;
  link.target = "_blank";
  link.rel = "noopener";
  link.textContent = "See the transaction";
  return link;
}

export function openPayDialog(usd: number): boolean {
  const dialog = document.querySelector<HTMLDialogElement>("[data-pay-dialog]");
  if (!dialog) return false;

  const q = <T extends HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!;
  const steps = { choose: q("[data-pay-step='choose']"), send: q("[data-pay-step='send']"), end: q("[data-pay-step='end']") };
  const show = (name: keyof typeof steps) => {
    for (const [key, node] of Object.entries(steps)) node.hidden = key !== name;
  };
  const error = q("[data-pay-error]");
  const status = q("[data-pay-status]");

  const stop = () => {
    window.clearInterval(payNow.timer);
    window.clearInterval(payNow.clock);
  };

  const tick = () => {
    const seconds = Math.max(0, Math.round((payNow.expiresAt - Date.now()) / 1000));
    q("[data-pay-left]").textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  };

  type PaymentView = {
    order: string;
    state: string;
    credit: number;
    coin: { code: string; label: string; network: string } | null;
    payAmount: string | null;
    address: string | null;
    expiresAt: string | null;
    /* Present on a $CUBS payment, which goes to the Cubs payment contract rather than to a processor. */
    cubs?: boolean;
    discountPct?: number;
    payUsd?: number;
    rate?: string;
    paidTx?: string | null;
  };

  const finish = (message: string, again: boolean, received = false) => {
    stop();
    sessionStorage.removeItem(PAY_KEY);
    q("[data-pay-end]").textContent = message;
    q<HTMLButtonElement>("[data-pay-again]").hidden = !again;
    const mark = q("[data-pay-endmark]");
    if (received) mark.dataset.tone = "ok";
    else delete mark.dataset.tone;
    show("end");
  };
  /* The coin and network are named twice on the send step (its heading and its warning), so every copy is filled. */
  const fill = (selector: string, text: string) => {
    for (const node of dialog.querySelectorAll<HTMLElement>(selector)) node.textContent = text;
  };
  /* Back to picking a coin. `release` is for leaving a payment behind (another coin, another amount, not buying): the
     server stops counting it as open, and a late payment to it is still credited. Opening the dialog does not release:
     a payment opened earlier is shown again by `resume`. */
  const choose = (amount: number, release = true) => {
    stop();
    if (release) releasePayment(payNow.order);
    if (release) sessionStorage.removeItem(PAY_KEY);
    payNow.order = "";
    payNow.usd = amount;
    error.textContent = "";
    q("[data-pay-usd]").textContent = "$" + String(amount);
    /* The line is on the page only while this account can still get the bonus. */
    const bonus = dialog.querySelector<HTMLElement>("[data-pay-bonus]");
    if (bonus) bonus.hidden = !(amount >= Number(dialog.dataset.bonusMin));
    show("choose");
  };

  const render = (payment: PaymentView) => {
    if (payment.state === "paid") {
      payNow.paid = true;
      finish("Payment received. $" + String(payment.credit) + " of credit has been added.", false, true);
      /* A $CUBS payment can be checked by anyone: link the transaction. */
      const explorer = dialog.dataset.explorer;
      if (payment.cubs && payment.paidTx && explorer && /^0x[0-9a-f]{64}$/.test(payment.paidTx)) {
        q("[data-pay-end]").append(" ", transactionLink(`${explorer}/tx/${payment.paidTx}`));
      }
      return;
    }
    if (payment.state === "expired" || payment.state === "failed" || payment.state === "refunded") {
      finish(payment.state === "expired" ? "This payment expired before it arrived. If you already sent it, contact us." : "This payment did not go through.", true);
      return;
    }
    q("[data-pay-value]").textContent = payment.payAmount ?? "";
    q("[data-pay-coin]").textContent = payment.coin?.label ?? "";
    fill("[data-pay-coin-name]", payment.coin?.label ?? "");
    q("[data-pay-network]").textContent = payment.coin?.network ?? "";
    fill("[data-pay-network-name]", payment.coin?.network ?? "");
    for (const mark of dialog.querySelectorAll<HTMLElement>("[data-pay-mark]")) mark.hidden = mark.dataset.payMark !== payment.coin?.code;
    payNow.credit = payment.credit;
    q(".pay__live").dataset.state = payment.state;
    q("[data-pay-address]").textContent = payment.address ?? "";
    drawQr(dialog.querySelector<SVGSVGElement>("[data-pay-qr]")!, payment.address ?? "");
    for (const mark of dialog.querySelectorAll<HTMLElement>("[data-pay-qrmark]")) mark.hidden = mark.dataset.payQrmark !== payment.coin?.code;
    payNow.expiresAt = payment.expiresAt ? Date.parse(payment.expiresAt) : Date.now() + 20 * 60_000;
    /* The payment shown may be one opened earlier for another amount: say which, and offer the amount just asked for. */
    q("[data-pay-for]").textContent = "$" + String(payment.credit);
    const discount = q("[data-pay-discount]");
    discount.hidden = !payment.cubs;
    discount.textContent = payment.cubs
      ? ` You pay $${(payment.payUsd ?? 0).toFixed(2)} in $CUBS, ${payment.discountPct ?? 0}% off${payment.rate ? `, at $${payment.rate} a token` : ""}.`
      : "";
    for (const note of dialog.querySelectorAll<HTMLElement>("[data-pay-note]")) note.hidden = note.dataset.payNote !== (payment.cubs ? "cubs" : "address");
    const other = q<HTMLButtonElement>("[data-pay-new]");
    other.hidden = payment.credit === payNow.usd;
    other.textContent = `Start a new $${payNow.usd} payment instead`;
    status.textContent =
      payment.state === "confirming"
        ? "Payment seen. Waiting for the network to confirm it."
        : payment.state === "partial"
          ? "Less than the full amount has arrived. Credit is added only when the full amount is received."
          : "Waiting for your payment.";
    show("send");
  };

  const watch = () => {
    stop();
    tick();
    payNow.clock = window.setInterval(tick, 1000);
    const poll = async () => {
      try {
        const asked = payNow.order;
        const response = await fetch(`/api/billing/pay?order=${encodeURIComponent(asked)}`);
        const body = (await response.json()) as { data?: { payment?: PaymentView } };
        /* An answer about a payment the dialog has moved on from is not drawn over the current one. */
        if (body.data?.payment && asked === payNow.order) render(body.data.payment);
      } catch {
        /* the next tick asks again */
      }
    };
    payNow.timer = window.setInterval(poll, 6000);
    void poll();
  };

  const start = async (button: HTMLButtonElement) => {
    error.textContent = "";
    const coin = dialog.querySelector<HTMLInputElement>("input[name='pay-coin']:checked")?.value ?? "";
    /* Signed in this browser's wallet and settled while the dialog waits: there is no address to show and nothing to watch. */
    if (coin === "x402") {
      const step = q("[data-pay-signstatus]");
      const usd = payNow.usd;
      try {
        const { tx, txUrl } = await payWithWallet(usd, (text) => (step.textContent = text));
        payNow.paid = true;
        finish(`Payment received. $${usd} of credit has been added.`, false, true);
        if (txUrl && tx && /^0x[0-9a-f]{64}$/.test(tx)) q("[data-pay-end]").append(" ", transactionLink(txUrl));
      } catch (problem) {
        error.textContent = problem instanceof Error ? problem.message : "That did not work. Try again.";
      } finally {
        step.textContent = "";
      }
      return;
    }
    const result = await actWithData("/api/billing/pay", {
      amountUsd: payNow.usd,
      coin,
      idempotencyKey: `ui-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    });
    const payment = result.data?.payment as PaymentView | undefined;
    if (!result.ok || !payment) {
      error.textContent = result.message;
      return;
    }
    payNow.order = payment.order;
    sessionStorage.setItem(PAY_KEY, payment.order);
    render(payment);
    watch();
    void button;
  };

  /* A payment opened a moment ago and not finished is shown again rather than replaced. */
  const resume = async (): Promise<boolean> => {
    const saved = sessionStorage.getItem(PAY_KEY);
    if (!saved) return false;
    try {
      const response = await fetch(`/api/billing/pay?order=${encodeURIComponent(saved)}`);
      const body = (await response.json()) as { data?: { payment?: PaymentView } };
      const payment = body.data?.payment;
      if (!payment || (payment.state !== "waiting" && payment.state !== "confirming" && payment.state !== "partial")) {
        sessionStorage.removeItem(PAY_KEY);
        return false;
      }
      payNow.order = payment.order;
      render(payment);
      watch();
      return true;
    } catch {
      return false;
    }
  };

  /* Offered only where it can work. Looked for on opening, because a wallet's extension can load after the page. */
  const signing = dialog.querySelector<HTMLElement>("[data-pay-signing]");
  if (signing) signing.hidden = !browserWallet();

  /* Wired once: the dialog is reused, so listeners are replaced rather than stacked. */
  if (!dialog.dataset.wired) {
    dialog.dataset.wired = "true";
    q<HTMLButtonElement>("[data-pay-start]").addEventListener("click", (event) => {
      const button = event.currentTarget as HTMLButtonElement;
      void withBusy(button, () => start(button));
    });
    for (const selector of ["[data-pay-cancel]", "[data-pay-close]", "[data-pay-done]"]) {
      q(selector).addEventListener("click", () => dialog.close());
    }
    q("[data-pay-again]").addEventListener("click", () => choose(payNow.usd));
    /* In all three the earlier payment is left to expire on its own rather than cancelled at the provider: an address
       already shown may still be paid, and a payment that arrives is still credited. */
    q("[data-pay-new]").addEventListener("click", () => choose(payNow.usd));
    /* Another coin for the same amount. */
    q("[data-pay-switch]").addEventListener("click", () => choose(payNow.credit || payNow.usd));
    /* Not buying after all: forget the payment here and say plainly what that does and does not do. */
    q("[data-pay-abandon]").addEventListener("click", () => {
      payNow.usd = payNow.credit || payNow.usd;
      releasePayment(payNow.order);
      payNow.order = "";
      finish("Payment canceled. Do not send anything to that address. If you already sent it, the credit still arrives.", true);
    });
    for (const button of dialog.querySelectorAll<HTMLButtonElement>("[data-pay-copy]")) {
      button.addEventListener("click", async () => {
        const source = q(button.dataset.payCopy === "amount" ? "[data-pay-value]" : "[data-pay-address]");
        try {
          await copyText(source.textContent ?? "");
          button.textContent = "Copied";
          window.setTimeout(() => (button.textContent = "Copy"), 1600);
        } catch {
          status.textContent = "Copy failed. Select the text and copy it by hand.";
        }
      });
    }
    dialog.addEventListener("close", () => {
      stop();
      if (payNow.paid) location.reload();
    });
  }

  payNow.paid = false;
  payNow.credit = 0;
  payNow.order = "";
  choose(usd, false);
  dialog.showModal();
  void resume();
  return true;
}

export function wireActions(): void {
  /* ── create a computer ──────────────────────────────────────────────── */
  /* A dialog over whatever page is showing: a name and a size, then, where no payment provider is connected, a labelled
     demo billing step, then the computer is made. Everything it shows comes from the page; the server decides the rest. */
  const dialog = document.querySelector<HTMLDialogElement>("[data-create-dialog]");
  const createForm = dialog?.querySelector<HTMLFormElement>("[data-create-form]") ?? null;
  if (dialog && createForm) {
    const form = createForm;
    const q = <T extends HTMLElement>(selector: string) => form.querySelector<T>(selector);
    const steps = [...form.querySelectorAll<HTMLElement>("[data-create-step]")];
    const submit = q<HTMLButtonElement>("[data-action='create-machine']");
    const back = q<HTMLButtonElement>("[data-create-back]");
    const pay = q<HTMLButtonElement>("[data-create-pay]");
    const cancel = q<HTMLButtonElement>("[data-create-cancel]");
    const statusEl = q<HTMLElement>("[data-create-status]");
    const nameInput = q<HTMLInputElement>("[data-machine-name-input]");
    const demo = submit?.dataset.demoCheckout === "true";
    const say = (text: string) => {
      if (statusEl) statusEl.textContent = text;
    };
    const showStep = (name: string) => {
      for (const step of steps) step.hidden = step.dataset.createStep !== name;
      const billing = name === "billing";
      if (submit) submit.hidden = billing;
      if (back) back.hidden = !billing;
      if (pay) pay.hidden = !billing;
      say("");
    };
    const slider = q<HTMLInputElement>("input[name='size']");
    /* What each size holds and costs comes from the page, which got it from the one price table; nothing is computed here. */
    type SizeRow = { vcpus: number; ram: number; disk: number; hour: string; month: number };
    let sizes: SizeRow[] = [];
    try {
      sizes = JSON.parse(q<HTMLElement>("[data-sizes]")?.dataset.sizes ?? "[]") as SizeRow[];
    } catch {
      sizes = [];
    }
    const freePlans = JSON.parse(q<HTMLElement>("[data-size-plans]")?.dataset.sizePlans ?? "{}") as Record<string, string>;
    /* `?size=2` comes from a plan that waits for its computer. */
    const asked = sizes.findIndex((row) => String(row.vcpus) === new URLSearchParams(location.search).get("size"));
    if (slider && asked >= 0) slider.value = String(asked);
    /* The slider's value is the position among the sizes on offer, not a vCPU count: the sizes are the provider's plans
       and are not evenly spaced. */
    const chosen = () => {
      const row = sizes[Number(slider?.value ?? 0)];
      return { value: String(row?.vcpus ?? ""), row };
    };
    const showSize = () => {
      const { row, value } = chosen();
      if (!row) return;
      const put = (key: string, text: string) => {
        const target = form.querySelector<HTMLElement>(`[data-spec='${key}']`);
        if (target) target.textContent = text;
      };
      put("cpu", `${row.vcpus} vCPU${row.vcpus === 1 ? "" : "s"}`);
      put("ram", `${row.ram} GB`);
      put("disk", `${row.disk} GB`);
      put("hour", row.hour);
      put("month", `$${row.month}`);
      slider?.setAttribute("aria-valuetext", `${value} vCPU`);
      /* A plan of this size that no computer uses yet pays for the new one. */
      const plan = freePlans[value];
      const note = q<HTMLElement>("[data-create-plan]"), byCredit = q<HTMLElement>("[data-create-credit]");
      if (note) {
        note.hidden = !plan;
        note.textContent = plan ? `Your ${plan} plan pays for this computer, so it uses no credit.` : "";
      }
      if (byCredit) byCredit.hidden = Boolean(plan);
    };
    slider?.addEventListener("input", showSize);
    showSize();
    const name = () => (nameInput?.value ?? "").trim();

    const open = () => {
      showStep("details");
      if (!dialog.open) dialog.showModal();
      nameInput?.focus();
      nameInput?.select();
    };
    for (const opener of document.querySelectorAll<HTMLElement>("[data-open-create]")) {
      opener.addEventListener("click", (event) => {
        event.preventDefault();
        open();
      });
    }
    if (document.querySelector<HTMLElement>("[data-app]")?.dataset.autocreate === "true") open();
    cancel?.addEventListener("click", () => dialog.close());

    /* Make the computer and go to it. With the demo checkout it is started too, because paying and then finding a stopped
       machine is not what the person did it for; the terminal is where the page lands either way. */
    const create = async (start: boolean): Promise<void> => {
      say("Creating…");
      const result = await actWithData("/api/machines", { name: name(), vcpus: Number(chosen().value) });
      if (!result.ok) {
        showStep("details");
        say(result.message);
        return;
      }
      const machine = result.data?.machine as { id?: unknown } | undefined;
      const id = typeof machine?.id === "string" ? machine.id : "";
      if (start && id) {
        say("Starting…");
        await firstStart(id);
      }
      say("Done.");
      /* Back to the page with the list: the new computer is in the sidebar, and the right side stays empty until one is opened. */
      setTimeout(() => location.assign("/app/"), 500);
    };

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!submit) return;
      /* Checked here, before any step, so a mistake is said where the person is looking. */
      if (name() === "") {
        say("Give the computer a name.");
        nameInput?.focus();
        return;
      }
      if (demo) {
        const size = chosen();
        const order = (key: string) => form.querySelector<HTMLElement>(`[data-order='${key}']`);
        const computer = order("computer");
        const rate = order("rate");
        if (computer) computer.textContent = `${name()} · ${size.value} vCPU`;
        if (rate) rate.textContent = `${size.row?.hour ?? ""} / hr`;
        showStep("billing");
        pay?.focus();
        return;
      }
      void withBusy(submit, () => create(false));
    });

    back?.addEventListener("click", () => showStep("details"));
    pay?.addEventListener("click", () => {
      const amount = form.querySelector<HTMLInputElement>("input[name='amount']:checked")?.value ?? "20";
      void withBusy(pay, async () => {
        /* No request is made and no balance changes: this is the demo. The pause is only so it reads as a payment. */
        pay.textContent = "Processing…";
        say(`Processing the $${amount} demo payment…`);
        await new Promise((resolve) => setTimeout(resolve, 1400));
        say("Demo payment accepted. No money moved.");
        await new Promise((resolve) => setTimeout(resolve, 700));
        await create(true);
      });
    });
  }

  /* ── pause and resume ───────────────────────────────────────────────── */
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-action='pause'], [data-action='resume']")) {
    button.addEventListener("click", () =>
      withBusy(button, async () => {
        const id = button.dataset.machineId ?? "";
        const verb = button.dataset.action === "pause" ? "pause" : "resume";
        const line = statusLine(button.closest<HTMLElement>("[data-ws]") ?? document.querySelector<HTMLElement>("[data-mbar]") ?? document.body);
        line.textContent = verb === "pause" ? "Pausing…" : "Starting…";
        const result = await (verb === "resume" && "firstStart" in button.dataset ? firstStart(id) : act(`/api/machines/${encodeURIComponent(id)}/${verb}`));
        line.textContent = result.message;
        if (result.ok) setTimeout(() => location.reload(), 700);
      }),
    );
  }

  /* ── delete a machine ──────────────────────────────────────────────── */
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-action='delete-machine']")) {
    button.addEventListener("click", () =>
      withBusy(button, async () => {
        const id = button.dataset.machineId ?? "";
        const name = button.dataset.machineName ?? "this machine";

        /* Two steps, deliberately. The first is a person's own confirmation, in the same dialog the account deletion
           uses rather than a `confirm` box; the second is the server refusing to delete a running machine, so nothing
           is deleted mid-write. The copy says what survives, because "delete" alone does not. */
        const answer = await ask({
          title: `Delete ${name}?`,
          label: "Its files are removed and cannot be recovered. Its billing history is kept.",
          confirm: "Delete machine",
          requireTyped: name,
          destructive: true,
        });
        if (answer === null) return;

        const line = statusLine(document.querySelector<HTMLElement>("[data-mbar]") ?? document.body);
        line.textContent = "Deleting…";
        const result = await act(`/api/machines/${encodeURIComponent(id)}/delete`);
        line.textContent = result.message;
        if (result.ok) setTimeout(() => location.reload(), 900);
      }),
    );
  }

  /** How a prompt was answered. `null` means dismissed. */
type Asked = string | null;

/**
 * Ask for a value in a `<dialog>` rather than `window.prompt`.
 *
 * `window.prompt` blocks the browser's main thread until it is dismissed, cannot be styled, is suppressed entirely in a
 * sandboxed iframe, and some browsers let a user check "prevent additional dialogs" — after which every prompt returns
 * `null` and these buttons silently do nothing. It was also what made a browser walkthrough of this page hang: the test
 * driver could not evaluate anything while a modal owned the thread.
 *
 * The `<dialog>` element gives modal behaviour with focus trapping and Escape handling from the platform, and its form
 * submits with a normal Enter key. Nothing needs styling beyond the two rules already in global.css.
 */
function ask(options: {
  title: string;
  label: string;
  value?: string;
  confirm: string;
  /** A phrase the user must type back exactly. Used for the one action with no undo. */
  requireTyped?: string;
  /**
   * Marks the confirm button as destructive.
   *
   * The dialog's confirm button is the filled, highest-contrast element by default, which is right for "Save" and
   * wrong for "Delete my account": a screenshot review of this dialog pointed out that the destructive choice was the
   * most prominent thing on screen. It is now bordered in the accent colour and never filled, so it is clearly the
   * destructive option without being the one a stray click lands on.
   */
  destructive?: boolean;
  /** A plain question: no field to fill, the text is shown as a sentence and the answer is the button. */
  bare?: boolean;
}): Promise<Asked> {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "ask";

    const form = document.createElement("form");
    form.method = "dialog";
    form.className = "ask__form";

    const heading = document.createElement("h2");
    heading.className = "ask__title";
    heading.textContent = options.title;

    const label = document.createElement(options.bare ? "p" : "label");
    label.className = "ask__label";
    label.textContent = options.label;

    const input = document.createElement("input");
    input.className = "ask__input";
    input.type = "text";
    input.value = options.value ?? "";
    /* `inputMode` rather than `type=number`: a number input accepts `1e5`, and its spinner is not worth the loss of
       the ability to read the value as typed. The server validates the number regardless. */
    input.inputMode = "decimal";
    input.autocomplete = "off";
    input.dataset.dlgInput = "";
    if (!options.bare) label.append(input);

    const note = document.createElement("p");
    note.className = "ask__note";
    note.setAttribute("role", "alert");

    const actions = document.createElement("div");
    actions.className = "ask__actions";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "ws-btn ws-btn--quiet";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => {
      dialog.close();
      resolve(null);
    });

    const confirm = document.createElement("button");
    confirm.type = "submit";
    confirm.className = options.destructive ? "ws-btn ws-btn--danger" : "ws-btn";
    confirm.textContent = options.confirm;
    confirm.dataset.dlgOk = "";

    actions.append(cancel, confirm);
    form.append(heading, label);

    if (options.requireTyped) {
      const hint = document.createElement("p");
      hint.className = "ask__hint";
      /* The phrase is shown in a `code` element so it is unambiguous: a user retyping "delete my account" should not
         have to guess whether the quotes are part of it. */
      const phrase = document.createElement("code");
      phrase.textContent = options.requireTyped;
      hint.append("Type ", phrase, " to confirm.");
      form.append(hint);
    }

    form.append(note, actions);
    dialog.append(form);

    /* `submit` rather than a click handler on the button: Enter in the field submits the form, which is what a person
       expects, and the platform handles the focus. */
    form.addEventListener("submit", (event) => {
      const answer = options.bare ? "ok" : input.value.trim();
      if (options.requireTyped) {
        if (answer !== options.requireTyped) {
          /* Kept open rather than closed with an error: the user is mid-task, and closing would lose what they typed. */
          event.preventDefault();
          note.textContent = `That does not match. Type ${options.requireTyped} exactly.`;
          input.focus();
          return;
        }
      } else if (!answer) {
        event.preventDefault();
        note.textContent = "Enter a value.";
        input.focus();
        return;
      }
      resolve(answer);
      dialog.close();
    });

    dialog.addEventListener("cancel", (event) => {
      /* Escape. `preventDefault` is not needed — closing is the point — but the promise must settle. */
      event.preventDefault();
      resolve(null);
      dialog.close();
    });

    dialog.addEventListener("close", () => {
      /* Belt and braces: every path resolves, and `close` can also fire from the platform. Resolving twice is a no-op
         for an already-settled promise, so the first answer wins. */
      resolve(null);
      dialog.remove();
    });

    document.body.append(dialog);
    dialog.showModal();
    if (options.bare) {
      /* Focus lands on the safe choice, so Enter or a stray key press does not remove anything. */
      cancel.focus();
    } else {
      input.focus();
      input.select();
    }
  });
}

/* ── auto-pay ──────────────────────────────────────────────────────── */
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-action='set-autopay']")) {
    button.addEventListener("click", () =>
      withBusy(button, async () => {
        /* Two fields, because a rule has two numbers and a sensible default for each. The threshold is below the amount
           on purpose: a rule that adds less than its trigger fires repeatedly. */
        const below = await ask({
          title: "Automatic top-up",
          label: "Top up when the balance falls to (dollars)",
          value: "10",
          confirm: "Next",
        });
        if (below === null) return;

        const add = await ask({
          title: "Automatic top-up",
          label: `Add this much when the balance reaches $${below} (dollars)`,
          value: "50",
          confirm: "Save",
        });
        if (add === null) return;

        const line = statusLine(button.closest<HTMLElement>(".settings__panel") ?? document.body);
        line.textContent = "Saving…";
        const result = await act("/api/billing/autopay", { belowUsd: Number(below), addUsd: Number(add) });
        line.textContent = result.message;
        if (result.ok) setTimeout(() => location.reload(), 900);
      }),
    );
  }

  /* ── sign out ───────────────────────────────────────────────────────── */
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-action='sign-out']")) {
    button.addEventListener("click", () =>
      withBusy(button, async () => {
        const result = await act("/api/auth/signout", {});
        if (result.ok) location.assign("/signin/");
        else statusLine(button.closest<HTMLElement>(".settings__panel") ?? document.body).textContent = result.message;
      }),
    );
  }

  /* ── delete the account ────────────────────────────────────────────── */
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-action='delete-account']")) {
    button.addEventListener("click", () =>
      withBusy(button, async () => {
        /* One dialog with a typed phrase, rather than a confirm followed by a prompt: two modals for one action is two
           chances to be dismissed by accident, and the phrase is the part that actually prevents a mistake. The copy
           states what is removed and what is kept, because "delete account" alone does not say that billing history
           survives. */
        const typed = await ask({
          title: "Delete your account?",
          label: "Machines, files and any credit left are removed. Billing history is kept for accounting.",
          confirm: "Delete my account",
          requireTyped: "delete my account",
          destructive: true,
        });
        if (typed === null) return;

        const line = statusLine(button.closest<HTMLElement>(".settings__panel") ?? document.body);
        line.textContent = "Deleting…";
        const result = await act("/api/account/delete", { confirm: typed });
        line.textContent = result.message;
        if (result.ok) setTimeout(() => location.assign("/?deleted=1"), 1200);
      }),
    );
  }

  /* ── add credit ─────────────────────────────────────────────────────── */
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-action='topup']")) {
    button.addEventListener("click", () => withBusy(button, () => addCredit(Number(button.dataset.amount ?? "0"), button)));
  }

  /* Any whole-dollar amount in the range. The route checks the same range; this check only saves a round trip and says
     what is wrong next to the field instead of inside the payment dialog. */
  const ownForm = document.querySelector<HTMLFormElement>("[data-topup-own]");
  if (ownForm) {
    const input = ownForm.querySelector<HTMLInputElement>("input[name='amount']")!;
    const submit = ownForm.querySelector<HTMLButtonElement>("button[type='submit']")!;
    input.addEventListener("input", () => input.removeAttribute("aria-invalid"));
    ownForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const line = statusLine(ownForm.closest<HTMLElement>(".box") ?? document.body);
      const usd = Number(input.value.trim());
      const min = Number(input.min);
      const max = Number(input.max);
      if (input.value.trim() === "" || !Number.isInteger(usd) || usd < min || usd > max) {
        line.textContent = `Enter a whole number of dollars from $${min} to $${max.toLocaleString("en-US")}.`;
        line.dataset.tone = "error";
        input.setAttribute("aria-invalid", "true");
        input.focus();
        return;
      }
      input.removeAttribute("aria-invalid");
      delete line.dataset.tone;
      line.textContent = "";
      void withBusy(submit, () => addCredit(usd, submit));
    });
  }

  async function addCredit(usd: number, button: HTMLButtonElement): Promise<void> {
    /* With the payment dialog on the page, adding credit happens inside the app, not on another site. */
    if (openPayDialog(usd)) return;
    const line = statusLine(button.closest<HTMLElement>(".box") ?? document.body);
    line.textContent = "Adding credit…";
    /* The idempotency key is generated per click: two clicks are two payments, one click
       retried by the network is still one. */
    /*
     * **A checkout means leaving the page.** With Stripe configured the route answers with `checkoutUrl`
     * instead of crediting, and the earlier handler showed "Redirecting to Stripe" and then reloaded without
     * going anywhere — a customer clicking $20 and nothing happening. Found by reading the handler against the
     * route it calls, not by a test: the unit tests stop at the route, and the browser test predates checkout.
     */
    const payload = await actWithData("/api/billing/topup", {
      amountUsd: usd,
      idempotencyKey: `ui-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    });

    if (payload.ok && typeof payload.data?.checkoutUrl === "string") {
      line.textContent = "Redirecting to the payment page…";
      /* `location.assign` rather than a link: the session URL is single-use and expires, so it must be followed
         now, not offered as something to open later. */
      window.location.assign(payload.data.checkoutUrl);
      return;
    }

    line.textContent = payload.message;
    if (payload.ok) setTimeout(() => location.reload(), 900);
  }

  /* ── SSH from the customer's own computer: copy the config entry or the command ── */
  const sshStatus = document.querySelector<HTMLElement>("[data-ssh-status]");
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-ssh-copy]")) {
    button.addEventListener("click", async () => {
      const source = document.querySelector<HTMLElement>(button.dataset.sshCopy === "config" ? "[data-ssh-config]" : "[data-ssh-line]");
      try {
        await copyText(source?.textContent ?? "");
        if (sshStatus) sshStatus.textContent = "Copied.";
        /* The status line sits under the whole card, far from the button pressed, so the button says it too. */
        button.textContent = "Copied";
        button.dataset.copied = "";
        setTimeout(() => {
          button.textContent = "Copy";
          delete button.dataset.copied;
        }, 1600);
      } catch {
        if (sshStatus) sshStatus.textContent = "Copy failed. Select the text and copy it by hand.";
      }
    });
  }

  /* ── add a key ──────────────────────────────────────────────────────── */
  for (const form of document.querySelectorAll<HTMLFormElement>("[data-key-form]")) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const machineId = form.dataset.machineId;
      if (!machineId) return;

      const submit = form.querySelector<HTMLButtonElement>("button[type='submit']");
      const line = statusLine(form);
      const data = new FormData(form);
      const publicKey = String(data.get("publicKey") ?? "");
      const deviceLabel = String(data.get("deviceLabel") ?? "").trim();

      if (publicKey.trim().length === 0) {
        line.dataset.tone = "bad";
        line.textContent = "Paste a public key first.";
        return;
      }

      if (submit) {
        await withBusy(submit, async () => {
          line.removeAttribute("data-tone");
          line.textContent = "Checking the key…";
          const result = await act("/api/keys", {
            computerId: machineId,
            publicKey,
            ...(deviceLabel.length > 0 ? { deviceLabel } : {}),
          });
          line.textContent = result.message;
          if (result.ok) {
            setTimeout(() => location.reload(), 700);
          } else {
            /* The server's refusal is the useful part — "that is a private key" — so it stays on screen
               instead of being replaced by a generic failure. */
            line.dataset.tone = "bad";
          }
        });
      }
    });
  }

  /* ── remove a key ───────────────────────────────────────────────────── */
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-action='remove-key']")) {
    button.addEventListener("click", () => {
      const keyId = button.dataset.keyId;
      const machineId = button.dataset.machineId;
      if (!keyId || !machineId) return;

      withBusy(button, async () => {
        /* Removing a key does not touch any data, but it locks the holder out if it was their only key. One question, in
           the same dialog as the other destructive actions rather than the browser's own box, and the wording says what
           stops working. */
        const answer = await ask({
          title: "Remove this key?",
          label: "Anyone using it loses access to this computer.",
          confirm: "Remove key",
          destructive: true,
          bare: true,
        });
        if (answer === null) return;

        const line = statusLine(button.closest<HTMLElement>(".keys__item") ?? button);
        /* POST, not DELETE: this project puts destructive actions behind POST because some proxies and
        forms cannot send DELETE. `machines/:id/delete` set that convention first. */
        const result = await act(`/api/keys/${keyId}/delete?computerId=${encodeURIComponent(machineId)}`);
        line.textContent = result.message;
        if (result.ok) setTimeout(() => location.reload(), 700);
        else line.dataset.tone = "bad";
      });
    });
  }

}
