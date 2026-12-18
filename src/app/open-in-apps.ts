/**
 * The apps the Machine page opens a computer in, over SSH by its alias, and what each one needs on the PC.
 *
 * Shared by the page (the buttons, drawn on the server) and src/app/open-in.ts (the window that hands off to the app), so
 * the link and the requirements are written once. Each requirement was read from the vendor's own docs:
 *   - VS Code: `vscode://vscode-remote/ssh-remote+<alias>/<folder>` needs the Remote - SSH extension.
 *   - Cursor: the same link under `cursor://`; Cursor asks to add its own Remote SSH extension the first time.
 *   - Claude: `claude://code/new?ssh_host=<alias>&ssh_folder=<folder>`, Claude desktop 2.110 or later (code.claude.com/docs/en/desktop).
 *     It installs Claude Code on the computer itself. On Windows it uses the PC's OpenSSH, which reads ~/.ssh/config, in the
 *     build downloaded from claude.ai; the Microsoft Store build has its own client, which cannot jump through a gateway.
 */
export interface SshApp {
  id: "vscode" | "cursor" | "claude";
  name: string;
  href: (alias: string) => string;
  /** The mark in src/data/agent-logos.ts, drawn by the page (kept out of here so the script does not carry every mark). */
  logoId: string | null;
  /** One sentence: what must be on the PC. */
  needs: string;
  /** Where to get it, and what it is called. */
  links: Array<{ label: string; href: string }>;
  /** What the app asks the first time, so it is not a surprise. */
  first: string;
}

const FOLDER = "/home/ubuntu";

export const SSH_APPS: SshApp[] = [
  {
    id: "vscode",
    name: "VS Code",
    href: (alias) => `vscode://vscode-remote/ssh-remote+${alias}${FOLDER}`,
    logoId: null,
    needs: "VS Code with the Remote - SSH extension.",
    links: [
      { label: "Get VS Code", href: "https://code.visualstudio.com/download" },
      { label: "Add Remote - SSH", href: "vscode:extension/ms-vscode-remote.remote-ssh" },
    ],
    first: "The first time, VS Code may ask which platform the computer is: pick Linux.",
  },
  {
    id: "cursor",
    name: "Cursor",
    href: (alias) => `cursor://vscode-remote/ssh-remote+${alias}${FOLDER}`,
    logoId: "cursor-cli",
    needs: "Cursor. The first time, it asks to add its Remote SSH extension: say yes.",
    links: [{ label: "Get Cursor", href: "https://cursor.com/downloads" }],
    first: "If it asks which platform the computer is, pick Linux.",
  },
  {
    id: "claude",
    name: "Claude",
    href: (alias) => `claude://code/new?ssh_host=${encodeURIComponent(alias)}&ssh_folder=${FOLDER}`,
    logoId: "claude-code",
    needs: "The Claude desktop app, version 2.110 or later. On Windows, the one from claude.ai/download, not the Microsoft Store.",
    links: [{ label: "Get the Claude app", href: "https://claude.ai/download" }],
    first: "The first time, Claude asks to connect and installs Claude Code on the computer, which takes a minute.",
  },
];
