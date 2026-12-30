/** What an agent wrote, without the marks of Markdown, because it is shown as text: in the app and in a mail. */
export const plain = (text: string): string =>
  text
    .replace(/^ *```.*\n?/gm, "")
    .replace(/^ {0,3}#{1,6} +/gm, "")
    .replace(/\*\*(\S(?:.*?\S)?)\*\*/g, "$1")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/\[([^\]\n]+)\]\((https?:[^)\s]+)\)/g, "$1 ($2)")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
