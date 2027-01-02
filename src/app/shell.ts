/**
 * App shell behaviour: a sidebar that can be hidden, and one view showing at a time.
 *
 * The window is a sidebar on the left (the list of computers, or one computer's own menu) and one view on the right (the
 * computer, its files, billing, or a blank page with the logo when no computer is open). Settings is a window over it. Which views exist and which one starts visible is decided by the server,
 * from what this account really holds; this file only switches between them.
 *
 * Keyboard follows the platform: Ctrl outside macOS, Command on it. The table is data (`hotkeys.ts`), so the Hotkeys
 * list in Settings shows exactly what the handlers below do.
 */
import { closeTopLayer, currentZoom, restoreZoom, zoom, ZOOM_MAX, ZOOM_MIN } from "./dialogs";

const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const mod = isMac ? "metaKey" : "ctrlKey";

let sidebarOpen = true;

function renderSidebar(): void {
  /* The attribute belongs on the app root, which is what the CSS selector reads. Setting it on <html> instead left
     every toggle a no-op that looked correct in the DOM inspector. */
  const root = document.querySelector<HTMLElement>("[data-app]");
  if (root) root.dataset.sidebar = sidebarOpen ? "open" : "closed";
  for (const button of document.querySelectorAll<HTMLElement>("[data-act='toggle-sidebar']")) {
    button.setAttribute("aria-expanded", sidebarOpen ? "true" : "false");
  }
}

/* Settings shows the text size as a percentage, and A− / A+ stop at the ends of the range. */
function renderZoom(): void {
  const value = currentZoom();
  for (const out of document.querySelectorAll<HTMLElement>("[data-zoom-value]")) out.textContent = `${Math.round(value * 100)}%`;
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-act='zoom-out']")) button.disabled = value <= ZOOM_MIN;
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-act='zoom-in']")) button.disabled = value >= ZOOM_MAX;
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-act='zoom-reset']")) button.disabled = value === 1;
}

function toggleSidebar(): void {
  sidebarOpen = !sidebarOpen;
  renderSidebar();
}

/* On a phone the sidebar sits above the page and fills the first screen, so a page picked from it would open out of
   sight. There it starts closed while a computer is open, and closes once something in it is picked. */
const phone = window.matchMedia("(max-width: 860px)");

function closeSidebarOnPhone(): void {
  if (!phone.matches || !sidebarOpen) return;
  sidebarOpen = false;
  renderSidebar();
  window.scrollTo({ top: 0 });
}

/* The pages that replace the workspace: they get the bar with the computer's name and a way back. */
const WORKBENCH = ["backup-agent", "fork", "make", "cubit", "raise", "point", "race", "crew", "live", "changes", "github", "database", "domains", "secrets", "usage"];
const ABOUT_THE_COMPUTER = new Set(["machine", "keys", ...WORKBENCH]);

/**
 * Show one view and hide the rest. A name with no view behind it does nothing, so a stray `data-panel` can never leave
 * the window blank.
 */
export function showView(name: string): void {
  const views = [...document.querySelectorAll<HTMLElement>("[data-view]")];
  if (!views.some((view) => view.dataset.view === name)) return;
  for (const view of views) view.hidden = view.dataset.view !== name;
  /* The bar with the computer's name and its Start or Pause belongs to the pages about that computer, and to no other. */
  const aboutIt = ABOUT_THE_COMPUTER.has(name);
  const bar = document.querySelector<HTMLElement>("[data-mbar]");
  if (bar) bar.hidden = !aboutIt;
  /* Its way back and its Pause or Start sit in the top bar, shown on the same pages. */
  for (const control of document.querySelectorAll<HTMLElement>("[data-machine-ctl]")) control.hidden = !aboutIt;
  /* No screen is the current one while another page is showing. */
  for (const strip of document.querySelectorAll<HTMLElement>("[data-screenbar]")) strip.dataset.away = name === "workspace" ? "false" : "true";
  for (const control of document.querySelectorAll<HTMLElement>("[data-panel]")) {
    const on = control.dataset.panel === name;
    control.classList.toggle("is-active", on);
    if (on) control.setAttribute("aria-current", "page");
    else control.removeAttribute("aria-current");
  }
  /* The workbench pages (wb-core.ts) read what they show when they are opened. */
  document.dispatchEvent(new CustomEvent("cubs:view", { detail: name }));
}

/** Show a page and remember it in the address, as a click on a menu entry does. */
export function goTo(name: string): void {
  showView(name);
  remember(name);
}

/* Addresses saved before the tabs were renamed (#settings/display) still land on the same things. */
const OLD_TABS: Record<string, string> = { display: "appearance" };

/** Show one Settings tab and hide the others. */
function showTab(wanted: string): void {
  const name = OLD_TABS[wanted] ?? wanted;
  const tabs = [...document.querySelectorAll<HTMLElement>("[data-stab]")];
  if (!tabs.some((tab) => tab.dataset.stab === name)) return;
  for (const tab of tabs) {
    const on = tab.dataset.stab === name;
    tab.classList.toggle("is-active", on);
    if (on) tab.setAttribute("aria-current", "true");
    else tab.removeAttribute("aria-current");
  }
  for (const section of document.querySelectorAll<HTMLElement>("[data-spanel]")) section.hidden = section.dataset.spanel !== name;
}

const settingsDialog = () => document.querySelector<HTMLDialogElement>("[data-settings-dialog]");
const currentTab = () => document.querySelector<HTMLElement>("[data-stab].is-active")?.dataset.stab;
const currentView = () => document.querySelector<HTMLElement>("[data-view]:not([hidden])")?.dataset.view ?? "";

/** Open the Settings window, on a tab when one is named, else on the one last shown. */
export function openSettings(tab?: string): void {
  const dialog = settingsDialog();
  if (!dialog) return;
  if (tab) showTab(tab);
  if (!dialog.open) dialog.showModal();
  /* On a phone the tabs are one row that scrolls. In its middle the chosen one stays in sight when the fonts come late. */
  dialog.querySelector("[data-stab].is-active")?.scrollIntoView({ inline: "center", block: "nearest" });
  remember("settings", currentTab());
}

/* The page the person is on is kept in the address (#terminal, #billing, #settings/display), so a reload, such as the one
   after a key is added or a computer is started, returns to it instead of the first page. The computer itself is already
   in the address as ?c=. The form that makes a computer and the sign-in note are not remembered: they depend on the account,
   not on a choice. The default page leaves the address clean. */
const REMEMBERED = new Set(["machine", "keys", "billing", "settings", ...WORKBENCH]);

function remember(view: string, tab?: string): void {
  if (!REMEMBERED.has(view)) {
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    return;
  }
  history.replaceState(null, "", `${location.pathname}${location.search}#${view}${tab ? `/${tab}` : ""}`);
}

function restore(): void {
  const start = document.querySelector<HTMLElement>("[data-app]")?.dataset.start, [view, tab] = location.hash.slice(1).split("/");
  /* Settings is a window over any page, so a link to it, such as the Telegram bot's, needs no open computer. */
  if (view === "settings" && start !== "signin") return openSettings(tab);
  /* Only where the server chose the default computer page: a person who was sent to the create form, or to sign in,
     stays there whatever the address says. */
  if (start !== "machine" || !view || !REMEMBERED.has(view)) return;
  showView(view);
}

export function bootShell(): void {
  if (phone.matches && document.querySelector("[data-ws]")) sidebarOpen = false;
  renderSidebar();
  document.addEventListener("cubs:show-terminal", closeSidebarOnPhone);
  /* Closing Settings (Esc, the close button, a click outside it) puts the address back on the page underneath. */
  const dialog = settingsDialog();
  dialog?.addEventListener("close", () => remember(currentView()));
  dialog?.addEventListener("click", (event) => {
    if (event.target === dialog || (event.target as HTMLElement).closest?.("[data-settings-close]")) dialog.close();
  });
  document.addEventListener("cubs:zoom", renderZoom);
  restoreZoom();
  renderZoom();
  restore();
  /* Highlight the menu entry for whichever page is showing. */
  const showing = document.querySelector<HTMLElement>("[data-view]:not([hidden])")?.dataset.view;
  if (showing) showView(showing);

  document.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    if (!target.closest) return;
    if (target.closest(".side [data-panel], .side [data-ws-act]")) closeSidebarOnPhone();

    const panel = target.closest<HTMLElement>("[data-panel]");
    if (panel) {
      event.preventDefault();
      const name = panel.dataset.panel ?? "";
      if (name === "settings") {
        openSettings();
        return;
      }
      /* A link inside Settings to another page closes the window on the way. */
      if (settingsDialog()?.open) settingsDialog()?.close();
      showView(name);
      remember(name);
      return;
    }

    /* Settings has its own tabs (Account, Appearance, Hotkeys). */
    const stab = target.closest<HTMLElement>("[data-stab]");
    if (stab) {
      const name = stab.dataset.stab ?? "";
      showTab(name);
      remember("settings", name);
      return;
    }

    const act = target.closest<HTMLElement>("[data-act]")?.dataset.act;
    if (act === "toggle-sidebar") toggleSidebar();
    else if (act === "zoom-in") zoom(1);
    else if (act === "zoom-out") zoom(-1);
    else if (act === "zoom-reset") zoom(0);
  });

  window.addEventListener("keydown", (event) => {
    const withMod = (event as KeyboardEvent)[mod as "metaKey" | "ctrlKey"];

    if (!withMod) {
      if (event.key === "Escape") closeTopLayer();
      return;
    }

    /* event.key is case-sensitive and Shift changes it; normalise once, then match on the action. */
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    switch (key) {
      case "b":
      case "\\":
        event.preventDefault();
        toggleSidebar();
        return;
      case ",":
        event.preventDefault();
        openSettings();
        return;
      case "=":
      case "+":
        event.preventDefault();
        zoom(1);
        return;
      case "-":
        event.preventDefault();
        zoom(-1);
        return;
      case "0":
        event.preventDefault();
        zoom(0);
        return;
      default:
        return;
    }
  });
}
