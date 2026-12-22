/**
 * "Back up your files" on the Machine page: the home folder as one archive, saved by the browser.
 *
 * The archive is made by the computer and passed through as it is made, so it can be as large as the disk. A download the
 * page starts cannot show an error as a file, so the page first asks whether a backup can be made (`probe`), says why not
 * when it cannot, and only then starts the download.
 */
import { relayHttp } from "./relay-route.ts";

/** What to tell a person for each way asking can fail. Nothing here names a server or a path. */
export function explainBackup(status: number, error: string | undefined): string {
  if (error === "busy" || status === 429) return "A backup is already being made. Try again when it is done.";
  if (error === "unsupported" || status === 501) return "This computer was made before backups existed. Pause it and start it again to use them.";
  if (error === "not_running" || status === 409) return "Start the computer first. A backup reads its disk.";
  if (error === "signed_out" || status === 401) return "You are signed out. Sign in again.";
  if (error === "unreachable" || status === 0 || status === 503) return "The computer did not answer. Try again in a moment.";
  return "Could not start the backup. Try again in a moment.";
}

export function wireBackup(): void {
  const root = document.querySelector<HTMLElement>("[data-backup]");
  const go = root?.querySelector<HTMLButtonElement>("[data-backup-go]");
  const scope = root?.querySelector<HTMLSelectElement>("[data-backup-scope]");
  const status = root?.querySelector<HTMLElement>("[data-backup-status]");
  const computerId = root?.dataset.computerId ?? "";
  if (!root || !go || !scope || !status || !computerId || go.disabled) return;

  const say = (text: string, bad = false) => {
    status.textContent = text;
    status.classList.toggle("is-bad", bad);
  };

  go.addEventListener("click", async () => {
    const chosen = scope.value === "all" ? "all" : "files";
    go.disabled = true;
    say("Checking…");
    let answer: { ok?: boolean; error?: string } = { ok: false, error: "unreachable" };
    let code = 0;
    try {
      const response = await fetch(await relayHttp(computerId, `/backup?scope=${chosen}&probe=1`), { credentials: "same-origin", cache: "no-store" });
      code = response.status;
      answer = (await response.json().catch(() => ({ ok: false, error: "failed" }))) as { ok?: boolean; error?: string };
    } catch {
      /* unreachable */
    }
    if (!answer.ok) {
      say(explainBackup(code, answer.error), true);
      go.disabled = false;
      return;
    }
    say("The download has started. A large disk takes a while to be made, so keep this page open. If it stops, press the button again.");
    const link = document.createElement("a");
    link.href = await relayHttp(computerId, `/backup?scope=${chosen}`);
    link.rel = "noopener";
    link.download = "";
    document.body.append(link);
    link.click();
    link.remove();
    /* The browser owns the download from here; the button is free again so a second one can be asked for. */
    setTimeout(() => {
      go.disabled = false;
    }, 5000);
  });
}
