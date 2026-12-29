/** An idea written on a public page (/make/, /made/<id>/), kept in this browser until the person is signed in and in front of a computer. */
const KEY = "cubs.make-idea";

export const keepIdea = (idea: string): void => { try { localStorage.setItem(KEY, idea.slice(0, 2000)); } catch { /* the box in the app is then empty */ } };
export const ideaWaiting = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
export function takeIdea(): string | null {
  const idea = ideaWaiting();
  try { localStorage.removeItem(KEY); } catch { /* nothing was kept */ }
  return idea;
}
