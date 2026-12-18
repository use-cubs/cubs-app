/**
 * VS Code, Cursor and Claude on the Machine page.
 *
 * A bare `claude://…` link only hands an alias to the app, and on a PC that was never set up the app answers
 * "Host name not found": the alias is not in ~/.ssh/config and no key of the PC's is on the computer. So the buttons open
 * a window instead of following the link straight away:
 *
 *   - Not set up on this PC: the one-command setup (src/lib/billing/ssh-setup.ts) with its live progress, then the app's
 *     Open button. The command reports back, so the window says "Connected from DESKTOP-…" when the PC is ready.
 *   - Set up: the app opens at once, from the click itself (a browser launches an app only from a person's click), and the
 *     window says what the browser asks and what the app needs, with Open again.
 *
 * "Set up on this PC" is remembered in this browser per computer. The server knows which PCs the setup connected (their keys
 * carry `cubs-setup:<PC>`), not which PC a browser is on, so a computer with such a key counts as set up here too: the app
 * opens straight away, and the window offers the setup for when this is another PC. Removing every key forgets it.
 */
import { copyText } from "./clipboard";
import { SSH_APPS, type SshApp } from "./open-in-apps";

type Os = "windows" | "unix";

const readyKey = (computerId: string) => `cubs.ssh.ready.${computerId}`;
const POLL_MS = 2000;

export function wireOpenIn(): void {
  const card = document.querySelector<HTMLElement>("[data-ssh-card]");
  const dialog = document.querySelector<HTMLDialogElement>("[data-open-dialog]");
  if (!card || !dialog) return;

  const computerId = dialog.dataset.computerId ?? "";
  const alias = dialog.dataset.sshAlias ?? "";
  const computerName = dialog.dataset.computerName ?? alias;
  const running = dialog.dataset.running === "1";
  const part = <T extends HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!;

  const title = part("[data-open-title]");
  const tile = part("[data-open-tile]");
  const setup = part("[data-open-setup]");
  const setupHead = part("[data-open-setup-head]");
  const where = part("[data-open-where]");
  const command = part("[data-open-command]");
  const copy = part<HTMLButtonElement>("[data-open-copy]");
  const progress = part("[data-open-progress]");
  const launch = part("[data-open-launch]");
  const launchHead = part("[data-open-launch-head]");
  const state = part("[data-open-state]");
  const needs = part("[data-open-needs]");
  const first = part("[data-open-first]");
  const links = part("[data-open-links]");
  const redo = part<HTMLButtonElement>("[data-open-redo]");
  const go = part<HTMLAnchorElement>("[data-open-go]");
  const readyLine = card.querySelector<HTMLElement>("[data-ssh-ready]");
  const setupButton = card.querySelector<HTMLButtonElement>("[data-ssh-setup-open]");

  /* With no key on the computer, no PC can be set up for it, whatever this browser remembers. */
  if (card.dataset.sshKeys === "0") localStorage.removeItem(readyKey(computerId));
  const setupPcs = (card.dataset.sshSetupPcs ?? "").split(",").filter(Boolean);
  const isReady = () => localStorage.getItem(readyKey(computerId)) === "1" || setupPcs.length > 0;
  const pcList = setupPcs.join(", ");

  const renderCard = () => {
    if (!readyLine || !setupButton) return;
    if (localStorage.getItem(readyKey(computerId)) === "1") {
      readyLine.textContent = "This PC is set up. The buttons open the computer straight away.";
      readyLine.dataset.ready = "";
      setupButton.textContent = "Set up again";
    } else if (setupPcs.length > 0) {
      readyLine.textContent = `Set up on ${pcList}. The buttons open the computer straight away.`;
      readyLine.dataset.ready = "";
      setupButton.textContent = "Set up another PC";
    } else {
      readyLine.textContent = "This PC needs a one-time setup first.";
      delete readyLine.dataset.ready;
      setupButton.textContent = "Set up this PC";
    }
  };
  renderCard();

  let os: Os = /Windows/i.test(navigator.userAgent) ? "windows" : "unix";
  let commands: { windows: string; unix: string } | null = null;
  let nonce = "";
  let poll = 0;
  let app: SshApp | null = null;
  let watchBlur: (() => void) | null = null;
  let quietTimer = 0;

  const tone = (element: HTMLElement, value: "ok" | "bad" | "") => {
    if (value) element.dataset.tone = value;
    else delete element.dataset.tone;
  };

  const renderOs = () => {
    for (const tab of dialog.querySelectorAll<HTMLButtonElement>("[data-open-os]")) tab.setAttribute("aria-pressed", String(tab.dataset.openOs === os));
    where.textContent =
      os === "windows"
        ? "On your own PC (not in a Cubs terminal), open PowerShell from Start, paste this and press Enter."
        : "On your own Mac or Linux PC (not in a Cubs terminal), open Terminal, paste this and press Enter.";
    if (commands) command.textContent = commands[os];
  };

  const stopPolling = () => {
    window.clearInterval(poll);
    poll = 0;
  };

  const markReady = (text: string) => {
    localStorage.setItem(readyKey(computerId), "1");
    renderCard();
    progress.textContent = text;
    tone(progress, "ok");
    stopPolling();
    if (app) {
      go.textContent = `Open in ${app.name}`;
      go.focus();
    }
  };

  const check = async () => {
    try {
      const response = await fetch(`/api/machines/${computerId}/ssh-setup?n=${encodeURIComponent(nonce)}`, { headers: { Accept: "application/json" } });
      const payload = (await response.json()) as { ok?: boolean; data?: { added?: boolean; label?: string | null; connected?: boolean | null } };
      const data = payload.data;
      if (!data?.added) return;
      const from = data.label ? ` from ${data.label}` : "";
      if (data.connected === true) markReady(`Connected${from}. This PC is set up.`);
      else if (data.connected === false) {
        progress.textContent = `The key${from} is on the computer, but the test connection failed. The PowerShell or Terminal window says why.`;
        tone(progress, "bad");
        stopPolling();
      } else if (!running) markReady(`Key added${from}. Start the computer, then open it.`);
      else progress.textContent = `Key added${from}. Testing the connection…`;
    } catch {
      /* The next tick asks again; a dropped request is not a failed setup. */
    }
  };

  const startSetup = async () => {
    setup.hidden = false;
    redo.hidden = true;
    commands = null;
    command.textContent = "Making a setup command…";
    copy.disabled = true;
    progress.textContent = "";
    tone(progress, "");
    renderOs();
    try {
      const response = await fetch(`/api/machines/${computerId}/ssh-setup`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" } });
      const payload = (await response.json()) as { ok?: boolean; data?: { nonce: string; commands: { windows: string; unix: string } }; error?: { message?: string } };
      if (!payload.ok || !payload.data) throw new Error(payload.error?.message ?? "Could not make a setup command.");
      commands = payload.data.commands;
      nonce = payload.data.nonce;
      copy.disabled = false;
      renderOs();
      progress.textContent = "Waiting for the command to run on this PC…";
      stopPolling();
      poll = window.setInterval(check, POLL_MS);
    } catch (error) {
      command.textContent = "";
      progress.textContent = `${error instanceof Error ? error.message : "Could not make a setup command."} Set up by hand on the Machine page instead.`;
      tone(progress, "bad");
    }
  };

  const renderNeeds = (chosen: SshApp) => {
    needs.textContent = chosen.needs;
    first.textContent = chosen.first;
    links.replaceChildren(
      ...chosen.links.map((link) => {
        const anchor = document.createElement("a");
        anchor.href = link.href;
        anchor.textContent = link.label;
        if (link.href.startsWith("https:")) {
          anchor.target = "_blank";
          anchor.rel = "noopener noreferrer";
        }
        return anchor;
      }),
    );
  };

  /* Did the app take the screen? The page loses focus when it does. The browser's own "Open …?" question does not take
     focus from the page, so silence means either that question is waiting or nothing is installed: both get said. */
  const watchLaunch = (chosen: SshApp) => {
    watchBlur?.();
    window.clearTimeout(quietTimer);
    tone(state, "");
    state.textContent = `Opening ${computerName} in ${chosen.name}…`;
    const left = () => {
      state.textContent = `Opened in ${chosen.name}. You can close this window.`;
      tone(state, "ok");
      window.clearTimeout(quietTimer);
      watchBlur?.();
    };
    window.addEventListener("blur", left, { once: true });
    watchBlur = () => {
      window.removeEventListener("blur", left);
      watchBlur = null;
    };
    quietTimer = window.setTimeout(() => {
      state.textContent = `If your browser asked, choose Open. If nothing happened, ${chosen.name} is not installed on this PC yet: get it below, then press Open again.`;
    }, 4000);
  };

  const open = (chosen: SshApp | null) => {
    app = chosen;
    stopPolling();
    watchBlur?.();
    window.clearTimeout(quietTimer);
    tile.replaceChildren();
    if (chosen) {
      const icon = card.querySelector(`[data-ssh-open="${chosen.id}"] .mssh__appicon svg`);
      if (icon) tile.append(icon.cloneNode(true));
      title.textContent = `Open ${computerName} in ${chosen.name}`;
      renderNeeds(chosen);
      go.href = chosen.href(alias);
      go.hidden = false;
      launch.hidden = false;
    } else {
      title.textContent = `Set up this PC for ${computerName}`;
      go.hidden = true;
      launch.hidden = true;
    }

    const ready = isReady();
    if (chosen && ready) {
      setup.hidden = true;
      redo.hidden = false;
      redo.textContent = localStorage.getItem(readyKey(computerId)) === "1" || setupPcs.length === 0 ? "Set up this PC again" : `Not on ${pcList}? Set up this PC`;
      launchHead.hidden = true;
      go.textContent = "Open again";
    } else {
      setupHead.textContent = chosen ? "1. Connect this PC (once)" : "Connect this PC (once)";
      launchHead.hidden = false;
      launchHead.textContent = "2. Then open it";
      go.textContent = `Open in ${chosen?.name ?? ""}`;
      state.textContent = "";
      void startSetup();
    }
    if (!dialog.open) dialog.showModal();
    /* Inside the click that opened the window, so the browser counts it as the person's own. */
    if (chosen && ready) go.click();
  };

  for (const button of card.querySelectorAll<HTMLAnchorElement>("[data-ssh-open]")) {
    button.addEventListener("click", (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const chosen = SSH_APPS.find((entry) => entry.id === button.dataset.sshOpen);
      if (!chosen) return;
      event.preventDefault();
      open(chosen);
    });
  }
  setupButton?.addEventListener("click", () => open(null));

  go.addEventListener("click", () => {
    if (app) watchLaunch(app);
  });
  redo.addEventListener("click", () => {
    launchHead.hidden = false;
    launchHead.textContent = "2. Then open it";
    setupHead.textContent = "1. Connect this PC (once)";
    void startSetup();
  });
  for (const tab of dialog.querySelectorAll<HTMLButtonElement>("[data-open-os]")) {
    tab.addEventListener("click", () => {
      os = tab.dataset.openOs === "windows" ? "windows" : "unix";
      renderOs();
    });
  }
  copy.addEventListener("click", async () => {
    if (!commands) return;
    try {
      await copyText(commands[os]);
      copy.textContent = "Copied";
      copy.dataset.copied = "";
      window.setTimeout(() => {
        copy.textContent = "Copy";
        delete copy.dataset.copied;
      }, 1600);
    } catch {
      progress.textContent = "Copy failed. Select the command and copy it by hand.";
    }
  });
  part("[data-open-close]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    stopPolling();
    watchBlur?.();
    window.clearTimeout(quietTimer);
  });
}
