/**
 * Agents & Tools: its two tabs (Agents, Tools) and the search over the agent list.
 *
 * The list itself is drawn by the server from `src/data/agents.ts`; this only shows and hides. Nothing here talks to the
 * computer: install and run are not wired until the catalog is approved (see the data file).
 */

/** Show one tab and hide the others. A name with no panel does nothing, so a stray attribute cannot blank the page. */
export function showAgentsTab(name: string): void {
  const panels = [...document.querySelectorAll<HTMLElement>("[data-apanel]")];
  if (!panels.some((panel) => panel.dataset.apanel === name)) return;
  for (const panel of panels) panel.hidden = panel.dataset.apanel !== name;
  for (const tab of document.querySelectorAll<HTMLElement>(".tabs [data-atab]")) {
    const on = tab.dataset.atab === name;
    tab.classList.toggle("is-active", on);
    if (on) tab.setAttribute("aria-current", "true");
    else tab.removeAttribute("aria-current");
  }
}

/** Whether a name matches what was typed: every word typed must appear in it, in any order, ignoring case. */
export function matches(name: string, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = name.toLowerCase();
  return words.every((word) => haystack.includes(word));
}

function filterAgents(query: string): void {
  let shown = 0;
  let total = 0;
  for (const group of document.querySelectorAll<HTMLElement>("[data-agent-group]")) {
    let inGroup = 0;
    const rows = group.querySelectorAll<HTMLElement>("[data-agent-row]");
    for (const row of rows) {
      total += 1;
      const on = matches(row.dataset.name ?? "", query);
      row.hidden = !on;
      if (on) inGroup += 1;
    }
    group.hidden = inGroup === 0;
    const count = group.querySelector<HTMLElement>("[data-group-count]");
    if (count) count.textContent = String(inGroup);
    shown += inGroup;
  }
  const label = document.querySelector<HTMLElement>("[data-agent-count]");
  if (label) label.textContent = query.trim() ? `${shown} of ${total}` : `${total} agents`;
  const none = document.querySelector<HTMLElement>("[data-agent-none]");
  if (none) none.hidden = shown !== 0;
}

export function wireAgents(): void {
  /* The tab is kept in the address (#keys/tools), like Settings' tabs, so a reload returns to the tab the person was on. */
  const [view, saved] = location.hash.slice(1).split("/");
  if (view === "keys" && saved) showAgentsTab(saved);

  document.addEventListener("click", (event) => {
    /* Install: a terminal opens on the computer and the vendor's installer is typed into it and run. The command is the
       one the server drew from the catalog; nothing a person types is ever run this way. */
    const run = (event.target as HTMLElement).closest?.<HTMLButtonElement>("[data-run-agent]");
    if (run && !run.disabled) {
      /* The button sits inside the row's summary: without this the same click would also open or close the row. */
      event.preventDefault();
      /* The window asks how the agent will be used, then installs in a terminal (src/app/connect.ts). The command is still
         the one the server drew onto this button. */
      const command = run.dataset.command ?? "";
      if (command) {
        const tile = run.closest(".arow")?.querySelector(".arow__tile") ?? null;
        document.dispatchEvent(new CustomEvent("cubs:connect", { detail: { id: run.dataset.runAgent ?? "", command, tile } }));
      }
      return;
    }
    const tab = (event.target as HTMLElement).closest?.<HTMLElement>("[data-atab]");
    if (!tab) return;
    const name = tab.dataset.atab ?? "";
    showAgentsTab(name);
    history.replaceState(null, "", `${location.pathname}${location.search}#keys/${name}`);
  });
  document.querySelector<HTMLInputElement>("[data-agent-search]")?.addEventListener("input", (event) => {
    filterAgents((event.target as HTMLInputElement).value);
  });
}
