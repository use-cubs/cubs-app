/** An idea for the cubs written before signing in, kept in this browser for an hour. The app brings the person back to /den/ with it. */
const KEY = "cubs.den-idea", HOUR = 3_600_000;

export const keepDenIdea = (idea: string): void => { try { localStorage.setItem(KEY, JSON.stringify({ idea: idea.slice(0, 240), at: Date.now() })); } catch { /* they write it again */ } };
export function keptDenIdea(): string | null {
  try {
    const { idea, at } = JSON.parse(localStorage.getItem(KEY) ?? "null") as { idea: string; at: number };
    return typeof idea === "string" && idea !== "" && Date.now() - at < HOUR ? idea : null;
  } catch {
    return null;
  }
}
export const dropDenIdea = (): void => { try { localStorage.removeItem(KEY); } catch { /* nothing was kept */ } };
/** In the app: somebody wrote an idea on /den/, and has signed in since. */
export function backToTheDen(): void {
  if (keptDenIdea() !== null && document.querySelector('[data-app]:not([data-start="signin"])')) location.replace("/den/");
}
