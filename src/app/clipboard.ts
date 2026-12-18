/**
 * Copy text to the clipboard.
 *
 * The Clipboard API refuses when the page is not focused, on a page that is not a secure context, and in some embedded
 * browsers, and a person pressing Copy should not be told to select by hand for that. The older selection copy works in
 * those cases, so it is tried before giving up. Rejects only when both fail.
 */
export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    if (!selectionCopy(text)) throw error;
  }
}

function selectionCopy(text: string): boolean {
  const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const area = document.createElement("textarea");
  area.value = text;
  area.readOnly = true;
  /* On screen (a copy from an element outside the viewport is refused by some browsers) but invisible and unclickable. */
  area.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;pointer-events:none;";
  document.body.append(area);
  area.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  area.remove();
  before?.focus({ preventScroll: true });
  return copied;
}
