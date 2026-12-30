/**
 * A game of The Den only names the engine it was written for (engine/): over a megabyte that is the same in all of them. The locked
 * frame can load nothing, so the engine is fetched here, where the browser keeps it, and written into the page before it opens.
 */
const TAG = /<script data-engine="([0-9a-f]{12}\.js)"><\/script>/;
const kept = new Map<string, Promise<string>>();

/** The page with its engine in it, as one file that works anywhere. The first games have none, and come back as they are. */
export async function withEngine(html: string): Promise<string> {
  const name = TAG.exec(html)?.[1];
  if (!name) return html;
  const engine = kept.get(name) ?? fetch(`/engine/${name}`).then((response) => (response.ok ? response.text() : Promise.reject(new Error(`The engine answered ${response.status}.`))));
  kept.set(name, engine);
  engine.catch(() => kept.delete(name));
  const code = await engine;
  return html.replace(TAG, () => `<script data-engine="${name}">${code}</script>`);
}
