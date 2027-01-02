/** The Usage page: graphs of the computer, what was spent per day, and the two rules that pause it. */
import { barChart, lineChart, type Point } from "./wb-chart.ts";
import { busy, call, el, page, say } from "./wb-core.ts";

interface Held { why: "program" | "background" | "port" | "ssh" | "schedule" | "domain" | "cubit"; program?: string; terminal?: string }
interface Usage {
  range: "day" | "week";
  running: boolean;
  samples: { at: number; cpu: number | null; memory: number; disk: number }[];
  latest: { cpu: number | null; memUsedMb: number; memTotalMb: number; diskUsedMb: number; diskTotalMb: number } | null;
  days: { day: string; micro: number; thisMicro: number }[];
  limit: { limitMicro: number | null; spentMicro: number };
  idlePauseMinutes: number | null;
  idle: { quiet: number; held: Held | null } | null;
  pausedBy: "idle" | "daily_limit" | null;
}

export const dollars = (micro: number) => {
  const usd = micro / 1e6;
  return `$${usd.toFixed(usd === 0 || usd >= 0.01 ? 2 : 4)}`;
};
/** What the limit's field shows. The server keeps whole cents. */
const inField = (micro: number | null) => (micro === null ? "" : (micro / 1e6).toFixed(2));
const gigabytes = (mb: number) => `${(mb / 1024).toFixed(mb < 10240 ? 1 : 0)} GB`;
const percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((100 * part) / whole)}%` : "0%");

/** Why the computer is not counted as idle, in words. */
export function heldWords(held: Held): string {
  if (held.why === "program") return `${held.program || "a program"} is running in ${held.terminal ? `the terminal “${held.terminal}”` : "a terminal"}`;
  if (held.why === "background") return `${held.program || "a program"} is running in the background`;
  if (held.why === "port") return `${held.program || "a program"} is listening on a port`;
  if (held.why === "ssh") return "someone is connected over SSH";
  if (held.why === "schedule") return "it has a schedule";
  if (held.why === "cubit") return "its Cubit is open to visitors";
  return "it has a domain";
}

export function wireUsage(): void {
  page("usage", ({ root, id, note }) => {
    const charts = root.querySelector<HTMLElement>("[data-use-charts]")!;
    const spend = root.querySelector<HTMLElement>("[data-use-spend]")!;
    const idleForm = root.querySelector<HTMLFormElement>("[data-use-idle]")!;
    const idleSay = root.querySelector<HTMLElement>("[data-use-idle-status]")!;
    const pick = idleForm.elements.namedItem("minutes") as HTMLSelectElement;
    const limitForm = root.querySelector<HTMLFormElement>("[data-use-limit]")!;
    const limitSay = root.querySelector<HTMLElement>("[data-use-limit-status]")!;
    const usd = limitForm.elements.namedItem("usd") as HTMLInputElement;
    const off = root.querySelector<HTMLButtonElement>("[data-use-limit-off]")!;
    const ranges = [...root.querySelectorAll<HTMLButtonElement>("[data-use-range]")];
    let range = "day";
    let shown: Usage | null = null;

    async function load(): Promise<void> {
      const wanted = range;
      const got = await call<Usage>(`/api/machines/${id}/usage?range=${wanted}`);
      if (wanted !== range) return;
      if (!got.ok) return note(got.error.message, "bad");
      shown = got.data;
      note(shown.pausedBy === "idle" ? "This computer was paused because nothing was happening on it. Start it when you need it." : shown.pausedBy === "daily_limit" ? "This computer was paused because the daily limit was reached. Raise the limit below to start it today." : "");
      draw();
    }

    function draw(): void {
      if (!shown) return;
      const { samples, latest } = shown;
      const to = Date.now(), from = to - (shown.range === "day" ? 24 : 168) * 3_600_000;
      const when = (at: number) => new Date(at).toLocaleString("en-US", shown!.range === "day" ? { hour: "2-digit", minute: "2-digit", hour12: false } : { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
      const gap = shown.range === "day" ? 11 * 60_000 : 65 * 60_000;
      const chart = (name: string, now: string, of: string, points: Point[]) => {
        const card = el("div", "wb-card wb-chart", el("p", "wb-chart__label", name), el("p", "wb-chart__value", now, el("span", "wb-chart__of", of)));
        card.append(lineChart(card, points, from, to, gap, when, name));
        return card;
      };
      charts.replaceChildren(
        chart("CPU", latest && latest.cpu !== null ? `${Math.round(latest.cpu)}%` : "–", latest ? "" : shown.running ? "first reading within 5 minutes" : "not running", samples.map((s) => ({ at: s.at, value: s.cpu }))),
        chart("Memory", latest ? percent(latest.memUsedMb, latest.memTotalMb) : "–", latest ? `${gigabytes(latest.memUsedMb)} of ${gigabytes(latest.memTotalMb)}` : "", samples.map((s) => ({ at: s.at, value: s.memory }))),
        chart("Disk", latest ? percent(latest.diskUsedMb, latest.diskTotalMb) : "–", latest ? `${gigabytes(latest.diskUsedMb)} of ${gigabytes(latest.diskTotalMb)}` : "", samples.map((s) => ({ at: s.at, value: s.disk }))),
      );
      drawSpend();
      if (document.activeElement !== pick) pick.value = String(shown.idlePauseMinutes ?? "");
      sayIdle();
      if (document.activeElement !== usd) usd.value = inField(shown.limit.limitMicro);
      off.hidden = shown.limit.limitMicro === null;
      if (limitSay.textContent === "" && shown.limit.limitMicro !== null) say(limitSay, `${dollars(shown.limit.spentMicro)} of ${dollars(shown.limit.limitMicro)} spent today.`);
    }

    function drawSpend(): void {
      const { days, limit } = shown!;
      const label = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
      const today = days.at(-1)?.micro ?? 0, total = days.reduce((sum, day) => sum + day.micro, 0);
      const table = el("table", "wb-table", el("thead", "", el("tr", "", el("th", "", "Day (UTC)"), el("th", "wb-num", "This computer"), el("th", "wb-num", "All computers"))));
      table.append(el("tbody", "", ...[...days].reverse().map((day) => el("tr", "", el("td", "", label(day.day)), el("td", "wb-num", dollars(day.thisMicro)), el("td", "wb-num", dollars(day.micro))))));
      const more = el("details", "wb-more", el("summary", "", "Show as a table"), table);
      more.open = spend.querySelector("details")?.open ?? false;
      spend.classList.add("wb-chart");
      spend.replaceChildren(el("p", "wb-chart__label", "Spent today, all your computers"), el("p", "wb-chart__value", dollars(today), el("span", "wb-chart__of", `${dollars(total)} in the last ${days.length} days`)));
      if (spend.clientWidth === 0) return;
      spend.append(
        barChart(spend, days.map((day) => ({ label: label(day.day), value: day.micro, tip: `${dollars(day.micro)}${day.thisMicro === day.micro ? "" : `, ${dollars(day.thisMicro)} on this computer`}` })), limit.limitMicro, dollars, spend.clientWidth - 34),
        more,
      );
    }

    function sayIdle(): void {
      const { idlePauseMinutes, idle, running } = shown!;
      if (idlePauseMinutes === null || !running) return say(idleSay, "");
      if (!idle) return say(idleSay, "On. The first check is within 5 minutes.");
      if (idle.held) return say(idleSay, `On, but it stays running now: ${heldWords(idle.held)}.`);
      const left = Math.max(0, idlePauseMinutes - Math.floor(idle.quiet / 60));
      say(idleSay, left <= 5 ? "On. It is idle and will be paused in a few minutes." : `On. Quiet for ${Math.floor(idle.quiet / 60)} of ${idlePauseMinutes} minutes.`);
    }

    pick.addEventListener("change", async () => {
      const got = await call<{ idlePauseMinutes: number | null }>(`/api/machines/${id}/usage`, "PATCH", { idlePauseMinutes: pick.value === "" ? null : Number(pick.value) });
      if (!got.ok) {
        pick.value = String(shown?.idlePauseMinutes ?? "");
        return say(idleSay, got.error.message, "bad");
      }
      if (shown) Object.assign(shown, { idlePauseMinutes: got.data.idlePauseMinutes, idle: null });
      say(idleSay, got.data.idlePauseMinutes === null ? "Off. It runs until you pause it." : "On. The first check is within 5 minutes.");
    });

    async function saveLimit(value: number | null, from: HTMLButtonElement): Promise<void> {
      const got = await busy(from, "Saving…", () => call<{ limit: Usage["limit"] }>("/api/usage/limit", "PUT", { usd: value }));
      if (!got.ok) return say(limitSay, got.error.message, "bad");
      const { limitMicro, spentMicro } = got.data.limit;
      if (shown) shown.limit = got.data.limit;
      usd.value = inField(limitMicro);
      say(limitSay, limitMicro === null ? "No limit." : spentMicro >= limitMicro ? `Saved. You have already spent ${dollars(spentMicro)} today, so your computers will be paused within a minute.` : `Saved. ${dollars(spentMicro)} of ${dollars(limitMicro)} spent today.`);
      off.hidden = limitMicro === null;
      if (shown) drawSpend();
    }
    limitForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const typed = usd.value.trim().replace(/^\$/, "").replace(",", ".");
      if (typed === "" || !Number.isFinite(Number(typed))) return say(limitSay, "Type an amount in dollars, like 2.50.", "bad");
      void saveLimit(Number(typed), limitForm.querySelector<HTMLButtonElement>("[type=submit]")!);
    });
    off.addEventListener("click", () => void saveLimit(null, off));
    idleForm.addEventListener("submit", (event) => event.preventDefault());

    for (const tab of ranges) {
      tab.addEventListener("click", () => {
        range = tab.dataset.useRange!;
        for (const other of ranges) other.setAttribute("aria-pressed", String(other === tab));
        void load();
      });
    }
    /* The bars are drawn at the card's real width, so their text keeps its size. */
    let width = 0;
    new ResizeObserver(() => {
      if (spend.clientWidth === width || !shown) return;
      width = spend.clientWidth;
      drawSpend();
    }).observe(spend);
    setInterval(() => {
      if (!root.hidden && document.visibilityState === "visible") void load();
    }, 60_000);
    return { load: () => void load() };
  });
}
