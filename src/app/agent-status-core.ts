/**
 * What the Agents page makes of the computer's answer: the state of each row, and the words for it. No imports and no
 * page, so scripts/test-workspace.mjs can run it as it is.
 */

/** What `GET /term/<computer>/agents` returns: which of the asked-for programs exist, who is signed in, which keys are saved. */
export interface Probe {
  installed: string[];
  signedIn: Record<string, boolean>;
  /** The names of the variables saved by the key window, never their values. */
  keys: string[];
}

export type AgentState = "unknown" | "installed" | "missing" | "arriving" | "installing" | "stalled";

/** An install that has not shown up after this long is called stalled and the person is told where to look. */
export const STALL_MS = 120_000;
/** The page stops asking after this long; a person can still press Check again. */
export const GIVE_UP_MS = 15 * 60_000;

/** The agents a computer installs by itself on its very first start (machine/entrypoint.sh). */
export const FIRST_START_AGENTS: readonly string[] = ["claude-code", "codex"];
/** How long that may take before the page offers Install after all. Measured on 1 vCPU, 28 Dec 2026: about 90 seconds for both. */
export const FIRST_START_MS = 180_000;
/** Where the tab that started a computer for the first time keeps when that was. */
export const firstStartKey = (computerId: string): string => `cubs.first-start.${computerId}`;

/** The program a start line runs: its first word. `openclaw dashboard` is the program `openclaw`. */
export const binOf = (start: string): string => start.trim().split(/\s+/)[0] ?? "";

/** The query for the programs of these start lines, each once. */
export function binsQuery(starts: readonly string[]): string {
  return [...new Set(starts.map(binOf).filter(Boolean))].join(",");
}

/**
 * The state of one agent. `probe` is null when the computer could not be asked (not running, an older image, no answer);
 * then nothing is claimed, except that an install the person started is still shown as under way. `firstStart` is when the
 * computer was first started, given only for an agent it installs by itself.
 */
export function stateFor(bin: string, probe: Probe | null, startedAt: number | null, now: number, firstStart: number | null = null): AgentState {
  if (probe?.installed.includes(bin)) return "installed";
  if (startedAt !== null && now - startedAt < GIVE_UP_MS) return now - startedAt < STALL_MS ? "installing" : "stalled";
  if (firstStart !== null && now - firstStart < FIRST_START_MS) return "arriving";
  return probe ? "missing" : "unknown";
}

export interface SignIn {
  /** `ok` is a sign-in or key that exists; `none` is a checked absence; `unknown` is an agent this page cannot read. */
  tone: "ok" | "none" | "unknown";
  label: string;
}

/**
 * Whether an agent is signed in. Only for an agent whose vendor names the file its sign-in lives in (`hasFile`); for the rest
 * the page cannot tell, and says so rather than guessing. A saved API key counts: it is what the agent then uses.
 */
export function signInFor(agentId: string, hasFile: boolean, probe: Probe | null, keyNames: readonly string[]): SignIn {
  if (!probe) return { tone: "unknown", label: "" };
  const key = keyNames.find((name) => probe.keys.includes(name));
  if (hasFile && probe.signedIn[agentId]) return { tone: "ok", label: "Signed in" };
  if (key) return { tone: "ok", label: `API key saved (${key})` };
  if (hasFile) return { tone: "none", label: "No sign-in found" };
  return { tone: "unknown", label: "" };
}

/** The line under an agent's name, from its state and sign-in. */
export function stateLine(state: AgentState, signIn: SignIn): string {
  switch (state) {
    case "installed":
      return signIn.label ? `Installed · ${signIn.label}` : "Installed";
    case "arriving":
      return "Installing by itself, about a minute…";
    case "installing":
      return "Installing in the terminal…";
    case "stalled":
      return "Not finished yet";
    case "missing":
      return "Not installed";
    default:
      return "";
  }
}

/** Why the computer could not be asked, in words for the banner above the list. */
export function whyUnknown(status: number, error: string | undefined): string {
  if (error === "not_running" || status === 409) return "Start this computer to see which agents are installed and to install one.";
  if (error === "unsupported" || status === 501) return "This computer was made before the agent check existed, so what is installed cannot be shown. Install and Run still work. Pause it and start it again to get the check.";
  if (error === "signed_out" || status === 401) return "Sign in again to see which agents are installed.";
  if (status === 0 || error === "unreachable") return "The computer did not answer. Check your connection, then press Check again.";
  return "Could not tell which agents are installed. Press Check again in a moment.";
}
