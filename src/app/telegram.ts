/**
 * Settings → Telegram: link this account to the Cubs bot (src/lib/telegram/bot.ts) through /api/telegram/link.
 *
 * Connect asks the server for a one-time code and shows it as a t.me link (a link the person presses, because a window
 * opened after a network wait is blocked as a popup). While that link is out, the state is read again every few seconds
 * so the panel says "Linked" as soon as Start is pressed in Telegram.
 *
 * Work from Telegram (src/lib/telegram/work.ts) can only be allowed here. Before a chat is linked, the code carries the choice.
 */
type Answer<T> = { ok: true; data: T } | { ok: false; error?: { message?: string } };

interface Alerts {
  agents: boolean;
  bounties: boolean;
}
interface Link {
  linked: boolean;
  bot: string;
  alerts: Alerts | null;
  work: boolean;
}

async function call<T>(method: string, body: object = {}): Promise<Answer<T>> {
  try {
    const response = await fetch("/api/telegram/link", { method, credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: method === "GET" ? undefined : JSON.stringify(body) });
    return (await response.json()) as Answer<T>;
  } catch {
    return { ok: false, error: { message: "Could not reach Cubs. Check your connection and try again." } };
  }
}

export function wireTelegram(): void {
  const panel = document.querySelector<HTMLElement>("[data-tg]");
  if (!panel) return;
  const state = panel.querySelector<HTMLElement>("[data-tg-state]")!;
  const connect = panel.querySelector<HTMLButtonElement>("[data-tg-connect]")!;
  const open = panel.querySelector<HTMLAnchorElement>("[data-tg-open]")!;
  const disconnect = panel.querySelector<HTMLButtonElement>("[data-tg-disconnect]")!;
  const note = panel.querySelector<HTMLElement>("[data-tg-note]")!;
  const alerts = panel.querySelector<HTMLElement>("[data-tg-alerts]")!;
  const work = panel.querySelector<HTMLInputElement>("[data-tg-work]")!;
  const boxes = [...alerts.querySelectorAll<HTMLInputElement>("[data-tg-alert]")];
  let watch: number | undefined;
  let link: Link = { linked: false, bot: "", alerts: null, work: false };

  const show = (next: Link) => {
    link = next;
    const { linked, bot } = link;
    alerts.hidden = !link.alerts;
    if (link.alerts) for (const box of boxes) box.checked = link.alerts[box.dataset.tgAlert as keyof Alerts];
    state.textContent = linked ? `Linked to @${bot}. ${link.work ? "Write to it what you want done." : "Send it /computers or /help."}` : `Not linked. The bot is @${bot}.`;
    connect.hidden = linked || !open.hidden;
    disconnect.hidden = !linked;
    if (linked) {
      work.checked = link.work;
      open.hidden = true;
      note.hidden = true;
      window.clearInterval(watch);
    }
  };

  const read = async () => {
    const answer = await call<Link>("GET");
    if (answer.ok) show(answer.data);
    else state.textContent = answer.error?.message ?? "Could not read the link.";
  };

  const makeCode = async () => {
    open.hidden = true;
    note.hidden = true;
    connect.hidden = false;
    /* The box too, so that the code which works never says anything else than the box. */
    connect.disabled = work.disabled = true;
    const answer = await call<{ url: string; expiresAt: string }>("POST", { work: work.checked });
    connect.disabled = work.disabled = false;
    if (!answer.ok) {
      state.textContent = answer.error?.message ?? "That did not work. Try again.";
      return;
    }
    open.href = answer.data.url;
    open.hidden = false;
    note.hidden = false;
    connect.hidden = true;
    const until = Date.parse(answer.data.expiresAt);
    window.clearInterval(watch);
    watch = window.setInterval(() => {
      if (Date.now() > until) {
        window.clearInterval(watch);
        open.hidden = true;
        note.hidden = true;
        connect.hidden = false;
        return;
      }
      void read();
    }, 4000);
  };
  connect.addEventListener("click", () => void makeCode());

  for (const box of [work, ...boxes]) {
    box.addEventListener("change", async () => {
      if (!link.linked) return open.hidden ? undefined : makeCode();
      box.disabled = true;
      const answer = await call<Pick<Link, "alerts" | "work">>("PATCH", { alert: box.dataset.tgAlert ?? "work", on: box.checked });
      box.disabled = false;
      if (answer.ok) return show({ ...link, ...answer.data });
      box.checked = !box.checked;
      state.textContent = answer.error?.message ?? "That did not work. Try again.";
    });
  }

  disconnect.addEventListener("click", async () => {
    disconnect.disabled = true;
    const answer = await call<{ done: boolean }>("DELETE");
    disconnect.disabled = false;
    if (!answer.ok) return void (state.textContent = answer.error?.message ?? "That did not work. Try again.");
    work.checked = false;
    void read();
  });

  void read();
}
