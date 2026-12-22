/** A unified diff as rows with line numbers. Plain functions, so a test can run them. */
export interface DiffLine {
  kind: "+" | "-" | " " | "@";
  old: number | null;
  now: number | null;
  text: string;
}

export function parseDiff(diff: string): DiffLine[] {
  const rows: DiffLine[] = [];
  let old = 0, now = 0, inside = false;
  for (const line of diff.split("\n")) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/.exec(line);
    if (hunk) {
      old = Number(hunk[1]);
      now = Number(hunk[2]);
      inside = true;
      rows.push({ kind: "@", old: null, now: null, text: hunk[3] ? `Line ${now} · ${hunk[3]}` : `Line ${now}` });
    } else if (!inside || line === "") continue;
    else if (line.startsWith("+")) rows.push({ kind: "+", old: null, now: now++, text: line.slice(1) });
    else if (line.startsWith("-")) rows.push({ kind: "-", old: old++, now: null, text: line.slice(1) });
    else if (line.startsWith(" ")) rows.push({ kind: " ", old: old++, now: now++, text: line.slice(1) });
  }
  return rows;
}

/** A branch name out of a commit message: `Fix login on Safari!` is `fix-login-on-safari`. */
export function branchFrom(message: string): string {
  const words = message.split("\n")[0]!.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
  return words || "changes";
}
