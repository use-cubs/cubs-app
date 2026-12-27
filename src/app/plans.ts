/** The Plans part of the Credit page (src/components/Plans.astro): the length, the dialog that buys, and renewal. */
import type { PlanOffer } from "../lib/billing/plan-catalog.ts";
import { busy, call, el, say } from "./wb-core.ts";
import { goTo } from "./shell.ts";

interface Data {
  offers: Record<string, PlanOffer>;
  usableMicro: number;
  computers: { id: string; name: string; vcpus: number }[];
  minTopupUsd: number;
}

/* What was being bought when credit had to be added or the person had to sign in first, so the page can go on with it after.
   The pricing page writes the same key, with `ask` because nobody has seen the dialog yet. */
const WAITING = "cubs-plan";
const DAY = 86_400_000;
const dollars = (micro: number) => `$${(micro / 1e6).toFixed(2)}`;
const length = (months: number) => (months === 1 ? "1 month" : `${months} months`);

export function wirePlans(pay: (usd: number) => boolean): void {
  const root = document.querySelector<HTMLElement>("[data-plans]");
  if (!root) return;
  const data = JSON.parse(root.dataset.planData ?? "{}") as Data;
  const at = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-plan-${name}]`)!;
  const dialog = at<HTMLDialogElement>("dialog"), go = at<HTMLButtonElement>("go"), error = at("error"), status = at("status");
  const radios = [...root.querySelectorAll<HTMLInputElement>("input[name='plan-months']")];
  const months = () => Number(radios.find((r) => r.checked)?.value ?? 1);

  const draw = (): void => {
    for (const price of root.querySelectorAll<HTMLElement>("[data-plan-price]")) {
      const offer = data.offers[`${price.dataset.planPrice}-${months()}`]!;
      price.textContent = `$${offer.monthUsd}`;
      root.querySelector(`[data-plan-total="${offer.kind}"]`)!.textContent = offer.months === 1 ? "Paid monthly" : `$${offer.monthUsd * offer.months} for ${length(offer.months)}, paid at once`;
    }
  };
  for (const radio of radios) radio.addEventListener("change", draw);

  let chosen: PlanOffer | null = null;
  const missing = () => Math.max(0, (chosen?.totalMicro ?? 0) - data.usableMicro);
  const computer = () => dialog.querySelector<HTMLInputElement>("input[name='plan-computer']:checked")?.value ?? "";

  const open = (kind: string, wanted = ""): void => {
    chosen = data.offers[`${kind}-${kind === "plus" ? 1 : months()}`] ?? null;
    if (!chosen) return;
    const offer = chosen;
    at("title").textContent = offer.kind === "plus" ? "Add Plus" : `Choose ${offer.name}`;
    at("term").textContent = `${offer.name}, ${length(offer.months)}`;
    at("sum").textContent = dollars(offer.totalMicro);
    at("for").hidden = offer.vcpus === null;
    const fits = data.computers.filter((c) => c.vcpus === offer.vcpus);
    const choices = [...fits.map((c) => ({ value: c.id, label: c.name })), { value: "", label: `A new ${offer.vcpus} vCPU computer` }];
    at("choices").replaceChildren(
      ...choices.map(({ value, label }, i) => {
        const input = el("input");
        input.type = "radio";
        input.name = "plan-computer";
        input.value = value;
        input.checked = wanted ? value === wanted : i === 0;
        return el("label", "pl-dlg__choice", input, label);
      }),
    );
    const short = missing() > 0;
    at("missing-row").hidden = !short;
    at("topup-note").hidden = !short;
    at("missing").textContent = dollars(missing());
    go.textContent = short ? "Add credit" : `Pay ${dollars(offer.totalMicro)} from credit`;
    say(error, "");
    if (!dialog.open) dialog.showModal();
  };

  for (const button of root.querySelectorAll<HTMLButtonElement>("[data-plan-buy]")) button.addEventListener("click", () => open(button.dataset.planBuy!));
  at("cancel").addEventListener("click", () => dialog.close());

  at<HTMLFormElement>("form").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!chosen) return;
    const offer = chosen;
    if (missing() > 0) {
      const usd = Math.max(data.minTopupUsd, Math.ceil(missing() / 1e6));
      localStorage.setItem(WAITING, JSON.stringify({ kind: offer.kind, months: offer.months, computer: computer(), at: Date.now() }));
      dialog.close();
      if (!pay(usd)) say(status, "Adding credit is not available right now.", "bad");
      return;
    }
    void busy(go, "Paying…", async () => {
      const computerId = offer.vcpus === null ? null : computer() || null;
      const result = await call<{ plan: { id: string } }>("/api/plans", "POST", { plan: offer.kind, months: offer.months, computerId });
      if (!result.ok) return say(error, result.error.message, "bad");
      localStorage.removeItem(WAITING);
      /* A plan for a new computer goes straight on to making it. */
      if (offer.vcpus !== null && !computerId) location.assign(`/app/?new=1&size=${offer.vcpus}`);
      else location.reload();
    });
  });

  for (const row of root.querySelectorAll<HTMLElement>("[data-plan]")) {
    const change = async (body: unknown): Promise<void> => {
      const result = await call(`/api/plans/${row.dataset.plan}`, "PATCH", body);
      if (result.ok) location.reload();
      else say(status, result.error.message, "bad");
    };
    const renew = row.querySelector<HTMLButtonElement>("[data-plan-renew]")!;
    renew.addEventListener("click", () => void busy(renew, "Saving…", () => change({ renew: renew.dataset.planRenew === "on" })));
    const move = row.querySelector<HTMLSelectElement>("[data-plan-move]");
    move?.addEventListener("change", () => {
      if (move.value) void change({ computerId: move.value });
    });
  }

  /* `?plan=pro&months=3` from the pricing page, or the plan credit was just added for. */
  const params = new URLSearchParams(location.search);
  let wanted: { kind: string; months: number; computer?: string; ask?: boolean; at?: number } | null = null;
  if (params.has("plan")) {
    wanted = { kind: params.get("plan")!, months: Number(params.get("months") ?? 1) };
    params.delete("plan");
    params.delete("months");
    history.replaceState(null, "", `${location.pathname}${params.size ? `?${params}` : ""}${location.hash}`);
  } else {
    try {
      wanted = JSON.parse(localStorage.getItem(WAITING) ?? "null");
    } catch { /* not ours */ }
    const offer = wanted ? data.offers[`${wanted.kind}-${wanted.months}`] : undefined;
    const old = Date.now() - (wanted?.at ?? 0) > DAY;
    /* The payment has not arrived yet: the next load looks again. */
    if (offer && !old && !wanted?.ask && data.usableMicro < offer.totalMicro) return;
    if (!offer || old) wanted = null;
  }
  localStorage.removeItem(WAITING);
  if (!wanted || !data.offers[`${wanted.kind}-${wanted.months}`]) return;
  /* Plus that the account already has is not offered again. */
  if (!root.querySelector(`[data-plan-buy="${wanted.kind}"]:not(:disabled)`)) return;
  for (const radio of radios) radio.checked = Number(radio.value) === wanted.months;
  draw();
  goTo("billing");
  open(wanted.kind, wanted.computer);
}
