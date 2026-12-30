/** The Changes page: what is different in the computer's repos since their last commits, to keep or put back. */
import { busy, button, call, el, page, plural, say } from "./wb-core.ts";
import { branchFrom, parseDiff } from "./wb-diff.ts";

interface Repo { path: string; name: string; branch: string; changed: number; unpushed: number; github: string | null; broken?: boolean }
interface File { path: string; kind: "added" | "changed" | "deleted" | "conflict"; added?: number; removed?: number; binary?: boolean; large?: boolean }
interface Open { path: string; name: string; branch: string; detached: boolean; unpushed: number; behind: number; total: number; files: File[]; github: string | null; hasRemote: boolean; last: { id: string; subject: string; at: number } | null; identity: boolean }
interface Done { branch: string; commit: string | null; pushed: boolean; prUrl?: string; prError?: string }

const KIND = { added: "New", changed: "Changed", deleted: "Deleted", conflict: "Conflict" } as const;
/** Longer diffs are cut on screen; the whole file is a click away in Files. */
const MAX_ROWS = 1500;

export function wireChanges(): void {
  page("changes", ({ root, id, running, note }) => {
    const api = `/api/machines/${id}/changes`;
    const picker = root.querySelector<HTMLElement>("[data-ch-repos]")!;
    const body = root.querySelector<HTMLElement>("[data-ch-body]")!;
    const refresh = root.querySelector<HTMLButtonElement>("[data-wb-refresh]")!;
    const discardBox = root.querySelector<HTMLDialogElement>("[data-ch-discard]")!;
    const prBox = root.querySelector<HTMLDialogElement>("[data-ch-pr]")!;
    const prForm = root.querySelector<HTMLFormElement>("[data-ch-pr-form]")!;
    const prStatus = root.querySelector<HTMLElement>("[data-ch-pr-status]")!;
    let repos: Repo[] = [];
    let chosen = "";
    let ticket = 0;
    /** What was typed stays when the page is read again. */
    const draft = { message: "", branch: "" };
    let submitPr: ((title: string, text: string, branch: string) => Promise<string | null>) | null = null;

    refresh.disabled = !running;

    async function load(after = ""): Promise<void> {
      if (!running) return;
      const mine = ++ticket;
      if (repos.length === 0) body.replaceChildren(el("p", "wb-status", "Reading your repos…"));
      const got = await busy(refresh, "Reading…", () => call<{ repos: Repo[] }>(api));
      if (mine !== ticket) return;
      if (!got.ok) return note(got.error.message, "bad");
      note(after);
      repos = got.data.repos;
      if (!repos.some((repo) => repo.path === chosen)) chosen = (repos.find((repo) => repo.changed > 0) ?? repos.find((repo) => repo.unpushed > 0) ?? repos[0])?.path ?? "";
      drawPicker();
      if (chosen) await openRepo(mine);
      else body.replaceChildren(el("div", "wb-empty", el("p", "", "There is no git repo in the home folder yet. Open one from the sidebar with Open repo, or run git init in a project.")));
    }

    function drawPicker(): void {
      picker.replaceChildren(
        ...repos.map((repo) => {
          const tab = el("button", "wb-repo", el("span", "wb-repo__name", repo.path.replace(/^repos\//, "")), repo.changed > 0 ? el("span", "wb-repo__n", String(repo.changed)) : null);
          tab.type = "button";
          tab.setAttribute("aria-pressed", String(repo.path === chosen));
          tab.setAttribute("aria-label", `${repo.name}, ${repo.changed === 0 ? "no changes" : plural(repo.changed, "changed file")}`);
          tab.addEventListener("click", () => {
            if (repo.path === chosen) return;
            chosen = repo.path;
            draft.message = draft.branch = "";
            note("");
            drawPicker();
            void openRepo(++ticket);
          });
          return tab;
        }),
      );
    }

    async function openRepo(mine: number): Promise<void> {
      body.setAttribute("aria-busy", "true");
      const got = await call<Open>(`${api}?repo=${encodeURIComponent(chosen)}`);
      if (mine !== ticket) return;
      body.removeAttribute("aria-busy");
      if (!got.ok) return body.replaceChildren(el("p", "wb-note", got.error.message));
      drawRepo(got.data);
    }

    function drawRepo(repo: Open): void {
      const added = repo.files.reduce((sum, file) => sum + (file.added ?? 0), 0);
      const removed = repo.files.reduce((sum, file) => sum + (file.removed ?? 0), 0);
      const summary = el(
        "p", "wb-sum",
        el("span", "", "On ", el("b", "wb-mono", repo.detached ? "no branch" : repo.branch)),
        repo.total > 0 ? el("span", "", plural(repo.total, "file")) : null,
        added > 0 ? el("span", "wb-plus", `+${added.toLocaleString("en-US")}`) : null,
        removed > 0 ? el("span", "wb-minus", `−${removed.toLocaleString("en-US")}`) : null,
        repo.unpushed > 0 ? el("span", "", `${plural(repo.unpushed, "commit")} not pushed`) : null,
        repo.behind > 0 ? el("span", "", `${plural(repo.behind, "commit")} behind`) : null,
      );
      if (repo.files.length === 0) return drawClean(repo, summary);

      const picked = new Set(repo.files.map((file) => file.path));
      const boxes: HTMLInputElement[] = [];
      const all = el("input");
      all.type = "checkbox";
      const count = el("span");
      const status = el("p", "wb-status");
      status.setAttribute("role", "status");
      const commit = button("Commit", "", (self) => void send(self, "Committing…", false));
      const push = button("Commit and push", "wb-btn--main", (self) => void send(self, "Pushing…", true));
      const pr = button("Open pull request", "", () => askPr());
      const drop = button("Discard", "wb-btn--danger", () => void discard());
      push.hidden = !repo.hasRemote;
      /* A pull request needs an account connected on the GitHub page, which is there only once GitHub is switched on. */
      pr.hidden = !repo.github || !document.querySelector('[data-wb="github"]');
      const sync = () => {
        all.checked = picked.size === repo.files.length;
        all.indeterminate = picked.size > 0 && !all.checked;
        count.textContent = `${picked.size} of ${plural(repo.files.length, "file")} chosen`;
        for (const act of [commit, push, pr, drop]) act.disabled = picked.size === 0;
      };
      all.addEventListener("change", () => {
        picked.clear();
        for (const [i, file] of repo.files.entries()) {
          boxes[i]!.checked = all.checked;
          if (all.checked) picked.add(file.path);
        }
        sync();
      });

      const list = el("div", "wb-files", el("div", "wb-files__all", el("label", "", all, count)));
      for (const file of repo.files) {
        const box = el("input");
        box.type = "checkbox";
        box.checked = true;
        box.setAttribute("aria-label", `Choose ${file.path}`);
        box.addEventListener("change", () => {
          if (box.checked) picked.add(file.path);
          else picked.delete(file.path);
          sync();
        });
        boxes.push(box);
        list.append(fileRow(file, box));
      }

      const message = el("textarea");
      message.rows = 2;
      message.maxLength = 5000;
      message.value = draft.message;
      message.placeholder = "Say what changed";
      message.addEventListener("input", () => (draft.message = message.value));
      const branch = el("input", "wb-mono");
      branch.maxLength = 80;
      branch.value = draft.branch;
      branch.placeholder = repo.detached ? "fix/login" : repo.branch;
      branch.autocapitalize = "off";
      branch.spellcheck = false;
      branch.addEventListener("input", () => (draft.branch = branch.value));
      const name = el("input"), email = el("input");
      name.autocomplete = "name";
      email.type = "email";
      email.autocomplete = "email";
      const who = el("div", "wb-inline", el("label", "wb-field wb-field--grow", el("span", "", "Your name, for the commit"), name), el("label", "wb-field wb-field--grow", el("span", "", "Your email"), email));
      who.hidden = true;

      async function run(push: boolean, title: string | null, text: string, to: string): Promise<string | null> {
        const files = repo.files.filter((file) => picked.has(file.path)).map((file) => file.path);
        const got = await call<Done>(api, "POST", {
          action: "commit", repo: repo.path, files, message: message.value.trim() || title || "", branch: to, push,
          ...(title === null ? {} : { pr: { title, body: text } }),
          ...(who.hidden ? {} : { who: { name: name.value, email: email.value } }),
        });
        if (!got.ok) {
          if (got.error.code === "identity") {
            who.hidden = false;
            name.focus();
          }
          return got.error.message;
        }
        draft.message = draft.branch = "";
        const done = got.data;
        if (done.prUrl) window.open(done.prUrl, "_blank", "noopener");
        await load(done.prError ?? (done.prUrl ? `Pull request opened from ${done.branch}: ${done.prUrl}` : done.pushed ? `Committed ${done.commit} and pushed to ${done.branch}.` : `Committed ${done.commit} on ${done.branch}.`));
        return null;
      }

      async function send(self: HTMLButtonElement, label: string, push: boolean): Promise<void> {
        if (message.value.trim() === "") {
          say(status, "Say what changed first.", "bad");
          return message.focus();
        }
        say(status, "");
        const wrong = await busy(self, label, () => run(push, null, "", branch.value.trim()));
        if (wrong) {
          say(status, wrong, "bad");
          sync();
        }
      }

      function askPr(): void {
        const [title, branchName] = [prForm.elements.namedItem("title") as HTMLInputElement, prForm.elements.namedItem("branch") as HTMLInputElement];
        title.value = message.value.split("\n")[0]!.trim().slice(0, 200);
        /* A pull request needs a branch of its own, so one is suggested when the repo sits on its main branch. */
        branchName.value = branch.value.trim() || (/^(main|master|develop|trunk)$/.test(repo.branch) || repo.detached ? branchFrom(message.value) : repo.branch);
        say(prStatus, "");
        submitPr = (heading, text, to) => run(true, heading, text, to);
        prBox.showModal();
        title.focus();
      }

      async function discard(): Promise<void> {
        const files = [...picked];
        root.querySelector("[data-ch-discard-title]")!.textContent = files.length === 1 ? `Discard changes to ${files[0]}?` : `Discard changes to ${files.length} files?`;
        discardBox.returnValue = "";
        discardBox.showModal();
        await new Promise((done) => discardBox.addEventListener("close", done, { once: true }));
        if (discardBox.returnValue !== "yes") return;
        const got = await busy(drop, "Discarding…", () => call<{ discarded: number; copy: string | null }>(api, "POST", { action: "discard", repo: repo.path, files }));
        if (!got.ok) return say(status, got.error.message, "bad");
        await load(`Discarded ${plural(got.data.discarded, "file")}.${got.data.copy ? ` A copy is in ~/${got.data.copy} for 7 days.` : ""}`);
      }

      const box = el(
        "div", "wb-card wb-commit",
        el("label", "wb-field", el("span", "", "Commit message"), message),
        el("label", "wb-field", el("span", "", repo.detached ? "New branch" : "New branch (optional)"), branch),
        who, status, el("div", "wb-commit__acts", push, commit, pr, drop),
      );
      sync();
      body.replaceChildren(summary, list, ...(repo.total > repo.files.length ? [el("p", "wb-fine", `Showing the first ${repo.files.length} of ${repo.total.toLocaleString("en-US")} files.`)] : []), box);
    }

    function drawClean(repo: Open, summary: HTMLElement): void {
      const status = el("p", "wb-status");
      status.setAttribute("role", "status");
      const said = repo.last ? `Nothing has changed since the last commit, “${repo.last.subject}”.` : "Nothing here yet.";
      const push = button(`Push ${plural(repo.unpushed, "commit")}`, "wb-btn--main", async (self) => {
        const got = await busy(self, "Pushing…", () => call<Done>(api, "POST", { action: "commit", repo: repo.path, files: null, push: true }));
        if (!got.ok) return say(status, got.error.message, "bad");
        await load(`Pushed to ${got.data.branch}.`);
      });
      push.hidden = repo.unpushed === 0 || !repo.hasRemote || repo.detached;
      body.replaceChildren(summary, el("div", "wb-empty", el("p", "", said), push, status));
    }

    function fileRow(file: File, box: HTMLInputElement): HTMLElement {
      const open = el(
        "button", "wb-file__open",
        el("span", "wb-file__kind", KIND[file.kind]),
        el("span", "wb-file__path", file.path),
        file.binary || file.large
          ? el("span", "wb-row__sub", file.binary ? "Not text" : "Large file")
          : el("span", "wb-file__n", file.added ? el("span", "wb-plus", `+${file.added}`) : null, file.removed ? el("span", "wb-minus", `−${file.removed}`) : null),
      );
      open.type = "button";
      open.setAttribute("aria-expanded", "false");
      const diff = el("div", "wb-diff");
      diff.hidden = true;
      let read = false;
      open.addEventListener("click", async () => {
        diff.hidden = !diff.hidden;
        open.setAttribute("aria-expanded", String(!diff.hidden));
        if (read || diff.hidden) return;
        read = true;
        diff.replaceChildren(el("p", "wb-diff__say", "Reading…"));
        const got = await call<{ diff: string; cut: boolean }>(`${api}?repo=${encodeURIComponent(chosen)}&file=${encodeURIComponent(file.path)}`);
        if (!got.ok) {
          read = false;
          return diff.replaceChildren(el("p", "wb-diff__say", got.error.message));
        }
        diff.replaceChildren(...drawDiff(got.data.diff, got.data.cut));
      });
      return el("div", "wb-file", el("div", "wb-file__row", box, open), diff);
    }

    prForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const field = (name: string) => (prForm.elements.namedItem(name) as HTMLInputElement).value.trim();
      if (field("title") === "") return say(prStatus, "Give the pull request a title.", "bad");
      const wrong = await busy(prForm.querySelector<HTMLButtonElement>("[type=submit]")!, "Opening…", () => submitPr!(field("title"), field("body"), field("branch")));
      if (wrong) say(prStatus, wrong, "bad");
      else prBox.close();
    });
    root.querySelector("[data-ch-pr-close]")!.addEventListener("click", () => prBox.close());
    refresh.addEventListener("click", () => void load());
    return { load: () => void load() };
  });
}

export interface ChangedFiles { files: { path: string; kind: "added" | "changed" | "deleted"; added?: number; removed?: number; binary?: boolean }[]; total: number }

/** Changed files as a list. Each opens to its diff, read with `&file=` behind the path the list came from. */
export function drawFiles(from: string, got: ChangedFiles): HTMLElement[] {
  const list = el("div", "wb-files");
  for (const file of got.files) {
    const open = el(
      "button", "wb-file__open",
      el("span", "wb-file__kind", KIND[file.kind]), el("span", "wb-file__path", file.path),
      file.binary ? el("span", "wb-row__sub", "Not text") : el("span", "wb-file__n", file.added ? el("span", "wb-plus", `+${file.added}`) : null, file.removed ? el("span", "wb-minus", `−${file.removed}`) : null),
    );
    open.type = "button";
    open.setAttribute("aria-expanded", "false");
    const diff = el("div", "wb-diff");
    diff.hidden = true;
    let read = false;
    open.addEventListener("click", async () => {
      diff.hidden = !diff.hidden;
      open.setAttribute("aria-expanded", String(!diff.hidden));
      if (read || diff.hidden) return;
      read = true;
      diff.replaceChildren(el("p", "wb-diff__say", "Reading…"));
      const text = await call<{ diff: string; cut: boolean }>(`${from}&file=${encodeURIComponent(file.path)}`);
      if (!text.ok) read = false;
      diff.replaceChildren(...(text.ok ? drawDiff(text.data.diff, text.data.cut) : [el("p", "wb-diff__say", text.error.message)]));
    });
    list.append(el("div", "wb-file", el("div", "wb-file__row", open), diff));
  }
  return got.total > got.files.length ? [list, el("p", "wb-fine", `Showing the first ${got.files.length} of ${got.total.toLocaleString("en-US")} files.`)] : [list];
}

export function drawDiff(text: string, cut: boolean): HTMLElement[] {
  const rows = parseDiff(text);
  if (rows.length === 0) return [el("p", "wb-diff__say", /^Binary files/m.test(text) ? "This file is not text, so its changes cannot be shown." : "No lines changed. The file is empty, or only its permissions are different.")];
  const table = el("tbody");
  for (const row of rows.slice(0, MAX_ROWS)) {
    const line = el("tr", "", el("td", "", row.old === null ? "" : String(row.old)), el("td", "", row.now === null ? "" : String(row.now)), el("td", "", row.kind === "@" ? row.text : `${row.kind} ${row.text}`));
    line.dataset.k = row.kind;
    table.append(line);
  }
  return [el("table", "", table), ...(cut || rows.length > MAX_ROWS ? [el("p", "wb-diff__say", "The rest of this diff is not shown. Open the file under Files to see all of it.")] : [])];
}
