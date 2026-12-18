/**
 * Price UI binding.
 *
 * One implementation for every size picker on the site. The home page and the
 * pricing page must show the same numbers for the same slider position — if each
 * page carried its own copy of this loop, the two would drift the first time a
 * label changed, and the price table would only be true on one of them.
 *
 * Markup contract, so the markup stays plain HTML:
 *   <div data-size-picker>
 *     <input data-vcpu type="range" ...>   value = index among sizes()
 *     [data-out="vcpu|ram|ssd|month|hour|paused"]   -> text
 *     [data-hero-vcpu|ram|ssd|month|hour|paused]    -> optional mirror
 *   </div>
 *
 * Anything absent is skipped rather than throwing: the pricing page has no hero
 * plate, and the home page has no pricing table.
 */
import { sizes, formatHourly } from "../../brand.config";

type Row = ReturnType<typeof sizes>[number];

const reduceMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function setAll(root: ParentNode, selector: string, text: string) {
  for (const node of root.querySelectorAll<HTMLElement>(selector)) {
    if (node.textContent === text) continue;
    node.textContent = text;
    /* A figure that changed rises a few pixels into place, so a new price reads as new rather than flickering. */
    if (!reduceMotion() && typeof node.animate === "function") {
      node.animate([{ opacity: 0.25, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    }
  }
}

/** The slider's value is the position among the sizes on offer, not a vCPU count. */
function render(picker: HTMLElement, index: number) {
  const all = sizes();
  const at = Math.min(Math.max(index, 0), all.length - 1);
  const row: Row = all[at];

  /* The rail: how far the fill reaches, which dots are lit, which size label is white. */
  picker.style.setProperty("--t", String(all.length > 1 ? at / (all.length - 1) : 0));
  for (const stop of picker.querySelectorAll<HTMLElement>("[data-stop]")) {
    const position = Number(stop.dataset.stop);
    stop.classList.toggle("is-on", position <= at);
    stop.classList.toggle("is-current", position === at);
  }

  const table: Record<string, string> = {
    vcpu: String(row.vcpus),
    ram: `${row.ramGb} GB`,
    ssd: `${row.ssdGb} GB`,
    /* Number only, for the big-spec layout that puts the unit in its own span. */
    "ram-num": String(row.ramGb),
    "ssd-num": String(row.ssdGb),
    month: `$${row.runningMonth}`,
    hour: formatHourly(row.runningHour),
    paused: `$${row.pausedMonth}`,
    /* Where the copy says "per second", it should come from the same place. */
    second: `$${row.runningSecond.toFixed(7)}`,
  };
  for (const [key, text] of Object.entries(table)) {
    setAll(picker, `[data-out="${key}"]`, text);
  }

  /* Hero plate mirror: it can live outside the picker element, so search the
     document. Only the home page has one. */
  const hero: Record<string, string> = {
    "[data-hero-vcpu]": `${row.vcpus} vCPU`,
    "[data-hero-ram]": `${row.ramGb} GB`,
    "[data-hero-ssd]": `${row.ssdGb} GB SSD`,
    "[data-hero-month]": `$${row.runningMonth} / month`,
    "[data-hero-hour]": `${formatHourly(row.runningHour)} / hour`,
    "[data-hero-paused]": `$${row.pausedMonth} / month`,
  };
  for (const [selector, text] of Object.entries(hero)) {
    const node = document.querySelector<HTMLElement>(selector);
    if (node) node.textContent = text;
  }

  const output = picker.querySelector<HTMLOutputElement>("[data-vcpu-out]");
  if (output) output.textContent = `${row.vcpus} vCPU`;
  const range = picker.querySelector<HTMLInputElement>("[data-vcpu]");
  if (range) range.setAttribute("aria-valuetext", `${row.vcpus} vCPU`);
}

export function bindSizePickers() {
  for (const picker of document.querySelectorAll<HTMLElement>("[data-size-picker]")) {
    const input = picker.querySelector<HTMLInputElement>("[data-vcpu]");
    if (!input) continue;
    render(picker, Number(input.value));
    input.addEventListener("input", () => render(picker, Number(input.value)));
    /* Clicking a size under the rail moves the slider there, through the same input event a drag sends. */
    for (const go of picker.querySelectorAll<HTMLElement>("[data-stop-go]")) {
      go.addEventListener("click", () => {
        input.value = go.dataset.stopGo ?? input.value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    }
  }
}
