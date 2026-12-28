/**
 * The pure parts of the Install window: what may be typed, and the exact lines that are. No imports and no page, so
 * scripts/test-workspace.mjs can run them, and run the line they build in a real shell.
 */
/** What a start or login command may contain: words, dots, dashes, slashes. Anything else is not typed. */
const SAFE_WORDS = /^[A-Za-z0-9][A-Za-z0-9 ._:/@=-]*$/;

/** A key as the vendors issue them: printable characters, no spaces. Also what keeps a newline out of the typed line. */
export const KEY_SHAPE = /^[\x21-\x7e]{8,512}$/;

/** The line typed after the install: the agent starts, or its login runs, in a fresh shell that has the new PATH. */
export function composeRun(install: string, then: string | null): string {
  if (!then || !SAFE_WORDS.test(then)) return install;
  return `${install} && exec bash -lic '${then}; exec bash -l'`;
}

/** What a new computer installs by itself on its first start (machine/entrypoint.sh): the program, and how to spot that installer. */
const FIRST_START: Record<string, { bin: string; script: string }> = {
  "claude-code": { bin: "claude", script: "claude.ai/install.sh" },
  codex: { bin: "codex", script: "codex/install.sh" },
};

/**
 * The install line for an agent a new computer also installs by itself. Two installers of the same program at once break
 * each other's download ("Download failed", seen on real computers on 28 Dec 2026), so this one waits for the first, and
 * runs only if the program is still not there. Every other agent's line comes back as it is.
 */
export function afterFirstStart(agentId: string, install: string): string {
  const own = Object.hasOwn(FIRST_START, agentId) ? FIRST_START[agentId] : undefined;
  if (!own) return install;
  const there = `[ -x ~/.local/bin/${own.bin} ]`;
  return `until ${there} || ! pgrep -u "$(id -u)" -f ${own.script} >/dev/null; do echo "This new computer is already installing it. One moment."; sleep 5; done; ${there} || ${install}`;
}

const quote = (value: string) => `'${value.replace(/'/g, "'\\''")}'`;

/**
 * The line the hidden terminal runs. `entries` are variable names from the catalog and the key the person pasted. The names
 * are checked here as well; the key is quoted, and KEY_SHAPE has already refused anything that could end the line.
 */
export function saveScript(entries: Array<[string, string]>): string {
  for (const [name] of entries) if (!/^[A-Z][A-Z0-9_]*$/.test(name)) throw new Error("not an environment variable name");
  const drop = entries.map(([name]) => `-e '^export ${name}='`).join(" ");
  /* %q, not %s: the file is sourced by every new shell, so the value in it must be quoted for a shell. A key holding a quote,
     a $( ) or a semicolon is then read back as itself and never run. */
  const format = entries.map(([name]) => `export ${name}=%q\\n`).join("");
  const values = entries.map(([, value]) => quote(value)).join(" ");
  return [
    "unset HISTFILE; umask 077; mkdir -p ~/.cubs",
    `{ grep -v ${drop} ~/.cubs/env 2>/dev/null; printf '${format}' ${values}; } > ~/.cubs/env.new`,
    "mv ~/.cubs/env.new ~/.cubs/env",
    "{ grep -qs 'cubs/env' ~/.bashrc || printf '\\n[ -f ~/.cubs/env ] && . ~/.cubs/env\\n' >> ~/.bashrc; }",
    "echo CUBS-$((40+2))-SAVED; exit",
  ].join(" && ");
}
