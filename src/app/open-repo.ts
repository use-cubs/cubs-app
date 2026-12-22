/**
 * Open in Cubs, the app's half. The /open/ page sends a visitor here with `?clone=github.com/o/r`, and also leaves the
 * link in this browser (open-repo-core's PENDING_KEY) so it survives signing in, which lands on /app/ without the query.
 *
 * The link is read with parseRepoLink and shown in a dialog with the exact line that will run. Nothing is typed into a
 * terminal until the person presses Clone. With no computer open, the dialog lists the account's computers to pick from;
 * on a computer that is not running yet, Clone waits: the link stays in the
 * browser for half an hour, and starting the computer reloads this page, which asks again.
 */
import { PENDING_KEY, openCloneLine, parseRepoLink, readPending, type RepoLink } from "./open-repo-core.ts";

function store(link: RepoLink | null): void {
  try {
    if (link) localStorage.setItem(PENDING_KEY, JSON.stringify({ repo: `${link.host}/${link.path}`, at: Date.now() }));
    else localStorage.removeItem(PENDING_KEY);
  } catch {
    /* storage off: the link lasts as long as this page */
  }
}

function stored(): string | null {
  try {
    return localStorage.getItem(PENDING_KEY);
  } catch {
    return null;
  }
}

export function wireOpenRepo(): void {
  const dialog = document.querySelector<HTMLDialogElement>("[data-clone-dialog]");
  if (!dialog) return;

  /* A link in the address comes first and replaces any older one; the query is then taken off so a reload does not ask twice. */
  const here = new URL(location.href);
  const fromQuery = parseRepoLink(here.searchParams.get("clone"));
  if (here.searchParams.has("clone")) {
    here.searchParams.delete("clone");
    history.replaceState(history.state, "", here.pathname + here.search + here.hash);
  }
  if (fromQuery) store(fromQuery);
  const link = fromQuery ?? readPending(stored(), Date.now());
  if (!link) {
    store(null);
    return;
  }

  const state = dialog.dataset.cloneState;
  const line = openCloneLine(link);
  dialog.querySelector("[data-clone-name]")!.textContent = link.name;
  dialog.querySelector("[data-clone-path]")!.textContent = link.path;
  dialog.querySelector("[data-clone-host]")!.textContent = link.host;
  dialog.querySelector("[data-clone-line]")!.textContent = line;
  const source = dialog.querySelector<HTMLAnchorElement>("[data-clone-source]")!;
  source.href = link.url;
  const go = dialog.querySelector<HTMLButtonElement>("[data-clone-go]")!;
  const later = dialog.querySelector<HTMLButtonElement>("[data-clone-later]")!;
  const why = dialog.querySelector<HTMLElement>(`[data-clone-why="${state}"]`);
  if (why) why.hidden = false;
  go.disabled = state !== "ready";
  later.hidden = state === "ready";

  go.addEventListener("click", () => {
    store(null);
    dialog.close();
    document.dispatchEvent(new CustomEvent("cubs:workspace", { detail: { act: "terminal", run: line, title: link.name, numberIfTaken: true } }));
  });
  dialog.querySelector("[data-clone-cancel]")!.addEventListener("click", () => {
    store(null);
    dialog.close();
  });
  later.addEventListener("click", () => dialog.close());
  /* Escape: on a running computer it means no, so the link is dropped; otherwise it waits like Later. */
  dialog.addEventListener("cancel", () => {
    if (state === "ready") store(null);
  });
  dialog.showModal();
}
