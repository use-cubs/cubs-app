/**
 * Date formatting.
 *
 * Written by hand instead of Intl.DateTimeFormat because the output must not
 * depend on the host's locale. A CI box or a container with LANG unset will
 * happily render "12月2日" or "02/12/2026" into a published page, and it only
 * shows up on the machine that built it.
 */
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** Dec 2, 2026 */
export function shortDate(date: Date): string {
  return `${MONTHS[date.getUTCMonth()].slice(0, 3)} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

/** December 2, 2026 */
export function longDate(date: Date): string {
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

/** 2026-12-02, for <time datetime> and structured data. */
export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}
