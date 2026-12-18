/**
 * What the Tools tab knows: which agents it can add a tool to, and a short list of tools to pick from.
 *
 * A "tool" here is an MCP server: something an agent can call, such as a documentation search. Each agent keeps its own
 * list, in its own settings file, and is given a tool by its own CLI. So the tab does not keep a list of its own: it reads
 * the agents' settings files on the computer, and "Add tool" opens a terminal that runs the agent's own command.
 *
 * Only agents whose page documents that command are here. Every phrase in `mentions` and every address in `TOOLS` is
 * fetched again by `npm run check:agents`, which fails when a page stops showing it. Other agents (Cursor, Copilot CLI,
 * OpenCode, ...) are not listed: they keep tools in their own settings, and no command for them was read from a page yet.
 *
 * The commands themselves are built in src/app/tools-core.ts, which only accepts plain words.
 */
import type { ToolAgentId } from "../app/tools-core";

export interface ToolAgent {
  id: ToolAgentId;
  name: string;
  /** The same id as in the agents catalog, so the tab can say whether the agent is installed. */
  agentId: string;
  /** Where its tools are kept, relative to the home folder: what the file route reads. */
  file: string;
  /** The vendor's page for adding a tool, and a plain-text copy of it to check against when the page is drawn by script. */
  source: string;
  checkUrl: string;
  /** What that page must still say for the commands this tab builds to be right. */
  mentions: string[];
  /** The command a person can run to see what the agent has, for when its settings file cannot be read here. */
  listCommand: string;
}

export const TOOL_AGENTS: ToolAgent[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    agentId: "claude-code",
    file: ".claude.json",
    source: "https://code.claude.com/docs/en/mcp",
    checkUrl: "https://code.claude.com/docs/en/mcp.md",
    mentions: ["claude mcp add", "--transport http", "--transport stdio", "--scope user", "claude mcp remove", "claude mcp list", "~/.claude.json"],
    listCommand: "claude mcp list",
  },
  {
    id: "codex",
    name: "Codex",
    agentId: "codex",
    file: ".codex/config.toml",
    source: "https://learn.chatgpt.com/docs/extend/mcp",
    checkUrl: "https://learn.chatgpt.com/docs/extend/mcp.md",
    mentions: ["codex mcp add", "--url", "codex mcp list", "~/.codex/config.toml", "mcp_servers"],
    listCommand: "codex mcp list",
  },
  {
    id: "gemini-cli",
    name: "Gemini CLI",
    agentId: "gemini-cli",
    file: ".gemini/settings.json",
    source: "https://www.geminicli.com/docs/tools/mcp-server",
    checkUrl: "https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/tools/mcp-server.md",
    mentions: ["gemini mcp add", "--transport http", "-s, --scope", "gemini mcp remove", "gemini mcp list", "~/.gemini/settings.json", "mcpServers"],
    listCommand: "gemini mcp list",
  },
];

export interface Tool {
  /** What the agents are told to call it. */
  id: string;
  name: string;
  /** One line, in the words of the page it was read from. */
  does: string;
  url: string;
  /** The page the address was read from, and the plain-text copy checked for it. */
  source: string;
  checkUrl: string;
}

/**
 * Servers whose own page gives a plain web address that needs no account. Both work without signing in; Context7's page
 * recommends a free key for higher limits, which this window does not set (an agent's own settings can add one).
 */
export const TOOLS: Tool[] = [
  {
    id: "context7",
    name: "Context7",
    does: "Looks up current documentation for a library, so the agent does not rely on what it remembers.",
    url: "https://mcp.context7.com/mcp",
    source: "https://github.com/upstash/context7",
    checkUrl: "https://raw.githubusercontent.com/upstash/context7/master/README.md",
  },
  {
    id: "deepwiki",
    name: "DeepWiki",
    does: "Answers questions about a public repository from its generated documentation. Free, no sign-in.",
    url: "https://mcp.deepwiki.com/mcp",
    source: "https://docs.devin.ai/work-with-devin/deepwiki-mcp",
    checkUrl: "https://docs.devin.ai/work-with-devin/deepwiki-mcp",
  },
];
