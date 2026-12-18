/**
 * Landing page content.
 *
 * The six SEO landing pages share one template and
 * differ only in problem, capabilities, FAQ and read-next. Keeping the copy here
 * rather than in six .astro files means the shared skeleton is written once: a
 * change to the CTA or the "set up in two minutes" block reaches all six, which is
 * what a shared template is supposed to guarantee.
 *
 * Nothing here invents a feature. Everything claimed maps to something the
 * product does: a persistent Linux computer, prepaid per-second credit, pause that
 * keeps the disk, browser and phone access, per-task worktrees.
 */
import type { Question } from "../components/PageFoot.astro";
import { brand, priceFor } from "../../brand.config";

export interface Landing {
  slug: string;
  /** H1. The page's whole argument in one line. */
  h1: string;
  sub: string;
  title: string;
  description: string;
  /** The problem section: why the obvious approach fails. */
  problemTitle: string;
  problem: string[];
  /** What the product handles, as a bullet list per 7.2. */
  handles: { label: string; note: string }[];
  /** Optional agent mix line for pages about agents specifically. */
  agents?: string;
  steps?: { title: string; body: string }[];
  faq: Question[];
  readNext: { href: string; title: string; note: string }[];
}

const twoMinutes = [
  { title: "Create the computer", body: `Name it and pick a size. Two cores is $${priceFor(2).runningMonth} a month, and it is yours until you delete it.` },
  { title: "Connect an agent", body: "Sign in to Claude Code, Codex or any of the others with the account you already pay for." },
  { title: "Close the laptop", body: "The work continues on the machine. Reopen it from any browser or any phone." },
];

export const landings: Landing[] = [
  {
    slug: "claude-code-cloud",
    h1: "Run Claude Code in the cloud, around the clock.",
    sub: "A persistent Linux computer with Claude Code installed, reachable from a browser, a phone or your terminal. Close the laptop and the session keeps going.",
    title: "Claude Code cloud computer that stays on",
    description:
      "Run Claude Code on a persistent cloud Linux machine instead of your laptop. Sessions survive a closed lid, a reboot of your Mac, and a lost connection.",
    problemTitle: "Claude Code is excellent at the work and bad at surviving your laptop",
    problem: [
      "A long task is not a single request. It is an agent reading files, running tests, editing, re-running tests, for twenty minutes or two hours. Every one of those minutes needs a machine that is awake.",
      "On a laptop, three things end that machine. The lid closes and the system suspends. The network drops and the session detaches. The battery runs out, or an update restarts the machine mid-run.",
      "The usual answer is tmux on a server, and tmux does solve the disconnect: the process keeps running after your SSH session ends. It does not solve the lid, the reboot, or the out-of-memory kill. Those are the operating system's decisions, not the session's.",
    ],
    handles: [
      { label: "Leave it running", note: "The machine has its own power and network, so closing your laptop changes nothing about the work in progress." },
      { label: "Bring your repos", note: "Clone over SSH or HTTPS with a key, exactly as you would on a fresh Linux box. No proprietary sync layer to learn." },
      { label: "One worktree per task", note: "Two agents on the same repo do not collide, because each task gets its own branch and directory." },
      { label: "Check in from anywhere", note: "Terminals and the servers running in them are reachable from a browser tab or a phone, not only from the machine you started on." },
      { label: "Keep your tools", note: "apt, npm, pip, git and your dotfiles, installed once and kept. Work in the terminals in the browser, or connect your own editor over SSH." },
      { label: "Pause without losing it", note: "Pausing stops the processes and the meter, and keeps every file on disk." },
    ],
    agents:
      "Claude Code is one of about twenty agents that install from the Tools panel. Others include Codex, Gemini CLI, Copilot CLI, Cursor CLI, OpenCode, goose and Kimi Code CLI.",
    steps: twoMinutes,
    faq: [
      { q: "Does Claude Code keep running when I close my laptop?", a: "Yes, because it is not running on your laptop. The agent is a process on the cloud machine, which has its own power and network. Closing the lid on the machine in front of you does not affect it." },
      { q: "Do I need a Claude subscription as well?", a: "Yes. You sign in to Claude Code with your own Anthropic account, and Anthropic bills you directly for model usage. This price covers the computer only, which is why there is no per-message markup." },
      { q: "Can I use my own editor instead of the browser?", a: "Yes. Add your public key on the computer's page and one entry to ~/.ssh/config, and VS Code Remote-SSH, Cursor or a plain ssh open it like any Linux server. The terminals, file browser and agents in the browser stay there too." },
      { q: "What happens to a running agent when the machine pauses?", a: "The processes stop, because pausing releases memory. Files, branches and uncommitted changes stay on disk. If an agent was mid-task, it is not running when you resume, so commit work in progress rather than leaving it only in a process." },
    ],
    readNext: [
      { href: "/guides/keep-claude-code-running/", title: "Keeping an agent running after the laptop closes", note: "Four approaches, and which one survives a closed lid." },
      { href: "/guides/run-parallel-claude-code-agents/", title: "Running parallel agents on one repo", note: "Worktrees, tmux windows, and merging without pain." },
      { href: "/vs/claude-code-cloud-sessions/", title: "Compared with Claude Code cloud sessions", note: "Their hosted sessions versus a machine you keep." },
    ],
  },
  {
    slug: "codex-cloud",
    h1: "Let Codex work while you are away.",
    sub: "A cloud Linux computer with Codex installed and your repository on it. Start a task, close the laptop, read the result from your phone.",
    title: "Run Codex on an always-on cloud computer",
    description:
      "Give Codex a machine that does not sleep. Repos cloned, dependencies installed, sessions alive after you close the laptop or lose the connection.",
    problemTitle: "The task is not the problem. The machine is.",
    problem: [
      "Codex is happiest when it can iterate: run the tests, read the failure, patch, run them again. That loop is fast on a warm machine with dependencies already installed, and miserable on a laptop that just woke up and has to rebuild everything before it can tell you the branch was already fine.",
      "A laptop also stops the loop for reasons that have nothing to do with the work. The lid, the network, a reboot for an update. You come back to a half-finished task and a transcript that ends in the middle.",
      "Setting up a server yourself solves it, with caveats worth naming: headless sign-in flows to get through, a deploy key to configure, tmux to learn, and nobody watching memory until the kernel starts killing processes.",
    ],
    handles: [
      { label: "Warm and ready", note: "Dependencies are installed once, on the machine, and stay. No rebuilding the environment every morning." },
      { label: "Headless by design", note: "Sign in with the agent's own login in a terminal, or save an API key for it on the Agents page." },
      { label: "Repos with keys", note: "A deploy key per repository, stored on the machine. Clone, pull and push without pasting a token each time." },
      { label: "Readable from a phone", note: "The same terminal session renders in a mobile browser, so a check from a queue is possible." },
      { label: "Survives a disconnect", note: "Sessions outlive your connection, because they are not children of it." },
      { label: "Metered honestly", note: "Credit is prepaid and charged per second, and stops at zero instead of letting a bill run." },
    ],
    agents: "Codex, Claude Code, Gemini CLI, Copilot CLI, Cursor CLI, OpenCode, goose, Kimi Code CLI and others install from one panel.",
    steps: twoMinutes,
    faq: [
      { q: "Can I sign in to Codex on a machine with no browser?", a: "Yes. Either forward the sign-in port over SSH and complete it in your own browser, or choose Sign in with an API key in Codex and paste an OpenAI key." },
      { q: "How much machine does Codex need?", a: "Four vCPU and eight gigabytes covers most repositories, including a test suite and a dev server at once. Two vCPU is enough for one agent on a small repo, and large monorepos want eight or more." },
      { q: "Why does a session stop when I close my SSH connection?", a: "Because the process was a child of the shell that owned your connection, and closing the connection sends it a hangup. Running it inside tmux, or on a machine you do not connect to directly, avoids that." },
    ],
    readNext: [
      { href: "/guides/run-codex-on-a-remote-server/", title: "Running Codex on a remote server", note: "The DIY route, including the part nobody documents." },
      { href: "/guides/remote-control-sessions-die-overnight/", title: "Why remote sessions die overnight", note: "Five causes, and how to tell which one hit you." },
      { href: "/pricing/", title: "What a machine costs", note: "Per second, by size." },
    ],
  },
  {
    slug: "parallel-agents",
    h1: "Many agents, one machine, no collisions.",
    sub: "Run several coding agents at once on separate branches, each in its own worktree, all on a computer that stays on.",
    title: "Run parallel coding agents without collisions",
    description:
      "Several coding agents on one repository, each in its own git worktree and branch, on an always-on cloud machine. Review, merge, delete the worktree.",
    problemTitle: "Two agents in one checkout overwrite each other",
    problem: [
      "Running two agents on the same repository sounds like double the throughput. In one working directory it is closer to half, because both are editing the same files, both see each other's half-finished edits, and the test run that one of them is reading was changed underneath it by the other.",
      "The fix is not a better agent. It is git: a worktree per task puts each agent on its own branch in its own directory, sharing one object store, so `git status` in one is clean regardless of what the others are doing.",
      "What remains after that is bookkeeping. Which worktree belongs to which task, which of them is finished, which branch still needs a review. That is where an always-on machine helps: the worktrees and the terminals attached to them survive your laptop closing, so you can review them all at once later instead of one at a time as each finishes.",
    ],
    handles: [
      { label: "Worktree per task", note: "One directory and one branch per agent, from a single clone, so the repository is cloned once and not three times." },
      { label: "A terminal per agent", note: "Each worktree keeps its own session, so you can scroll back through what an agent did without reconstructing it from logs." },
      { label: "Collisions stay local", note: "An agent breaking its build does not touch the branch another agent is testing." },
      { label: "Review together", note: "Because the machine stays on, several finished branches are waiting at the same time rather than arriving one per day." },
      { label: "Clean up cheaply", note: "A merged worktree is removed with one command, and the branch with it." },
      { label: "Bounded by memory", note: "How many agents a machine holds is a function of RAM and cores, which is why size is a choice rather than a promise of unlimited agents." },
    ],
    steps: [
      { title: "Clone once", body: "One clone on the machine, with a deploy key. Every worktree shares its objects." },
      { title: "Add a worktree per task", body: "git worktree add ../task-a -b task-a, then run an agent inside it." },
      { title: "Merge what passes", body: "Review the branch, merge it, remove the worktree. The next task starts clean." },
    ],
    faq: [
      { q: "Can two agents work on the same repository at once?", a: "Not in the same checkout. In separate worktrees of the same clone, yes: each has its own branch and working directory, and they share the object store, so neither sees the other's uncommitted edits." },
      { q: "What is a git worktree?", a: "A second working directory attached to the same repository, checked out to a different branch. One clone, several directories, no duplicated history. git worktree add creates one and git worktree remove deletes it." },
      { q: "How many agents can one machine run?", a: "As many as fit in memory and cores without thrashing. Each agent process plus its language server and test run is not free. Eight gigabytes holds two or three comfortably; sixteen holds more, and the honest answer depends on your toolchain." },
    ],
    readNext: [
      { href: "/guides/run-parallel-claude-code-agents/", title: "Running parallel agents on one repo", note: "The worktree pattern, with the commands." },
      { href: "/guides/sandbox-or-vps-for-agents/", title: "Sandboxes versus a persistent machine", note: "When ephemeral is the right call, honestly." },
      { href: "/vs/exe-dev/", title: "Compared with many small VMs", note: "A pool of VMs versus one computer for every agent." },
    ],
  },
  {
    slug: "vps-for-ai-agents",
    h1: "A VPS, with the agent work already done.",
    sub: "The machine is meant to be an ordinary Linux box. What differs is everything around it: agents installed from a list, terminals in the browser that show what runs in them, pausing that keeps your disk.",
    title: "A managed VPS for coding agents",
    description:
      "A Linux computer for coding agents with the setup done: agent installs, worktrees, terminals in the browser, pausing that keeps files, per-second billing.",
    problemTitle: "A VPS is a login and a to-do list",
    problem: [
      "A five-dollar VPS is genuinely good value, and it is what many people use. What it does not include is the four hours before the agent can do anything useful: creating a user, hardening SSH, installing Node and Python, installing the agent, getting a headless sign-in through, configuring a deploy key, learning enough tmux to detach safely, and setting up a way to reach a dev server from outside.",
      "Then the ongoing part. Kernel updates, disk filling with logs, a process that grows until the OOM killer takes it, a certificate that expires on the preview domain, and a backup story that is usually 'I should set one up'.",
      "None of that is hard. All of it is work you do instead of the work you bought the machine for, and it recurs every time you make a new one.",
    ],
    handles: [
      { label: "Setup already done", note: "Agents install from a panel, dependencies are ready, and the first terminal is usable in about two minutes." },
      { label: "Terminals in the browser", note: "As many as twelve per computer, each named, each showing what runs in it. Your own editor connects over SSH too." },
      { label: "Dev servers you can see", note: "A terminal that runs a server shows the port it listens on, in the sidebar, and opens it at localhost on your own computer over SSH." },
      { label: "Pausing that keeps files", note: "Stopping the machine costs a storage rate rather than the running rate, and nothing is deleted on a schedule." },
      { label: "Billing without surprises", note: "Prepaid credit, per second, stopping at zero. No invoice arriving three weeks after an experiment." },
      { label: "Root when you need it", note: "It is your machine: you can install what you like, run what you like, and break what you like." },
    ],
    steps: twoMinutes,
    faq: [
      { q: "Is this just a VPS with a nicer interface?", a: "The machine underneath is comparable. The difference is the setup, agents installed from a list, terminals and files in the browser, pausing that preserves the disk, and per-second prepaid billing instead of a monthly invoice. If you enjoy configuring servers, a raw VPS is cheaper." },
      { q: "Can I install anything I want?", a: "Yes. It is a normal Linux machine and you have the rights to install packages, run services and change configuration. There is no curated package list standing between you and the machine." },
      { q: "What happens when my credit runs out?", a: `The machine pauses and the balance stops at zero. The files stay on disk for ${brand.pricing.unpaidGraceHours} hours. Add credit and press resume within that time, or the machine is deleted.` },
      { q: "Do I get root?", a: "You get a user with full control over the machine, which is what matters in practice: install packages, run services, edit configuration. It is not a shared host." },
    ],
    readNext: [
      { href: "/vs/hetzner/", title: "Compared with a cheap raw VPS", note: "The price gap, and what the gap buys." },
      { href: "/vs/digitalocean/", title: "Compared with a droplet", note: "Raw VM versus a machine set up for agents." },
      { href: "/guides/sandbox-or-vps-for-agents/", title: "Sandboxes versus a persistent machine", note: "Which one fits which kind of work." },
    ],
  },
  {
    slug: "mac-mini-alternative",
    h1: "An always-on machine without buying a Mac mini.",
    sub: "The desk computer that never sleeps is a real answer. This is the same idea with someone else's power bill, someone else's noise, and access from anywhere.",
    title: "A Mac mini alternative for always-on agents",
    description:
      "Skip the desk machine under the desk. A cloud Linux computer that stays on for agents, reachable from a browser or a phone, billed per second.",
    problemTitle: "The Mac mini under the desk works, until it does not",
    problem: [
      "A Mac mini running an agent is a genuinely good setup: it is quiet, it is yours, it is on your network, and there is no monthly fee after the hardware. Plenty of people run exactly this and are happy.",
      "The costs are not the hardware. They are the things around it. It needs to stay powered and connected, so a power cut or a router reboot ends your agent's night. It needs to be reachable from outside if you travel, which means either a tunnel or exposing a port. macOS deciding to install an update and restart is a third way to lose work. And you cannot resize it: when two agents need more memory, you buy another machine.",
      "None of these are fatal. They are the reason some people move the work off the desk after the second time it happens.",
    ],
    handles: [
      { label: "Always on", note: "The machine has its own power and network in a data center, so a router reboot at home is irrelevant." },
      { label: "Reachable from outside", note: "No tunnel to maintain and no port to expose. The browser works from wherever you are." },
      { label: "Your size", note: `Pick ${brand.pricing.vcpuMin} to ${brand.pricing.vcpuMax} vCPU when you create the machine. Memory and disk follow, so there is no second box to buy.` },
      { label: "Someone else's updates", note: "Kernel and package updates are not your evening, and a reboot is not something you discover from a failed task." },
      { label: "No hardware", note: "Nothing to buy, nothing to replace, nothing to dispose of. Add credit when you need the machine." },
      { label: "Linux, not macOS", note: "Which is either the point or a dealbreaker. Say it plainly: if your agent work needs Xcode, this is not the product for you." },
    ],
    steps: twoMinutes,
    faq: [
      { q: "Is this a replacement for a Mac mini?", a: "For running agents, often yes: persistent Linux, always on, reachable remotely, resizable. Not for anything that requires macOS itself, such as building iOS apps. If you need Xcode, keep the Mac." },
      { q: "Will I lose work if my home internet drops?", a: "No. The machine and the agents on it are not dependent on your home connection. You lose your view of it until your connection returns, and the work continues in between." },
      { q: "What does it cost compared with buying hardware?", a: `A four-core machine is $${priceFor(4).runningMonth} a month while it runs, which is $${priceFor(4).runningMonth * 12} over a year of constant use. Hardware you own is cheaper for a machine that runs all year, and this is cheaper than it looks if you value not administering it or need the machine for months rather than years.` },
    ],
    readNext: [
      { href: "/guides/keep-agent-work-safe/", title: "Keeping agent work safe", note: "What survives a pause, a reset and a deletion." },
      { href: "/vs/hetzner/", title: "Compared with a raw VPS", note: "The cheapest option, and its real cost in hours." },
      { href: "/pricing/", title: "Pricing", note: "Sizes, what each costs, and how credit works." },
    ],
  },
  {
    slug: "claude-code-from-phone",
    h1: "Check on your agents from your phone.",
    sub: "The same running sessions and terminals, in a mobile browser. Not a cut-down viewer: the session that was running when you left.",
    title: "Monitor coding agents from your phone",
    description:
      "Watch and steer coding agents from a phone. The same terminal sessions as your desktop, because the work runs on a machine that stays on.",
    problemTitle: "The thing you want to check is on the machine you left",
    problem: [
      "An agent running for forty minutes produces a question at minute twelve: a failing test it wants to skip, a migration it wants to write, an ambiguity it resolved the wrong way. If you are away from the machine, that agent sits idle until you return.",
      "Remote access solves reaching the machine. It rarely solves reading it: a desktop terminal scaled onto a phone screen is unreadable, and a scrollback of forty thousand lines is not something you scan while walking.",
      "What actually helps is a session you can look at in one glance, the files it changed, and a way to type one instruction without fighting a keyboard.",
    ],
    handles: [
      { label: "Same session, smaller screen", note: "The terminal that was running when you left is the one you open, not a new one attached to nothing." },
      { label: "Files you can open", note: "Browse files shows what the agent wrote, with code highlighted, images and PDFs drawn, so a quick look does not need a laptop." },
      { label: "Installable", note: "The web app installs to a home screen, so it opens without browser chrome and behaves like an app." },
      { label: "One instruction", note: "You can type one line into the running session, which is usually enough to unblock an agent for another hour." },
      { label: "Nothing to sync", note: "There is no second copy of the work to reconcile. Your phone is a window onto the same machine." },
      { label: "Works from anywhere", note: "Same browser, same bookings, no VPN into your home network." },
    ],
    faq: [
      { q: "Is there an app in the App Store?", a: "Not in this version. The web app installs to your home screen from the browser, which gives the same result without an app store in the middle." },
      { q: "Can I start an agent from my phone?", a: "Yes. The workspace, the terminals and the agents are the same, so starting a task from a phone is the same action as starting one from a laptop." },
      { q: "Is it usable on a small screen?", a: "For monitoring, answering a question and reading a changed file, yes. For reading a large diff, a laptop is still the right tool, and pretending otherwise would be a bad review." },
    ],
    readNext: [
      { href: "/guides/keep-claude-code-running/", title: "Keeping an agent running after the laptop closes", note: "Why the machine has to stay on for this to work." },
      { href: "/guides/remote-control-sessions-die-overnight/", title: "Why remote sessions die overnight", note: "The failure modes a phone cannot fix." },
      { href: "/docs/", title: "Docs", note: "The three ways in, including the phone." },
    ],
  },
];
