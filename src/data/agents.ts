/**
 * The agents listed on Agents & Tools.
 *
 * An agent gets an `install` entry only when its command was read from the vendor's own page and that page is named in
 * `source`. Nothing is typed from memory. `npm run check:agents` fetches each source again and fails if the page no longer
 * shows the command, so every command is verified at build time. An agent without an `install` entry is
 * listed by name only.
 *
 * Every command here is for the machine every Cubs computer is: Debian, a non-root `ubuntu` user with sudo, curl, git and
 * Node.js 22, and no Python. Where a vendor's first-listed route needs something the image lacks, the route that does not
 * need it is used and the entry says so in its comment.
 */
export type AgentKind = "terminal" | "general" | "harness" | "browser" | "onchain";

export interface AgentInstall {
  /**
   * The command, as the vendor's page shows it. Either one download piped to a shell, or
   * `npm install -g --prefix ~/.local <package>`: the vendor's npm line with the prefix added. Only the home folder is kept
   * when a computer is paused or restarted, and a plain global install writes under /usr, so it would be gone after a
   * pause. With the prefix the program lands in ~/.local/bin, which a login shell has on its PATH, with no sudo.
   */
  command: string;
  /** A step the vendor's page says may be needed first, run before the command. Exactly as the page words it. */
  prerequisite?: string;
  /** What check:agents looks for on `checkUrl` instead of the installer's address, when the page is the installer itself. */
  expect?: string;
  /** The vendor page it was read from. */
  source: string;
  /** A raw text version of the same page, when the human page is drawn by script and cannot be checked by a fetch. */
  checkUrl?: string;
  /** The day it was last read against the page. */
  verifiedOn: string;
  /** What to type to start it, when the page says. */
  start?: string;
  /** How the page says sign-in or provider setup works. */
  signIn: string;
  /**
   * How the vendor's own page says to remove what `command` installed. Only agents whose page says so have one; for the
   * rest the page gives none and the Agents tab says that rather than guess. Run in a terminal after a confirmation step.
   */
  uninstall?: {
    command: string;
    /** What `check:agents` looks for on the page. */
    expect: string;
    source: string;
    checkUrl?: string;
    verifiedOn: string;
    /** What the command leaves alone, as the page says. */
    note: string;
  };
}

export interface Agent {
  id: string;
  name: string;
  kind: AgentKind;
  install?: AgentInstall;
}

export interface AgentGroup {
  kind: AgentKind;
  title: string;
  /** One line on what the group is. */
  about: string;
}

export const AGENT_GROUPS: AgentGroup[] = [
  { kind: "terminal", title: "Coding agents in the terminal", about: "Run in a terminal, read and change the code in a repo." },
  { kind: "general", title: "General-purpose agents", about: "Work beyond code and keep running as a service." },
  { kind: "harness", title: "Coding harnesses", about: "Frameworks for building and running coding agents." },
  { kind: "browser", title: "Browser for agents", about: "A headless browser your agent drives: open pages, click, fill forms, take screenshots." },
  { kind: "onchain", title: "On-chain development", about: "Write, test and deploy smart contracts from the terminal, with your agent." },
];

const DAY = "2026-12-07";
/** The day the agents added after the first 21 were read against their pages. */
const DAY2 = "2026-12-18";
/** The day agent-browser and Foundry were read against their pages and installed on a copy of the image. */
const DAY3 = "2026-12-19";
/** The day Zero, Hermes Agent and Antigravity CLI were read again, after their pages had changed. */
const DAY4 = "2026-12-31";

export const AGENTS: Agent[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    kind: "terminal",
    install: {
      command: "curl -fsSL https://claude.ai/install.sh | bash",
      source: "https://code.claude.com/docs/en/setup",
      checkUrl: "https://code.claude.com/docs/en/setup.md",
      verifiedOn: DAY,
      start: "claude",
      signIn: "Run claude and follow the browser prompts to sign in.",
      uninstall: {
        command: "rm -f ~/.local/bin/claude && rm -rf ~/.local/share/claude",
        expect: "rm -rf ~/.local/share/claude",
        source: "https://code.claude.com/docs/en/setup",
        checkUrl: "https://code.claude.com/docs/en/setup.md",
        verifiedOn: "2026-12-10",
        note: "Removes the program and its versions. Your settings and history in ~/.claude stay.",
      },
    },
  },
  {
    id: "codex",
    name: "Codex",
    kind: "terminal",
    install: {
      command: "curl -fsSL https://chatgpt.com/codex/install.sh | sh",
      source: "https://github.com/openai/codex",
      checkUrl: "https://raw.githubusercontent.com/openai/codex/main/README.md",
      verifiedOn: DAY,
      start: "codex",
      signIn: "Run codex and choose Sign in with ChatGPT; an API key also works.",
    },
  },
  {
    id: "opencode",
    name: "OpenCode",
    kind: "terminal",
    install: {
      /* The page's first tab is the V2 installer; an older /install path still turns up in search results and is not used. */
      command: "curl -fsSL https://opencode.ai/v2/install | bash",
      source: "https://opencode.ai/docs",
      verifiedOn: DAY,
      start: "opencode",
      signIn: "Connect a provider from inside the program with /connect.",
      uninstall: {
        command: "opencode uninstall",
        expect: "opencode uninstall",
        source: "https://opencode.ai/docs/cli",
        verifiedOn: "2026-12-10",
        note: "It asks you to confirm, and for a curl install it prints the last command to run. Your sessions and settings stay.",
      },
    },
  },
  { id: "aider", name: "Aider", kind: "terminal", install: {
      /* The page lists aider-install first, which needs Python. The curl one-liner on the same page brings its own. */
      command: "curl -LsSf https://aider.chat/install.sh | sh",
      source: "https://aider.chat/docs/install.html",
      verifiedOn: DAY,
      start: "aider",
      signIn: "Aider uses a key from your model provider, for example aider --model sonnet --api-key anthropic=<key>.",
    } },
  {
    id: "amp",
    name: "Amp",
    kind: "terminal",
    install: {
      command: "curl -fsSL https://ampcode.com/install.sh | bash",
      source: "https://ampcode.com/docs/cli",
      verifiedOn: DAY,
      start: "amp",
      signIn: "Run amp login to add an account.",
    },
  },
  {
    id: "antigravity-cli",
    name: "Antigravity CLI",
    kind: "terminal",
    install: {
      /* Google's download page; the script puts agy in ~/.local/bin. The Gemini CLI README says free and Google AI plan
         access moved here on June 18, 2026. */
      command: "curl -fsSL https://antigravity.google/cli/install.sh | bash",
      source: "https://antigravity.google/download",
      verifiedOn: DAY4,
      start: "agy",
      signIn: "Run agy and sign in with your Google account, as the getting-started page says.",
    },
  },
  {
    id: "auggie",
    name: "Auggie",
    kind: "terminal",
    install: {
      /* Augment's README npm line, installed into the home folder: see the note on `command`. The README asks for Node 22,
         which every computer has. */
      command: "npm install -g --prefix ~/.local @augmentcode/auggie@latest",
      source: "https://github.com/augmentcode/auggie",
      checkUrl: "https://raw.githubusercontent.com/augmentcode/auggie/main/README.md",
      verifiedOn: DAY2,
      start: "auggie",
      signIn: "Run auggie login and sign in to your Augment account, as the README's quick start says.",
    },
  },
  {
    id: "cline",
    name: "Cline",
    kind: "terminal",
    install: {
      /* The CLI README's npm line, installed into the home folder: see the note on `command`. */
      command: "npm install -g --prefix ~/.local cline",
      source: "https://github.com/cline/cline/tree/main/apps/cli",
      checkUrl: "https://raw.githubusercontent.com/cline/cline/main/apps/cli/README.md",
      verifiedOn: DAY2,
      start: "cline",
      signIn: "Run cline auth: sign in with Cline, with a ChatGPT subscription, or use your own API key.",
    },
  },
  {
    id: "continue-cli",
    name: "Continue CLI",
    kind: "terminal",
    install: {
      command: "curl -fsSL https://raw.githubusercontent.com/continuedev/continue/main/extensions/cli/scripts/install.sh | bash",
      source: "https://github.com/continuedev/continue/tree/main/extensions/cli",
      checkUrl: "https://raw.githubusercontent.com/continuedev/continue/main/extensions/cli/README.md",
      verifiedOn: DAY,
      start: "cn",
      signIn: "Run cn login to authenticate with Continue.",
    },
  },
  {
    id: "crush",
    name: "Crush",
    kind: "terminal",
    install: {
      /* The README's npm line, installed into the home folder: see the note on `command`. */
      command: "npm install -g --prefix ~/.local @charmland/crush",
      source: "https://github.com/charmbracelet/crush",
      checkUrl: "https://raw.githubusercontent.com/charmbracelet/crush/main/README.md",
      verifiedOn: DAY,
      start: "crush",
      signIn: "Press ctrl+l inside Crush to open the model picker and paste your provider's API key.",
    },
  },
  {
    id: "cursor-cli",
    name: "Cursor CLI",
    kind: "terminal",
    install: {
      /* The page cursor.com/cli now shows an installer on another company's domain that installs a different program (grok), so
         it is not used. This script is served from cursor.com and names itself "Cursor CLI"; check:agents reads that. */
      command: "curl -fsS https://cursor.com/install | bash",
      source: "https://cursor.com/cli",
      checkUrl: "https://cursor.com/install",
      expect: "Installing Cursor CLI",
      verifiedOn: DAY,
      start: "agent",
      signIn: "Run agent to get started, as the installer says.",
    },
  },
  {
    id: "droid",
    name: "Droid",
    kind: "terminal",
    install: {
      /* docs.factory.ai now redirects to docs.factory.com, the same company; the page is read at its new address. */
      command: "curl -fsSL https://app.factory.ai/cli | sh",
      source: "https://docs.factory.com/droid-cli/quickstart",
      verifiedOn: DAY,
      /* The quickstart page shows `droid` as the command and `droid --resume <id>` after it. */
      start: "droid",
      signIn: "The quickstart covers starting an interactive session; open the official instructions for sign-in.",
    },
  },
  {
    id: "gemini-cli",
    name: "Gemini CLI",
    kind: "terminal",
    install: {
      /* The README's npm line, installed into the home folder: see the note on `command`. */
      command: "npm install -g --prefix ~/.local @google/gemini-cli",
      source: "https://github.com/google-gemini/gemini-cli",
      checkUrl: "https://raw.githubusercontent.com/google-gemini/gemini-cli/main/README.md",
      verifiedOn: DAY,
      start: "gemini",
      uninstall: {
        command: "npm uninstall -g --prefix ~/.local @google/gemini-cli",
        expect: "npm uninstall -g @google/gemini-cli",
        source: "https://geminicli.com/docs/resources/uninstall",
        verifiedOn: "2026-12-10",
        note: "The vendor's npm line with the same home-folder prefix as the install.",
      },
      signIn: "Run gemini and sign in with Google, or set a Gemini API key. The README says this project is now for Gemini Code Assist Standard or Enterprise (and older paid API or Vertex keys), and that free access and Google AI plans moved to Antigravity CLI on June 18, 2026.",
    },
  },
  {
    id: "github-copilot-cli",
    name: "GitHub Copilot CLI",
    kind: "terminal",
    install: {
      /* The page lists npm first, which would need administrator rights for a global install; the script installs under the home folder. */
      command: "curl -fsSL https://gh.io/copilot-install | bash",
      source: "https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli",
      verifiedOn: DAY,
      start: "copilot",
      signIn: "On first launch, use the /login command and sign in with your GitHub account.",
    },
  },
  {
    id: "kimi-code-cli",
    name: "Kimi Code CLI",
    kind: "terminal",
    install: {
      command: "curl -fsSL https://code.kimi.com/kimi-code/install.sh | bash",
      source: "https://github.com/MoonshotAI/kimi-code",
      checkUrl: "https://raw.githubusercontent.com/MoonshotAI/kimi-code/main/README.md",
      verifiedOn: DAY,
      start: "kimi",
      signIn: "On first launch run /login and choose Kimi Code OAuth or a Moonshot AI API key.",
    },
  },
  {
    id: "kilo-cli",
    name: "Kilo CLI",
    kind: "terminal",
    install: {
      /* The README's script; it puts kilo in ~/.kilo/bin and adds that folder to the PATH in the shell's config file. */
      command: "curl -fsSL https://kilo.ai/cli/install | bash",
      source: "https://github.com/Kilo-Org/kilocode",
      checkUrl: "https://raw.githubusercontent.com/Kilo-Org/kilocode/main/README.md",
      verifiedOn: DAY2,
      start: "kilo",
      signIn: "Run kilo and create a Kilo account or connect a provider. The README says no API key is needed to start.",
    },
  },
  {
    id: "kiro-cli",
    name: "Kiro CLI",
    kind: "terminal",
    install: {
      command: "curl -fsSL https://cli.kiro.dev/install | bash",
      source: "https://kiro.dev/docs/cli/",
      verifiedOn: DAY,
      start: "kiro-cli",
      signIn: "Run kiro-cli in a project folder, as the page shows; open the official instructions for sign-in.",
    },
  },
  {
    id: "letta-code",
    name: "Letta Code",
    kind: "terminal",
    install: {
      /* The README's npm line, installed into the home folder: see the note on `command`. The README itself says to use a
         user-owned npm prefix rather than sudo. */
      command: "npm install -g --prefix ~/.local @letta-ai/letta-code",
      source: "https://github.com/letta-ai/letta-code",
      checkUrl: "https://raw.githubusercontent.com/letta-ai/letta-code/main/README.md",
      verifiedOn: DAY2,
      start: "letta",
      signIn: "On first launch choose to sign in with Letta or proceed locally, then run /connect to add your own model keys.",
    },
  },
  {
    id: "mistral-vibe",
    name: "Mistral Vibe",
    kind: "terminal",
    install: {
      command: "curl -LsSf https://mistral.ai/vibe/install.sh | bash",
      source: "https://github.com/mistralai/mistral-vibe",
      checkUrl: "https://raw.githubusercontent.com/mistralai/mistral-vibe/main/README.md",
      verifiedOn: DAY,
      start: "vibe",
      signIn: "Sign in with your Mistral account or an API key.",
    },
  },
  {
    id: "qwen-code",
    name: "Qwen Code",
    kind: "terminal",
    install: {
      command: "curl -fsSL https://qwen-code-assets.oss-cn-hangzhou.aliyuncs.com/installation/install-qwen-standalone.sh | bash",
      source: "https://github.com/QwenLM/qwen-code",
      checkUrl: "https://raw.githubusercontent.com/QwenLM/qwen-code/main/README.md",
      verifiedOn: DAY,
      start: "qwen",
      signIn: "Inside the program run /auth, then sign in with a Qwen account or set up a provider with an API key.",
    },
  },
  {
    id: "zero",
    name: "Zero",
    kind: "terminal",
    install: {
      command: "npm install -g --prefix ~/.local @twigpine/zero",
      source: "https://github.com/Twigpine/zero",
      checkUrl: "https://raw.githubusercontent.com/Twigpine/zero/main/README.md",
      verifiedOn: DAY4,
      start: "zero",
      signIn: "Run zero and choose a model and provider in its pickers, or connect an OpenAI- or Anthropic-compatible endpoint.",
    },
  },
  {
    id: "goose",
    name: "goose",
    kind: "general",
    install: {
      /* The page says to install bzip2 if the download fails to extract; the image is Debian slim and has none. */
      prerequisite: "sudo apt update && sudo apt install bzip2 -y",
      command: "curl -fsSL https://github.com/aaif-goose/goose/releases/download/stable/download_cli.sh | bash",
      source: "https://goose-docs.ai/docs/getting-started/installation",
      verifiedOn: DAY,
      start: "goose",
      signIn: "Run goose configure to choose a model provider and enter its key.",
    },
  },
  {
    id: "hermes-agent",
    name: "Hermes Agent",
    kind: "general",
    install: {
      command: "curl -fsSL https://hermesagent.com/install.sh | bash",
      source: "https://github.com/NousResearch/hermes-agent",
      checkUrl: "https://raw.githubusercontent.com/NousResearch/hermes-agent/main/README.md",
      verifiedOn: DAY4,
      start: "hermes",
      signIn: "Run hermes setup to choose a provider and model.",
    },
  },
  {
    id: "openclaw",
    name: "OpenClaw",
    kind: "general",
    install: {
      /* The README says the installer provisions a supported Node.js when needed; the image has Node 22 and the package asks for 24 or newer. */
      command: "curl -fsSL https://openclaw.ai/install.sh | bash",
      source: "https://github.com/openclaw/openclaw",
      checkUrl: "https://raw.githubusercontent.com/openclaw/openclaw/main/README.md",
      verifiedOn: DAY,
      start: "openclaw dashboard",
      signIn: "On a fresh install the installer starts onboarding, which verifies model access; openclaw onboard --install-daemon runs it again.",
    },
  },
  {
    id: "fx",
    name: "fx",
    kind: "harness",
    install: {
      command: "curl -fsSL https://fx.sh/setup.sh | bash",
      source: "https://github.com/vercel-labs/fx",
      checkUrl: "https://raw.githubusercontent.com/vercel-labs/fx/main/README.md",
      verifiedOn: DAY,
      start: "fx",
      signIn: "Run fx login and choose a provider, or connect an OpenAI-compatible endpoint. The project marks fx experimental.",
    },
  },
  {
    id: "omp",
    name: "omp",
    kind: "harness",
    install: {
      command: "curl -fsSL https://omp.sh/install | sh",
      source: "https://github.com/can1357/oh-my-pi",
      checkUrl: "https://raw.githubusercontent.com/can1357/oh-my-pi/main/README.md",
      verifiedOn: DAY,
      start: "omp",
      signIn: "Inside the program run /login to attach a subscription, or set the provider's API key.",
      uninstall: {
        command: "curl -fsSL https://omp.sh/install | sh -s -- --uninstall",
        expect: "--uninstall",
        source: "https://github.com/can1357/oh-my-pi",
        checkUrl: "https://raw.githubusercontent.com/can1357/oh-my-pi/main/README.md",
        verifiedOn: "2026-12-10",
        note: "Its state folder ~/.omp stays.",
      },
    },
  },
  {
    id: "pi",
    name: "Pi",
    kind: "harness",
    install: {
      command: "curl -fsSL https://pi.dev/install.sh | sh",
      source: "https://github.com/earendil-works/pi",
      checkUrl: "https://raw.githubusercontent.com/earendil-works/pi/HEAD/README.md",
      verifiedOn: DAY,
      start: "pi",
      signIn: "Inside Pi run /login to connect a subscription or an API key.",
    },
  },
  {
    id: "agent-browser",
    name: "agent-browser",
    kind: "browser",
    install: {
      /* The page's line is `npm install -g agent-browser`, then `agent-browser install` to download Chrome for Testing. The
         second step is the start line, so Run downloads Chrome (a 200 MB download, 414 MB in ~/.agent-browser) and running it
         again does nothing. Chrome's system libraries are in the image from v17; on an older computer
         `agent-browser install --with-deps` adds them, until the next start. */
      command: "npm install -g --prefix ~/.local agent-browser",
      source: "https://agent-browser.dev/installation",
      verifiedOn: DAY3,
      start: "agent-browser install",
      signIn: "No account needed. Run downloads Chrome once, about 400 MB of disk. Then ask your agent to use agent-browser; agent-browser skills get core shows it how.",
    },
  },
  {
    id: "foundry",
    name: "Foundry",
    kind: "onchain",
    install: {
      /* The installer puts foundryup in ~/.foundry/bin and does not add that folder to PATH; the image does, from v17
         (machine/profile-paths.sh). foundryup then downloads forge, cast, anvil and chisel into the same folder. */
      command: "curl -L https://foundry.paradigm.xyz | bash",
      source: "https://www.getfoundry.sh/introduction/installation",
      verifiedOn: DAY3,
      start: "foundryup",
      signIn: "No account needed. Run foundryup to download forge, cast, anvil and chisel; run it again later to update them.",
    },
  },
];

/**
 * What every computer has, read from the image they all start from (machine/Dockerfile): the packages it installs and the
 * user it creates. Nothing here is a promise about a tool that is not in that file.
 */
export interface BuiltInTool {
  name: string;
  does: string;
}

export const BUILT_IN_TOOLS: BuiltInTool[] = [
  { name: "git", does: "Version control: clone, commit and push from any terminal." },
  { name: "tmux", does: "Keeps each terminal running when you close the page or lose the connection." },
  { name: "curl", does: "Fetch files and call APIs from the command line." },
  { name: "Node.js 22 and npm", does: "The runtime and package manager that many agents install with." },
  { name: "nano", does: "A simple text editor in the terminal." },
  { name: "sudo", does: "Administrator rights without a password, to install more with apt." },
];
