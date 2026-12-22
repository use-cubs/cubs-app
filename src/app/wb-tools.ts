/** The GitHub, Database, Domains and Secrets pages. */
import { busy, button, call, copyRow, el, page, plural, say, size, type Answer } from "./wb-core.ts";

const ago = (at: string) => {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(at)) / 60_000));
  if (minutes < 60) return minutes < 2 ? "just now" : `${minutes} minutes ago`;
  if (minutes < 48 * 60) return plural(Math.round(minutes / 60), "hour") + " ago";
  return `on ${new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;
};
const field = (form: HTMLFormElement, name: string) => form.elements.namedItem(name) as HTMLInputElement;
const submitOf = (form: HTMLFormElement) => form.querySelector<HTMLButtonElement>("[type=submit]")!;

/** A button that asks once more before it acts, and forgets after a few seconds. */
function sure(label: string, ask: string, run: (self: HTMLButtonElement) => void): HTMLButtonElement {
  let armed = false;
  const node = button(label, "wb-btn--danger wb-btn--small", (self) => {
    if (armed) {
      armed = false;
      self.textContent = label;
      return run(self);
    }
    armed = true;
    self.textContent = ask;
    setTimeout(() => {
      if (!armed) return;
      armed = false;
      self.textContent = label;
    }, 4000);
  });
  return node;
}

export function wireTools(): void {
  wireGitHub();
  wireDatabase();
  wireDomains();
  wireSecrets();
}

/* ── GitHub ──────────────────────────────────────────────────────────────── */

interface GitHubState { open: boolean; link: { login: string; linkedAt: string } | null; chooseUrl: string | null }
interface GitHubRepo { slug: string; private: boolean; description: string | null; pushedAt: string | null }

function wireGitHub(): void {
  page("github", ({ root, id, running, note }) => {
    const body = root.querySelector<HTMLElement>("[data-gh-body]")!;
    /* GitHub sends the person back here with how it went. Said once, then taken out of the address. */
    const url = new URL(location.href);
    const went = url.searchParams.get("github");
    if (went) {
      url.searchParams.delete("github");
      history.replaceState(null, "", url);
    }
    let first = went === "cancelled" ? "Nothing was connected." : went === "failed" ? "GitHub did not finish the sign-in. Try again." : "";

    async function load(): Promise<void> {
      const got = await call<GitHubState>(`/api/github?c=${id}`);
      if (!got.ok) return note(got.error.message, "bad");
      note(first, first ? "bad" : "");
      first = "";
      const { link, chooseUrl } = got.data;
      if (!link) {
        const go = el("a", "wb-btn wb-btn--main", "Connect GitHub");
        go.href = `/api/github/connect?c=${id}`;
        return body.replaceChildren(el("div", "wb-empty", el("p", "", "You choose on GitHub which repos Cubs may use, and can change that there at any time."), go));
      }
      const choose = el("a", "wb-btn wb-btn--small", "Choose repos on GitHub");
      choose.href = chooseUrl ?? "#";
      const off = sure("Disconnect", "Disconnect GitHub?", async (self) => {
        const done = await busy(self, "Disconnecting…", () => call("/api/github", "DELETE"));
        if (!done.ok) return note(done.error.message, "bad");
        await load();
      });
      const list = el("div", "wb-list wb-gh__list");
      body.replaceChildren(
        el("div", "wb-list",
          el("div", "wb-row", el("div", "wb-row__main", el("span", "wb-row__name", `Signed in as ${link.login}`), el("span", "wb-row__sub", `Connected ${ago(link.linkedAt)}`)), choose, off),
          await pushSwitch(),
        ),
        list,
      );
      void drawRepos(list);
    }

    async function pushSwitch(): Promise<HTMLElement> {
      const box = el("input");
      box.type = "checkbox";
      const status = el("p", "wb-status");
      status.setAttribute("role", "status");
      const got = await call<{ push: boolean }>(`/api/machines/${id}/github`);
      box.checked = got.ok && got.data.push;
      box.addEventListener("change", async () => {
        const wanted = box.checked;
        box.disabled = true;
        const done = await call<{ push: boolean; note: string | null }>(`/api/machines/${id}/github`, "PATCH", { push: wanted });
        box.disabled = false;
        if (!done.ok) {
          box.checked = !wanted;
          return say(status, done.error.message, "bad");
        }
        say(status, done.data.note ?? (wanted ? "On. git push works in every terminal here, and cubs-pr opens a pull request." : "Off. The key was taken off this computer."));
      });
      const words = el("span", "", el("b", "", "Let agents on this computer push"), "Keeps a GitHub key on the computer, for the repos you chose. Anything that runs there can use it. Without this, only you can push, from Changes.");
      return el("div", "wb-card", el("label", "wb-switch", box, words), status);
    }

    async function drawRepos(list: HTMLElement): Promise<void> {
      list.replaceChildren(el("p", "wb-status", "Reading your repos from GitHub…"));
      const got = await call<{ installed: boolean; repos: GitHubRepo[] }>("/api/github/repos");
      if (!got.ok) return list.replaceChildren(el("p", "wb-note", got.error.message));
      const { repos, installed } = got.data;
      if (repos.length === 0) return list.replaceChildren(el("div", "wb-empty", el("p", "", installed ? "No repos are allowed yet. Press Choose repos on GitHub." : "One step left: press Choose repos on GitHub and pick the ones Cubs may use.")));
      const search = el("input");
      search.type = "search";
      search.placeholder = `Search ${plural(repos.length, "repo")}`;
      search.setAttribute("aria-label", "Search repos");
      const rows = el("div", "wb-list");
      const draw = () => {
        const wanted = search.value.trim().toLowerCase();
        const found = repos.filter((repo) => repo.slug.toLowerCase().includes(wanted));
        rows.replaceChildren(...found.slice(0, 100).map(repoRow), ...(found.length === 0 ? [el("p", "wb-status", "No repo with that name.")] : []));
      };
      search.addEventListener("input", draw);
      draw();
      list.before(el("label", "wb-field", search));
      list.replaceChildren(rows);
    }

    function repoRow(repo: GitHubRepo): HTMLElement {
      const status = el("p", "wb-status");
      status.setAttribute("role", "status");
      const clone = button("Clone", "wb-btn--small", async (self) => {
        say(status, "");
        const done = await busy(self, "Cloning…", () => call<{ path: string; already: boolean }>(`/api/machines/${id}/github`, "POST", { clone: repo.slug }));
        if (!done.ok) return say(status, done.error.message, "bad");
        document.querySelector<HTMLButtonElement>("[data-repos-refresh]")?.click();
        say(status, `${done.data.already ? "Already in" : "Cloned to"} ~/${done.data.path}.`);
        self.replaceWith(button("Open terminal", "wb-btn--small", () => document.dispatchEvent(new CustomEvent("cubs:workspace", { detail: { act: "terminal", folder: done.data.path } }))));
      });
      clone.disabled = !running;
      if (!running) clone.title = "Start the computer first";
      return el("div", "wb-row",
        el("div", "wb-row__main", el("span", "wb-row__name wb-mono", repo.slug), el("span", "wb-row__sub", [repo.private ? "Private" : "Public", repo.pushedAt ? `updated ${ago(repo.pushedAt)}` : "", repo.description ?? ""].filter(Boolean).join(" · ")), status),
        clone,
      );
    }
    return { load: () => void load() };
  });
}

/* ── Database ────────────────────────────────────────────────────────────── */

interface Database { exists: boolean; url?: string; bytes?: number | null; tables?: { schema: string; name: string; rows: number; bytes: number }[]; backups?: { path: string; bytes: number }[] }

function wireDatabase(): void {
  page("database", ({ root, id, running, note }) => {
    const api = `/api/machines/${id}/database`;
    const body = root.querySelector<HTMLElement>("[data-db-body]")!;
    const box = root.querySelector<HTMLDialogElement>("[data-db-remove]")!;
    const form = root.querySelector<HTMLFormElement>("[data-db-remove-form]")!;
    const removeSay = root.querySelector<HTMLElement>("[data-db-remove-status]")!;
    let reading = false;

    async function load(): Promise<void> {
      if (!running || reading) return;
      reading = true;
      if (body.childElementCount === 0) body.replaceChildren(el("p", "wb-status", "Looking for the database…"));
      const got = await call<Database>(api);
      reading = false;
      if (!got.ok) {
        body.replaceChildren();
        return note(got.error.message, "bad");
      }
      note("");
      draw(got.data);
    }

    function draw(db: Database): void {
      const status = el("p", "wb-status");
      status.setAttribute("role", "status");
      if (!db.exists) {
        const make = button("Create database", "wb-btn--main", async (self) => {
          say(status, "Downloading Postgres and setting it up. This takes about a minute.");
          const done = await busy(self, "Creating…", () => call<Database>(api, "POST", { action: "create" }));
          if (!done.ok) return say(status, done.error.message, "bad");
          draw(done.data);
          note("Your database is ready. New terminals have its address as DATABASE_URL.");
        });
        return body.replaceChildren(el("div", "wb-empty", el("p", "", "Postgres 17, reachable only from this computer. Your programs find its address in DATABASE_URL. It takes about 100 MB of disk to begin with."), make, status));
      }
      const address = db.url ?? "";
      const hidden = address.replace(/:\/\/([^:]+):[^@]+@/, "://$1:••••••••@");
      const backup = button("Back up now", "wb-btn--small", async (self) => {
        const done = await busy(self, "Backing up…", () => call<Database>(api, "POST", { action: "backup" }));
        if (!done.ok) return note(done.error.message, "bad");
        draw(done.data);
        note(`Saved to ~/${done.data.backups?.[0]?.path ?? "backups"}.`);
      });
      const remove = button("Delete database", "wb-btn--danger wb-btn--small", () => {
        form.reset();
        say(removeSay, "");
        box.showModal();
      });
      const tables = db.tables ?? [], backups = db.backups ?? [];
      const listed = el("table", "wb-table", el("thead", "", el("tr", "", el("th", "", "Table"), el("th", "wb-num", "Rows (about)"), el("th", "wb-num", "Size"))));
      listed.append(el("tbody", "", ...tables.map((t) => el("tr", "", el("td", "wb-mono", t.schema === "public" ? t.name : `${t.schema}.${t.name}`), el("td", "wb-num", t.rows.toLocaleString("en-US")), el("td", "wb-num", size(t.bytes))))));
      body.replaceChildren(
        el("div", "wb-list",
          el("div", "wb-card",
            el("div", "wb-card__row", el("h3", "wb-card__title", "Connection"), tag("Running", "good"), db.bytes ? el("span", "wb-row__sub", size(db.bytes)) : null),
            copyRow(address, hidden),
            el("p", "wb-fine", "New terminals and agents have it as DATABASE_URL. In a terminal that is already open, run source ~/.cubs/database.env first."),
          ),
          el("div", "wb-card", el("h3", "wb-card__title", "Tables"), tables.length === 0 ? el("p", "wb-card__text", "No tables yet. Ask your agent to use DATABASE_URL and it will make what the project needs.") : listed),
          el("div", "wb-card",
            el("div", "wb-card__row", el("h3", "wb-card__title", "Backups"), backup),
            backups.length === 0
              ? el("p", "wb-card__text", "None yet. A backup is one file in ~/backups, which you can download under Files.")
              : el("div", "", ...backups.map((b) => el("p", "wb-card__text", el("code", "", `~/${b.path}`), ` ${size(b.bytes)}`))),
          ),
          el("div", "wb-card__row", remove),
        ),
      );
    }

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (field(form, "confirm").value.trim().toLowerCase() !== "delete") return say(removeSay, "Type delete to go on.", "bad");
      const done = await busy(submitOf(form), "Deleting…", () => call<Database>(api, "POST", { action: "remove", confirm: "delete" }));
      if (!done.ok) return say(removeSay, done.error.message, "bad");
      box.close();
      draw(done.data);
      note("The database was deleted.");
    });
    root.querySelector("[data-db-remove-close]")!.addEventListener("click", () => box.close());
    return { load: () => void load() };
  });
}

function tag(text: string, tone: "good" | "bad" | "" = ""): HTMLElement {
  const node = el("span", "wb-tag", text);
  if (tone) node.dataset.tone = tone;
  return node;
}

/* ── Domains ─────────────────────────────────────────────────────────────── */

interface DnsRecord { name: string; value: string }
interface Domain { id: string; domain: string; port: number; computerId: string; verified: boolean; blocked: boolean; records: { cname: DnsRecord; apex: { a: DnsRecord | null; txt: DnsRecord } } }

function wireDomains(): void {
  page("domains", ({ root, id, note }) => {
    const list = root.querySelector<HTMLElement>("[data-dom-list]")!;
    const form = root.querySelector<HTMLFormElement>("[data-dom-form]")!;
    const status = root.querySelector<HTMLElement>("[data-dom-status]")!;

    function take(got: Answer<{ domains: Domain[] }>): boolean {
      if (!got.ok) return false;
      list.replaceChildren(...got.data.domains.map(card));
      return true;
    }
    async function load(): Promise<void> {
      const got = await call<{ domains: Domain[] }>(`/api/machines/${id}/domains`);
      if (!got.ok) return note(got.error.message, "bad");
      note("");
      take(got);
    }

    function card(row: Domain): HTMLElement {
      const line = el("p", "wb-status");
      line.setAttribute("role", "status");
      const elsewhere = row.computerId !== id;
      const act = async (self: HTMLButtonElement, label: string, method: string, body?: unknown) => {
        say(line, "");
        const got = await busy(self, label, () => call<{ domains: Domain[] }>(`/api/domains/${row.id}`, method, body));
        if (!got.ok) return say(line, got.error.message, "bad");
        take(got);
        if (method === "POST") note(`${row.domain} is connected. Its certificate is made on the first visit, which can take a few seconds.`);
      };
      const remove = sure("Remove", "Remove it?", (self) => void act(self, "Removing…", "DELETE"));
      const move = button("Move to this computer", "wb-btn--small", (self) => void act(self, "Moving…", "PATCH", { port: row.port, computerId: id }));
      const port = el("input", "wb-mono");
      port.value = String(row.port);
      port.inputMode = "numeric";
      port.maxLength = 5;
      port.setAttribute("aria-label", `Port for ${row.domain}`);
      const savePort = button("Save port", "wb-btn--small", (self) => void act(self, "Saving…", "PATCH", { port: Number(port.value), computerId: id }));
      const name = row.verified && !row.blocked ? el("a", "wb-card__title", row.domain) : el("h3", "wb-card__title", row.domain);
      if (name instanceof HTMLAnchorElement) Object.assign(name, { href: `https://${row.domain}/`, target: "_blank", rel: "noopener" });
      const state = row.blocked ? tag("Switched off", "bad") : row.verified ? tag("Connected", "good") : tag("Waiting for DNS");
      return el("div", "wb-card",
        el("div", "wb-card__row", name, state, el("span", "wb-row__sub", elsewhere ? `port ${row.port} on another computer` : `port ${row.port}`)),
        row.blocked ? el("p", "wb-card__text", "This domain was switched off after a report. Write to us if that is a mistake.") : row.verified ? null : records(row),
        el("div", "wb-card__row",
          row.verified || row.blocked ? null : button("Check now", "wb-btn--main wb-btn--small", (self) => void act(self, "Checking…", "POST")),
          elsewhere ? move : row.verified && !row.blocked ? el("label", "wb-field wb-field--port", port) : null,
          !elsewhere && row.verified && !row.blocked ? savePort : null,
          row.blocked ? null : remove,
        ),
        line,
      );
    }

    /** Both ways when the name could be a bare one; only a CNAME when it clearly has something in front. */
    function records(row: Domain): HTMLElement {
      const { cname, apex } = row.records;
      const one = (type: string, record: DnsRecord) => el("div", "wb-rec", el("span", "wb-rec__type", type), copyRow(record.name), copyRow(record.value));
      const bare = row.domain.split(".").length <= 3 && apex.a !== null;
      const both = apex.a ? el("div", "wb-recs", one("A", apex.a), one("TXT", apex.txt)) : null;
      if (row.domain.split(".").length === 2 && both) return el("div", "wb-recs", el("p", "wb-card__text", "Add these two records where you manage the domain, then press Check now."), both);
      const first = el("div", "wb-recs", el("p", "wb-card__text", "Add this record where you manage the domain, then press Check now."), one("CNAME", cname));
      if (bare && both) first.append(el("details", "wb-more", el("summary", "", "Your DNS does not take a CNAME for this name?"), el("p", "wb-recs__or", "Add these two instead."), both));
      return first;
    }

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const domain = field(form, "domain").value.trim(), port = field(form, "port").value.trim() || "3000";
      if (domain === "") return say(status, "Type a domain, like shop.example.com.", "bad");
      say(status, "");
      const got = await busy(submitOf(form), "Adding…", () => call<{ domains: Domain[] }>(`/api/machines/${id}/domains`, "POST", { domain, port: /^\d+$/.test(port) ? Number(port) : 0 }));
      if (!got.ok) return say(status, got.error.message, "bad");
      form.reset();
      take(got);
    });
    return { load: () => void load() };
  });
}

/* ── Secrets ─────────────────────────────────────────────────────────────── */

interface Secrets { secrets: { name: string; updatedAt: string }[]; computers?: { computer: string; ok: boolean; message: string | null }[] }

function wireSecrets(): void {
  page("secrets", ({ root, note }) => {
    const list = root.querySelector<HTMLElement>("[data-sec-list]")!;
    const form = root.querySelector<HTMLFormElement>("[data-sec-form]")!;
    const status = root.querySelector<HTMLElement>("[data-sec-status]")!;

    /** Which running computers have it now; the paused ones get it when they start. */
    function where(computers: Secrets["computers"] = []): string {
      if (computers.length === 0) return "Your computers get it when they start.";
      const have = computers.filter((c) => c.ok).map((c) => c.computer);
      return [have.length > 0 ? `On ${have.join(", ")} now.` : "", ...computers.filter((c) => !c.ok).map((c) => `Not on ${c.computer} yet: ${c.message}`)].filter(Boolean).join(" ");
    }
    function draw({ secrets }: Secrets): void {
      list.replaceChildren(
        ...secrets.map((secret) =>
          el("div", "wb-row",
            el("div", "wb-row__main", el("span", "wb-row__name wb-mono", secret.name), el("span", "wb-row__sub", `Saved ${ago(secret.updatedAt)}`)),
            button("Replace", "wb-btn--small", () => {
              field(form, "name").value = secret.name;
              field(form, "value").focus();
            }),
            sure("Remove", "Remove it?", async (self) => {
              const got = await busy(self, "Removing…", () => call<Secrets>("/api/secrets", "DELETE", { name: secret.name }));
              if (!got.ok) return say(status, got.error.message, "bad");
              draw(got.data);
              say(status, `${secret.name} was removed. Programs that already read it keep it until they stop.`);
            }),
          ),
        ),
      );
    }
    async function load(): Promise<void> {
      const got = await call<Secrets>("/api/secrets");
      if (!got.ok) return note(got.error.message, "bad");
      note("");
      draw(got.data);
    }

    const name = field(form, "name");
    name.addEventListener("input", () => {
      /* The way people copy it: `export OPENAI_API_KEY=sk-…` or a line of a .env file goes into both boxes. */
      const line = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.+)$/.exec(name.value);
      if (!line) return;
      name.value = line[1]!.toUpperCase();
      field(form, "value").value = line[2]!.trim().replace(/^(["'])(.*)\1$/, "$2");
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      say(status, "");
      const wanted = name.value.trim().toUpperCase();
      const got = await busy(submitOf(form), "Saving…", () => call<Secrets>("/api/secrets", "PUT", { name: wanted, value: field(form, "value").value }));
      if (!got.ok) return say(status, got.error.message, "bad");
      form.reset();
      draw(got.data);
      say(status, `${wanted} is saved. ${where(got.data.computers)}`);
    });
    return { load: () => void load() };
  });
}
