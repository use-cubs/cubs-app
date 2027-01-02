/** Reading a Cubit's answer as it comes in: one line of JSON for every piece of it. Used by its owner's page and by its public one. */
export type Said = { ok: true; why: "end" | "length" | "stopped" } | { ok: false; message: string };
export interface Hearing { word(word: string): void; waking(): void }

export async function ask(path: string, body: object, hear: Hearing, signal: AbortSignal): Promise<Said> {
  let some = false;
  const stopped = (): Said => ({ ok: true, why: "stopped" }), lost = "The connection was lost. Try again.";
  try {
    const answer = await fetch(path, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
    if (!answer.ok || !answer.body || !(answer.headers.get("content-type") ?? "").includes("ndjson")) {
      const told = (await answer.json().catch(() => null)) as { error?: { message?: string } } | null;
      return { ok: false, message: told?.error?.message ?? lost };
    }
    const reader = answer.body.pipeThrough(new TextDecoderStream()).getReader();
    let left = "";
    for (;;) {
      const { done, value } = await reader.read();
      left += done ? "\n" : value;
      const lines = left.split("\n");
      left = lines.pop()!;
      for (const line of lines) {
        if (line.trim() === "") continue;
        const part = JSON.parse(line) as { word?: string; end?: { why: "end" | "length" }; doing?: string; error?: string };
        if (part.word !== undefined) { some = true; hear.word(part.word); }
        else if (part.doing === "waking") hear.waking();
        else if (part.error !== undefined) return { ok: false, message: part.error };
        else if (part.end) return { ok: true, why: part.end.why };
      }
      if (done) return some ? { ok: true, why: "length" } : { ok: false, message: lost };
    }
  } catch {
    return signal.aborted ? stopped() : { ok: false, message: lost };
  }
}

/** Keeps a list at its end while something is added to it, unless whoever reads has scrolled up. */
export function follow(box: HTMLElement): () => void {
  let held = true;
  box.addEventListener("scroll", () => { held = box.scrollHeight - box.scrollTop - box.clientHeight < 60; }, { passive: true });
  return () => { if (held) box.scrollTop = box.scrollHeight; };
}
/** A text field that grows with what is written, and sends on Enter. */
export function growing(field: HTMLTextAreaElement, form: HTMLFormElement): () => void {
  const fit = (): void => { field.style.height = "auto"; field.style.height = `${field.scrollHeight}px`; };
  field.addEventListener("input", fit);
  field.addEventListener("keydown", (event) => { if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); form.requestSubmit(); } });
  return fit;
}
