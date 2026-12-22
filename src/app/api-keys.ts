/**
 * Settings, API keys: list the account's keys, make one (shown once, with the line that adds Cubs to Claude Code), and
 * revoke one. Revoking asks twice on the same button rather than in a dialog, because the settings window is already
 * a dialog and a second one over it hides what is being revoked.
 */
import { copyText } from "./clipboard.ts";

interface KeyRow {
  id: string;
  name: string;
  prefix: string;
  scope: "full" | "read";
  createdAt: string;
  lastUsedAt: string | null;
}

const DAY = 86_400_000;

function when(iso: string | null, never: string): string {
  if (!iso) return never;
  const at = new Date(iso);
  const ago = Date.now() - at.getTime();
  if (ago < 60_000) return "just now";
  if (ago < 3_600_000) return `${Math.floor(ago / 60_000)} min ago`;
  if (ago < DAY) return `${Math.floor(ago / 3_600_000)} h ago`;
  if (ago < 30 * DAY) return `${Math.floor(ago / DAY)} d ago`;
  return at.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

async function call(method: string, url: string, body?: unknown): Promise<{ ok: boolean; message: string; data?: Record<string, unknown> }> {
  try {
    const response = await fetch(url, {
      method,
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await response.json().catch(() => ({}))) as { ok?: boolean; data?: Record<string, unknown>; error?: { message?: string } };
    if (!response.ok || json.ok === false) return { ok: false, message: json.error?.message ?? `Something went wrong (${response.status}).` };
    return { ok: true, message: "", data: json.data };
  } catch {
    return { ok: false, message: "Could not reach Cubs. Check your connection and try again." };
  }
}

export function wireApiKeys(): void {
  const panel = document.querySelector<HTMLElement>("[data-apik]");
  if (!panel) return;
  const form = panel.querySelector<HTMLFormElement>("[data-apik-form]")!;
  const list = panel.querySelector<HTMLUListElement>("[data-apik-list]")!;
  const status = panel.querySelector<HTMLElement>("[data-apik-status]")!;
  const reveal = panel.querySelector<HTMLElement>("[data-apik-reveal]")!;
  const keyOut = panel.querySelector<HTMLElement>("[data-apik-key]")!;
  const claudeOut = panel.querySelector<HTMLElement>("[data-apik-claude]")!;
  let loaded = false;

  const say = (text: string) => (status.textContent = text);

  function row(key: KeyRow): HTMLLIElement {
    const item = document.createElement("li");
    item.className = "apik__item";

    const main = document.createElement("div");
    main.className = "apik__main";
    const title = document.createElement("p");
    title.className = "apik__name";
    title.textContent = key.name;
    const badge = document.createElement("span");
    badge.className = `apik__scope apik__scope--${key.scope}`;
    badge.textContent = key.scope === "full" ? "Full access" : "Read only";
    title.append(" ", badge);
    const meta = document.createElement("p");
    meta.className = "apik__meta mono";
    meta.textContent = `${key.prefix}…  ·  made ${when(key.createdAt, "")}  ·  ${key.lastUsedAt ? `used ${when(key.lastUsedAt, "")}` : "never used"}`;
    main.append(title, meta);

    const revoke = document.createElement("button");
    revoke.type = "button";
    revoke.className = "ws-btn apik__revoke";
    revoke.textContent = "Revoke";
    revoke.setAttribute("aria-label", `Revoke the key ${key.name}`);
    let armed = 0;
    revoke.addEventListener("click", async () => {
      if (!armed) {
        revoke.textContent = "Revoke? It stops at once";
        revoke.classList.add("ws-btn--danger");
        armed = window.setTimeout(() => {
          armed = 0;
          revoke.textContent = "Revoke";
          revoke.classList.remove("ws-btn--danger");
        }, 4000);
        return;
      }
      window.clearTimeout(armed);
      armed = 0;
      revoke.disabled = true;
      revoke.textContent = "Revoking…";
      const result = await call("POST", `/api/account/api-keys/${encodeURIComponent(key.id)}/revoke`);
      if (!result.ok) {
        revoke.disabled = false;
        revoke.textContent = "Revoke";
        revoke.classList.remove("ws-btn--danger");
        return say(result.message);
      }
      say(`Revoked ${key.name}. Anything using it gets 401 from now on.`);
      await load();
    });

    item.append(main, revoke);
    return item;
  }

  async function load(): Promise<void> {
    const result = await call("GET", "/api/account/api-keys");
    if (!result.ok) {
      say(result.message);
      return;
    }
    const keys = ((result.data?.keys as KeyRow[] | undefined) ?? []).slice();
    list.replaceChildren(...keys.map(row));
    if (keys.length === 0) {
      const empty = document.createElement("li");
      empty.className = "apik__empty";
      empty.textContent = "No API keys yet. Make one above.";
      list.append(empty);
    }
    loaded = true;
  }

  document.querySelector<HTMLElement>("[data-stab='api']")?.addEventListener("click", () => {
    if (!loaded) void load();
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = form.querySelector<HTMLButtonElement>("button[type='submit']")!;
    if (submit.disabled) return;
    const data = new FormData(form);
    submit.disabled = true;
    say("Making the key…");
    const result = await call("POST", "/api/account/api-keys", { name: String(data.get("name") ?? ""), scope: String(data.get("scope") ?? "full") });
    submit.disabled = false;
    if (!result.ok) return say(result.message);

    const key = String(result.data?.key ?? "");
    keyOut.textContent = key;
    claudeOut.textContent = `claude mcp add --transport http cubs ${location.origin}/mcp --header "Authorization: Bearer ${key}"`;
    reveal.hidden = false;
    form.reset();
    say("");
    await load();
    reveal.scrollIntoView({ block: "nearest" });
  });

  for (const button of panel.querySelectorAll<HTMLButtonElement>("[data-apik-copy]")) {
    button.addEventListener("click", async () => {
      const source = button.dataset.apikCopy === "claude" ? claudeOut : keyOut;
      try {
        await copyText(source.textContent ?? "");
        button.textContent = "Copied";
      } catch {
        button.textContent = "Select and copy";
      }
      setTimeout(() => (button.textContent = "Copy"), 2000);
    });
  }

  panel.querySelector<HTMLButtonElement>("[data-apik-done]")?.addEventListener("click", () => {
    /* Out of the page once it is saved, so it is not left on screen. */
    keyOut.textContent = "";
    claudeOut.textContent = "";
    reveal.hidden = true;
  });
}
