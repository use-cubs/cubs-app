/**
 * What the Agents page says about accounts, for the two agents whose vendors document it. Each line was read from the
 * vendor's own page on the day in `verifiedOn`; nothing is typed from memory. An agent not listed here has its sign-in
 * described by `agents.ts` (`signIn`) and `agent-connect.ts`, and the page does not claim to know whether it is signed in.
 *
 * Every Cubs terminal is a shell of the same user on the same computer, so one sign-in kept in that user's home folder is
 * one sign-in for every terminal and every screen. That is why "sign in once" holds; the second-account lines below are the
 * vendors' way of keeping a different sign-in apart, by pointing one terminal at a different folder.
 */
export interface AgentAccount {
  /** The file, relative to the home folder, where the vendor says the sign-in is kept. The machine reports only whether it exists. */
  signInFile: string;
  /** What is typed in a terminal to sign in. */
  signInLine: string;
  /** How to sign out, as the vendor's page words it. */
  signOut: string;
  /** Another account in one terminal: the variable the vendor names, the folder it points at, and the line that starts the agent there. */
  second: { env: string; folder: string; line: string; note: string };
  /** A caveat the vendor's page states, shown under the second-account lines. */
  caveat?: string;
  source: string;
  /** A raw text version of the same page, or the address it moved to, when the human page cannot be fetched as it is. */
  checkUrl?: string;
  /** Phrases that must still be on the vendor's page; `npm run check:agents` fetches it and fails when one is gone. */
  mentions: string[];
  verifiedOn: string;
}

export const AGENT_ACCOUNTS: Record<string, AgentAccount> = {
  "claude-code": {
    signInFile: ".claude/.credentials.json",
    signInLine: "claude",
    signOut: "Type /logout at the Claude Code prompt.",
    second: {
      env: "CLAUDE_CONFIG_DIR",
      folder: "~/.claude-second",
      line: "export CLAUDE_CONFIG_DIR=~/.claude-second && claude",
      note: "Claude Code keeps this account's sign-in, settings and history in that folder instead of ~/.claude.",
    },
    caveat: "The vendor notes that separate folders do not keep two Claude Console sign-ins apart unless each uses an API key.",
    source: "https://code.claude.com/docs/en/authentication",
    checkUrl: "https://code.claude.com/docs/en/authentication.md",
    mentions: ["~/.claude/.credentials.json", "CLAUDE_CONFIG_DIR", "/logout"],
    verifiedOn: "2026-12-10",
  },
  codex: {
    signInFile: ".codex/auth.json",
    signInLine: "codex login",
    signOut: "Run codex logout.",
    second: {
      env: "CODEX_HOME",
      folder: "~/.codex-second",
      line: "export CODEX_HOME=~/.codex-second && codex login && codex",
      note: "Codex keeps this account's sign-in file in that folder instead of ~/.codex.",
    },
    caveat: "The vendor's page says Codex may keep a sign-in in the operating system's credential store instead of a file; a computer here has no such store, so the file is where it goes.",
    source: "https://developers.openai.com/codex/auth",
    checkUrl: "https://learn.chatgpt.com/docs/auth",
    mentions: ["auth.json", "CODEX_HOME", "codex logout"],
    verifiedOn: "2026-12-10",
  },
};
