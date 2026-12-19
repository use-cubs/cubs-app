/**
 * How each agent signs in, for the window that opens when Install is pressed.
 *
 * Two kinds of choice, and nothing is typed from memory:
 *
 *   account  The agent is installed and then started (or a login command is run) in a terminal, and the person finishes in
 *            it. `steps` are what they do there, worded from the vendor's page.
 *   key      The vendor's page names an environment variable for an API key. The window asks for the key, saves it on the
 *            computer (see src/app/connect.ts for how), then installs. Cubs does not keep it.
 *
 * `mention` is a phrase that must still be on the vendor's page for an account choice, and every environment variable named
 * here must be on it too; `npm run check:agents` fetches the pages and fails when one is gone. Where a page names no
 * variable for an agent, no key form is offered: the choice is an account one whose steps say to enter the key in the
 * agent itself, which is what that page says.
 *
 * An agent can be absent, or have no choices, and then Install goes straight to installing.
 */
export interface ConnectKey {
  /** What the field is called, for example "Anthropic API key". */
  label: string;
  /** The environment variable the vendor's page names. */
  env: string;
  /** Further variables the page sets alongside it, with the value it gives. */
  set?: Record<string, string>;
  /** Where the page says to get a key. */
  getKeyUrl?: string;
}

export interface ConnectMethod {
  id: string;
  /** The choice, as a person would say it: "Claude subscription". */
  title: string;
  /** One line under it. */
  detail: string;
  kind: "account" | "key";
  /** account: what they do in the terminal, in order. */
  steps?: string[];
  /** account: a command typed after the install, in place of the agent's own start command. */
  run?: string;
  /** key: one entry per provider the agent can use a key for; more than one makes the window ask which. */
  keys?: ConnectKey[];
  /** key: a line shown under the field. */
  note?: string;
  /** account: a phrase the vendor's page must still contain. */
  mention?: string;
}

export interface AgentConnect {
  /** The vendor page the choices were read from. */
  source: string;
  /** A raw text version of the same page, when the human page cannot be fetched as text. */
  checkUrl?: string;
  methods: ConnectMethod[];
  /** Shown instead of choices when there are none. */
  note?: string;
  /** The phrase on the vendor's page that the note rests on. */
  noteMention?: string;
}

/** The agent's own start line, for the first step of an account choice. */
const START = (name: string) => `${name} starts when the install finishes.`;

export const AGENT_CONNECT: Record<string, AgentConnect> = {
  "claude-code": {
    source: "https://code.claude.com/docs/en/authentication",
    checkUrl: "https://code.claude.com/docs/en/authentication.md",
    methods: [
      {
        id: "subscription",
        title: "Claude subscription",
        detail: "Pro, Max or Ultra: log in with your claude.ai account",
        kind: "account",
        steps: [START("Claude Code"), "Log in with your claude.ai account when it asks."],
        mention: "log in with your claude.ai account",
      },
      {
        id: "console",
        title: "Claude Console",
        detail: "API billing through a Console account",
        kind: "account",
        steps: [START("Claude Code"), "Log in with your Console credentials when it asks."],
        mention: "Claude Console",
      },
      {
        id: "api-key",
        title: "Anthropic API key",
        detail: "Paste a key here and Cubs saves it on the computer",
        kind: "key",
        keys: [{ label: "Anthropic API key", env: "ANTHROPIC_API_KEY", getKeyUrl: "https://platform.claude.com" }],
        note: "Claude Code asks you to approve the key the first time it starts.",
      },
    ],
  },
  codex: {
    /* developers.openai.com/codex/auth redirects here; chatgpt.com is also where Codex's own installer is served from. */
    source: "https://learn.chatgpt.com/docs/auth",
    methods: [
      {
        id: "chatgpt",
        title: "ChatGPT plan",
        detail: "Sign in with ChatGPT for subscription access",
        kind: "account",
        steps: [START("Codex"), "Choose Sign in with ChatGPT."],
        mention: "Sign in with ChatGPT",
      },
      {
        id: "api-key",
        title: "OpenAI API key",
        detail: "Sign in with an API key for usage-based access",
        kind: "account",
        steps: [START("Codex"), "Sign in with an API key. Get the key from the OpenAI dashboard."],
        mention: "Sign in with an API key",
      },
    ],
  },
  opencode: {
    source: "https://opencode.ai/docs/providers/",
    methods: [
      {
        id: "connect",
        title: "Any provider",
        detail: "Connect a provider from inside OpenCode",
        kind: "account",
        steps: [START("OpenCode"), "Run /connect, choose a provider, and enter its credentials.", "Then run /models to select one of its models."],
        mention: "Run /connect",
      },
    ],
  },
  aider: {
    source: "https://aider.chat/docs/config/api-keys.html",
    methods: [
      {
        id: "api-key",
        title: "A provider's API key",
        detail: "Aider uses a key from your model provider",
        kind: "key",
        keys: [
          { label: "OpenAI API key", env: "OPENAI_API_KEY" },
          { label: "Anthropic API key", env: "ANTHROPIC_API_KEY" },
          { label: "Gemini API key", env: "GEMINI_API_KEY" },
          { label: "DeepSeek API key", env: "DEEPSEEK_API_KEY" },
          { label: "OpenRouter API key", env: "OPENROUTER_API_KEY" },
        ],
      },
    ],
  },
  amp: {
    source: "https://ampcode.com/docs/cli",
    methods: [
      {
        id: "login",
        title: "Amp account",
        detail: "amp login adds an account",
        kind: "account",
        run: "amp login",
        steps: ["When the install finishes, amp login runs.", "Follow its prompts to add your account."],
        mention: "amp login",
      },
      {
        id: "api-key",
        title: "Amp API key",
        detail: "Paste a key here and Cubs saves it on the computer",
        kind: "key",
        keys: [{ label: "Amp API key", env: "AMP_API_KEY" }],
      },
    ],
  },
  "continue-cli": {
    source: "https://github.com/continuedev/continue/tree/main/extensions/cli",
    checkUrl: "https://raw.githubusercontent.com/continuedev/continue/main/extensions/cli/README.md",
    methods: [
      {
        id: "login",
        title: "Continue account",
        detail: "cn login authenticates with Continue",
        kind: "account",
        run: "cn login",
        steps: ["When the install finishes, cn login runs.", "Follow its prompts to authenticate."],
        mention: "cn login",
      },
    ],
  },
  crush: {
    source: "https://crush.charm.land/providers/index",
    methods: [
      {
        id: "api-key",
        title: "A provider's API key",
        detail: "Crush uses a key from your model provider",
        kind: "key",
        keys: [
          { label: "Anthropic API key", env: "ANTHROPIC_API_KEY" },
          { label: "OpenAI API key", env: "OPENAI_API_KEY" },
          { label: "Gemini API key", env: "GEMINI_API_KEY" },
          { label: "OpenRouter API key", env: "OPENROUTER_API_KEY" },
          { label: "Groq API key", env: "GROQ_API_KEY" },
          { label: "xAI API key", env: "XAI_API_KEY" },
          { label: "Hyper API key (Charm)", env: "HYPER_API_KEY" },
        ],
      },
    ],
  },
  "cursor-cli": {
    source: "https://cursor.com/install",
    methods: [
      {
        id: "account",
        title: "Cursor account",
        detail: "The installer says to run agent to get started",
        kind: "account",
        steps: [START("Cursor CLI"), "Follow its prompts."],
        mention: "to get started",
      },
    ],
  },
  droid: {
    source: "https://docs.factory.com/droid-cli/quickstart",
    methods: [
      {
        id: "account",
        title: "Factory account",
        detail: "The quickstart covers starting a session",
        kind: "account",
        steps: ["Droid is installed but not started for you.", "Open the official instructions and follow the quickstart to start a session and sign in."],
        mention: "Droid CLI Quickstart",
      },
    ],
  },
  "gemini-cli": {
    source: "https://github.com/google-gemini/gemini-cli",
    checkUrl: "https://raw.githubusercontent.com/google-gemini/gemini-cli/main/README.md",
    methods: [
      {
        id: "google",
        title: "Google account",
        detail: "For a Gemini Code Assist license",
        kind: "account",
        steps: [START("Gemini CLI"), "Sign in with Google.", "With a paid Code Assist license from your organization, also set GOOGLE_CLOUD_PROJECT, as the README says."],
        mention: "Sign in with Google",
      },
      {
        id: "api-key",
        title: "Gemini API key",
        detail: "Specific model control or paid tier access",
        kind: "key",
        keys: [{ label: "Gemini API key", env: "GEMINI_API_KEY", getKeyUrl: "https://aistudio.google.com/apikey" }],
      },
      {
        id: "vertex",
        title: "Vertex AI",
        detail: "Enterprise teams on Google Cloud",
        kind: "key",
        keys: [{ label: "Google Cloud API key", env: "GOOGLE_API_KEY", set: { GOOGLE_GENAI_USE_VERTEXAI: "true" } }],
      },
    ],
  },
  "github-copilot-cli": {
    source: "https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/authenticate-copilot-cli",
    methods: [
      {
        id: "login",
        title: "GitHub account",
        detail: "A Copilot plan: copilot login, browser or device code",
        kind: "account",
        run: "copilot login",
        steps: ["When the install finishes, copilot login runs.", "It offers a browser flow and a device code flow; use the device code flow if the browser one does not open."],
        mention: "copilot login",
      },
      {
        id: "token",
        title: "GitHub token",
        detail: "A token the CLI supports, saved on the computer",
        kind: "key",
        keys: [{ label: "GitHub token", env: "COPILOT_GITHUB_TOKEN", getKeyUrl: "https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/authenticate-copilot-cli" }],
        note: "It must be a token type Copilot CLI supports; the page lists them.",
      },
    ],
  },
  "kimi-code-cli": {
    source: "https://github.com/MoonshotAI/kimi-code",
    checkUrl: "https://raw.githubusercontent.com/MoonshotAI/kimi-code/main/README.md",
    methods: [
      {
        id: "oauth",
        title: "Kimi Code account",
        detail: "Kimi Code OAuth",
        kind: "account",
        steps: [START("Kimi Code CLI"), "Run /login and choose Kimi Code OAuth."],
        mention: "Kimi Code OAuth",
      },
      {
        id: "api-key",
        title: "Moonshot AI API key",
        detail: "A key from the Moonshot AI Open Platform",
        kind: "account",
        steps: [START("Kimi Code CLI"), "Run /login and choose a Moonshot AI Open Platform API key, then enter it there."],
        mention: "Moonshot AI Open Platform API key",
      },
    ],
  },
  "kiro-cli": {
    source: "https://kiro.dev/docs/cli/",
    methods: [
      {
        id: "account",
        title: "Kiro account",
        detail: "Run kiro-cli in a project folder",
        kind: "account",
        steps: [START("Kiro CLI"), "Follow its prompts to sign in."],
        mention: "kiro-cli",
      },
    ],
  },
  "mistral-vibe": {
    source: "https://github.com/mistralai/mistral-vibe",
    checkUrl: "https://raw.githubusercontent.com/mistralai/mistral-vibe/main/README.md",
    methods: [
      {
        id: "account",
        title: "Mistral account",
        detail: "Sign in with your Mistral account",
        kind: "account",
        steps: [START("Mistral Vibe"), "Sign in with your Mistral account."],
        mention: "sign in with your Mistral account or an API key",
      },
      {
        id: "api-key",
        title: "Mistral API key",
        detail: "Enter the key in Vibe itself",
        kind: "account",
        steps: [START("Mistral Vibe"), "Sign in with an API key, entering it there."],
        mention: "sign in with your Mistral account or an API key",
      },
    ],
  },
  "qwen-code": {
    source: "https://github.com/QwenLM/qwen-code",
    checkUrl: "https://raw.githubusercontent.com/QwenLM/qwen-code/main/README.md",
    methods: [
      {
        id: "subscription",
        title: "Qwen subscription",
        detail: "A Plus or Pro plan",
        kind: "account",
        steps: [START("Qwen Code"), "Run /auth and choose Qwen Account with Subscription."],
        mention: "Qwen Account with Subscription",
      },
      {
        id: "api-key",
        title: "A provider's API key",
        detail: "Configure a provider from inside Qwen Code",
        kind: "account",
        steps: [START("Qwen Code"), "Run /auth and configure a provider with an API key, entering it there."],
        mention: "configure a provider with an API key",
      },
    ],
  },
  goose: {
    source: "https://goose-docs.ai/docs/getting-started/installation",
    methods: [
      {
        id: "configure",
        title: "A model provider",
        detail: "goose configure chooses one and takes its key",
        kind: "account",
        run: "goose configure",
        steps: ["When the install finishes, goose configure runs.", "Choose a model provider and enter its key."],
        mention: "goose configure",
      },
    ],
  },
  "hermes-agent": {
    source: "https://github.com/NousResearch/hermes-agent",
    checkUrl: "https://raw.githubusercontent.com/NousResearch/hermes-agent/main/README.md",
    methods: [
      {
        id: "setup",
        title: "Choose a provider",
        detail: "Nous Portal, OpenRouter, OpenAI or your own endpoint",
        kind: "account",
        run: "hermes setup",
        steps: ["When the install finishes, hermes setup runs.", "Follow the wizard to choose a provider and model."],
        mention: "hermes setup",
      },
    ],
  },
  openclaw: {
    source: "https://github.com/openclaw/openclaw",
    checkUrl: "https://raw.githubusercontent.com/openclaw/openclaw/main/README.md",
    methods: [
      {
        id: "onboarding",
        title: "Onboarding wizard",
        detail: "The installer opens it on a fresh install",
        kind: "account",
        steps: ["The installer starts the onboarding wizard.", "Complete it: it verifies model access.", "Afterwards, openclaw dashboard opens the Control UI."],
        mention: "Onboarding verifies model access",
      },
    ],
  },
  fx: {
    source: "https://github.com/vercel-labs/fx",
    checkUrl: "https://raw.githubusercontent.com/vercel-labs/fx/main/README.md",
    methods: [
      {
        id: "vercel",
        title: "Vercel AI Gateway",
        detail: "fx login vercel",
        kind: "account",
        run: "fx login vercel",
        steps: ["When the install finishes, fx login vercel runs.", "Follow its prompts."],
        mention: "fx login vercel ",
      },
      {
        id: "vercel-key",
        title: "AI Gateway API key",
        detail: "fx login vercel --api-key",
        kind: "account",
        run: "fx login vercel --api-key",
        steps: ["When the install finishes, fx login vercel --api-key runs.", "Enter your AI Gateway API key when it asks."],
        mention: "fx login vercel --api-key",
      },
      {
        id: "codex",
        title: "ChatGPT subscription",
        detail: "fx login codex",
        kind: "account",
        run: "fx login codex",
        steps: ["When the install finishes, fx login codex runs.", "Follow its prompts."],
        mention: "fx login codex",
      },
      {
        id: "grok",
        title: "Grok subscription",
        detail: "fx login grok",
        kind: "account",
        run: "fx login grok",
        steps: ["When the install finishes, fx login grok runs.", "Follow its prompts."],
        mention: "fx login grok",
      },
    ],
  },
  omp: {
    source: "https://github.com/can1357/oh-my-pi",
    checkUrl: "https://raw.githubusercontent.com/can1357/oh-my-pi/main/README.md",
    methods: [
      {
        id: "login",
        title: "A subscription or provider",
        detail: "/login attaches the session",
        kind: "account",
        steps: [START("omp"), "Run /login to attach a subscription or a provider."],
        mention: "`/login` attaches the session",
      },
    ],
  },
  pi: {
    source: "https://github.com/earendil-works/pi",
    checkUrl: "https://raw.githubusercontent.com/earendil-works/pi/HEAD/README.md",
    methods: [
      {
        id: "login",
        title: "A subscription or an API key",
        detail: "/login inside Pi",
        kind: "account",
        steps: [START("Pi"), "Run /login to connect a subscription or an API key."],
        mention: "run `/login` inside Pi",
      },
    ],
  },
  "antigravity-cli": {
    source: "https://antigravity.google/docs/cli",
    methods: [
      {
        id: "google",
        title: "Google account",
        detail: "agy asks you to sign in when it starts",
        kind: "account",
        steps: [START("Antigravity CLI"), "Sign in with your Google account and choose how to set up the workspace."],
        mention: "Sign in and choose how you want to set up your workspace",
      },
    ],
  },
  auggie: {
    source: "https://github.com/augmentcode/auggie",
    checkUrl: "https://raw.githubusercontent.com/augmentcode/auggie/main/README.md",
    methods: [
      {
        id: "augment",
        title: "Augment account",
        detail: "auggie login, as the quick start says",
        kind: "account",
        run: "auggie login",
        steps: ["auggie login starts when the install finishes.", "Follow its prompts to sign in, then run auggie in a project folder."],
        mention: "auggie login",
      },
    ],
  },
  cline: {
    source: "https://github.com/cline/cline/tree/main/apps/cli",
    checkUrl: "https://raw.githubusercontent.com/cline/cline/main/apps/cli/README.md",
    methods: [
      {
        id: "auth",
        title: "Cline, ChatGPT or an API key",
        detail: "cline auth opens its sign-in setup",
        kind: "account",
        run: "cline auth",
        steps: ["cline auth starts when the install finishes.", "Sign in with Cline, with a ChatGPT subscription, or enter your own API key."],
        mention: "opens the interactive auth setup TUI",
      },
    ],
  },
  "kilo-cli": {
    source: "https://github.com/Kilo-Org/kilocode",
    checkUrl: "https://raw.githubusercontent.com/Kilo-Org/kilocode/main/README.md",
    methods: [
      {
        id: "account",
        title: "Kilo account or a provider",
        detail: "No API key needed to start",
        kind: "account",
        steps: [START("Kilo CLI"), "Create a Kilo account or connect a provider when it asks."],
        mention: "No API keys required to start",
      },
    ],
  },
  "letta-code": {
    source: "https://github.com/letta-ai/letta-code",
    checkUrl: "https://raw.githubusercontent.com/letta-ai/letta-code/main/README.md",
    methods: [
      {
        id: "letta",
        title: "Letta account or your own keys",
        detail: "Choose on first launch, /connect for keys",
        kind: "account",
        steps: [START("Letta Code"), "Sign in with Letta or proceed locally, then run /connect to add your own model keys."],
        mention: "Run `/connect` to configure your own LLM API keys",
      },
    ],
  },
  zero: {
    source: "https://github.com/Twigpine/zero",
    checkUrl: "https://raw.githubusercontent.com/Twigpine/zero/main/README.md",
    methods: [
      {
        id: "provider",
        title: "A model provider",
        detail: "Pick one in Zero's model and provider pickers",
        kind: "account",
        steps: [START("Zero"), "Choose a model and a provider in its picker and follow the prompts."],
        mention: "model/provider pickers",
      },
    ],
  },
  "agent-browser": {
    source: "https://agent-browser.dev/installation",
    methods: [],
    note: "agent-browser needs no account. Install puts it on this computer; Run then downloads Chrome for it once.",
    noteMention: "Download Chrome from Chrome for Testing",
  },
  foundry: {
    source: "https://www.getfoundry.sh/introduction/installation",
    methods: [],
    note: "Foundry needs no account. Install puts foundryup on this computer; Run foundryup to download forge, cast, anvil and chisel.",
    noteMention: "installs the latest stable versions of",
  },
};
