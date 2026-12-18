/**
 * The parts of the Tools tab that are plain functions, with no page and no imports, so a test can run them as they are:
 * what a name, a command or an address may contain, the line each agent's own CLI wants to add or remove a tool, and how
 * to read the names of the tools out of each agent's settings file.
 *
 * Nothing typed in the page reaches a shell except through `buildAdd` and `buildRemove`, and those accept only the
 * characters below. There are no quotes, no `$`, no `;`, no `&`, no `|`, no backticks and no spaces inside a word, so the
 * line needs no quoting and nothing in it can end the command and start another.
 */

/** A tool's name: what the agent's CLI is told to call it. Letters, digits, `_` and `-`, starting with a letter or digit. */
export const TOOL_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;

/** A command to run locally, as plain words. Spaces separate the words; nothing else a shell reads is allowed. */
export const SAFE_COMMAND = /^[A-Za-z0-9][A-Za-z0-9 ._:/@=,+-]{0,199}$/;

/** A web address. https only, and no query or fragment: a key in an address would end up in the command history. */
export const SAFE_URL = /^https:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?(\/[A-Za-z0-9._~@:,+=%/-]*)?$/;

export type ToolAgentId = "claude-code" | "codex" | "gemini-cli";

/** What a tool is: a program the agent starts on the computer, or a server it reaches over the web. */
export type ToolSpec = { kind: "command"; command: string } | { kind: "url"; url: string };

/**
 * The line that adds a tool to one agent, in the agent's own CLI. Always at the user level, so the tool is there from every
 * folder: Claude Code and Gemini CLI default to one project, and the settings are read from the home folder.
 * Throws when anything is outside what is allowed, so a caller cannot run a line this module did not approve.
 */
export function buildAdd(agent: ToolAgentId, name: string, spec: ToolSpec): string {
  if (!TOOL_NAME.test(name)) throw new Error("bad name");
  if (spec.kind === "url") {
    if (!SAFE_URL.test(spec.url)) throw new Error("bad address");
    if (agent === "claude-code") return `claude mcp add --scope user --transport http ${name} ${spec.url}`;
    if (agent === "codex") return `codex mcp add ${name} --url ${spec.url}`;
    return `gemini mcp add --scope user --transport http ${name} ${spec.url}`;
  }
  if (!SAFE_COMMAND.test(spec.command)) throw new Error("bad command");
  const words = spec.command.split(" ").filter(Boolean);
  if (words.length === 0) throw new Error("bad command");
  if (agent === "claude-code") return `claude mcp add --scope user --transport stdio ${name} -- ${words.join(" ")}`;
  if (agent === "codex") return `codex mcp add ${name} -- ${words.join(" ")}`;
  /* Gemini CLI reads a leading `-y` as its own option; its page puts `--` between the command and the words after it. */
  const [first, ...rest] = words;
  return `gemini mcp add --scope user ${name} ${first}${rest.length ? ` -- ${rest.join(" ")}` : ""}`;
}

/** The line that removes a tool, or null where the agent's page documents no such command (Codex) or the name is odd. */
export function buildRemove(agent: ToolAgentId, name: string): string | null {
  if (!TOOL_NAME.test(name)) return null;
  if (agent === "claude-code") return `claude mcp remove ${name}`;
  if (agent === "gemini-cli") return `gemini mcp remove --scope user ${name}`;
  return null;
}

/** One tool found in a settings file. Only what the list shows: never a command's words, a header or a variable's value. */
export interface FoundTool {
  name: string;
  /** Reached over the web (true) or started on the computer (false). */
  remote: boolean;
  /** The address's host name for a remote one, without the path or anything after it. */
  host: string;
}

function hostOf(value: unknown): string {
  if (typeof value !== "string") return "";
  try {
    return new URL(value).hostname;
  } catch {
    return "";
  }
}

function fromJsonServers(servers: unknown): FoundTool[] {
  if (!servers || typeof servers !== "object" || Array.isArray(servers)) return [];
  const found: FoundTool[] = [];
  for (const [name, raw] of Object.entries(servers as Record<string, unknown>)) {
    const entry = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const address = entry.url ?? entry.httpUrl;
    const remote = typeof address === "string" || entry.type === "http" || entry.type === "sse";
    found.push({ name, remote, host: remote ? hostOf(address) : "" });
  }
  return found;
}

/** Claude Code keeps user-level tools under `mcpServers` at the top of ~/.claude.json. Null when it is not JSON. */
export function readClaude(text: string): FoundTool[] | null {
  try {
    const data = JSON.parse(text) as { mcpServers?: unknown };
    return fromJsonServers(data?.mcpServers);
  } catch {
    return null;
  }
}

/** Gemini CLI keeps them under `mcpServers` in ~/.gemini/settings.json. Null when it is not JSON. */
export function readGemini(text: string): FoundTool[] | null {
  return readClaude(text);
}

/**
 * Codex keeps each in a `[mcp_servers.<name>]` table of ~/.codex/config.toml. Only those headers and their `command` and
 * `url` keys are looked at, line by line: this is not a TOML parser and does not need to be one. A table such as
 * `[mcp_servers.<name>.env]` belongs to the same tool and adds nothing.
 */
export function readCodex(text: string): FoundTool[] {
  const found: FoundTool[] = [];
  let current: FoundTool | null = null;
  for (const line of text.split(/\r?\n/)) {
    const header = /^\s*\[\s*([^\]]+?)\s*\]\s*(?:#.*)?$/.exec(line);
    if (header) {
      const match = /^mcp_servers\.(?:"([^"]+)"|([A-Za-z0-9_-]+))$/.exec(header[1]!);
      current = match ? { name: (match[1] ?? match[2])!, remote: false, host: "" } : null;
      if (current) found.push(current);
      continue;
    }
    if (!current) continue;
    const url = /^\s*url\s*=\s*"([^"]*)"/.exec(line);
    if (url) {
      current.remote = true;
      current.host = hostOf(url[1]);
    }
  }
  return found;
}

export function readTools(agent: ToolAgentId, text: string): FoundTool[] | null {
  if (agent === "claude-code") return readClaude(text);
  if (agent === "gemini-cli") return readGemini(text);
  return readCodex(text);
}
