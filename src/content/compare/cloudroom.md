---
competitor: "Cloudroom"
title: "Cubs vs Cloudroom: a sandbox per thread or one machine"
description: "Cloudroom runs each agent thread in its own cloud sandbox with credits, or locally for free. Cubs gives all of them one computer. Which shape survives a long project."
published: 2026-12-04
checkedOn: 2026-12-04
order: 9
lead: "Cloudroom is open source and permissive about where the agent runs: your folder, a worktree, or its cloud with full admin inside each sandbox. The cloud path is metered in credits."
shortVersion: "Cloudroom is an Apache-2.0 desktop app that runs agents locally in your project folder, in git worktrees, or in its cloud where each thread gets an isolated sandbox with its own branch and full admin inside. The Free plan includes 1,000 cloud credits every 30 days, and you bring your own model subscription. Cubs is one persistent computer you size and pay for. If you want a GUI that runs ten agents across ten sandboxes, Cloudroom is the more capable product. If you want a box you SSH into and configure once, one machine is simpler."
rows:
  - label: "Machine"
    them: "A desktop app for macOS, Windows and Linux. Threads run in your project folder, a worktree, or an isolated cloud sandbox per thread."
    us: "One Linux computer in the cloud, sized 1 to 8 vCPU, shared by every agent you run on it."
  - label: "Stays running"
    them: "Their comparison table is explicit: local threads pause when the machine sleeps, cloud threads keep working with the laptop closed. Idle or sleeping cloud sandboxes still count against credits."
    us: "Runs until you pause or delete it. There is no sleep to configure and no credit meter that runs down while you think."
  - label: "Size and price"
    them: "Free plan with 1,000 cloud credits every 30 days, then Pro at $50, Super at $150 and Ultra at $500 a month. Local and worktree threads are free forever. Bring your own model plan."
    us: "A flat price per size, lower while paused: a 4 vCPU machine is $67/month running and $13 paused, and the model bill is separate on both sides."
  - label: "Billing"
    them: "Credits against a plan, plus whatever your model provider charges you directly. The $50 Pro tier is closer to a seat price than a machine price."
    us: "Prepaid credit metered per second against one machine, or a monthly plan for it. The machine pauses at zero."
  - label: "Agents included"
    them: "Around twenty different agent harnesses, with Claude Code, Codex and Cursor the most used, all signing in with the plans you already pay for."
    us: "No agent bundled and no chat interface: terminals, agents and editors, all signed in as you."
  - label: "Your own tools"
    them: "Write access inside the sandbox and the same project folder locally, so your toolchain works where the agent works. Cloud sandboxes are admin-inside, isolated-outside."
    us: "Install once on the machine: apt packages, private registries, keys, dotfiles. A pause does not undo it."
  - label: "Reaching it"
    them: "A desktop GUI where each thread has a sandbox, plus a Rust core you can self-host on your own Ubuntu 24.04 server in one command."
    us: "Terminals, a file browser and your agents in a browser tab and on a phone, and SSH from your own terminal, VS Code or Cursor. A dev server's port opens at localhost on your own computer over SSH."
whenThem:
  - "You want a desktop GUI that manages many agent threads across sandboxes, and open source matters to you."
  - "Self-hosting is the requirement: their Rust core installs on your own Ubuntu server with one command and keeps session history on your machine."
  - "You run agents locally against your open project folder and want the free, laptop-based workflow to be good."
whenUs:
  - "You want a headless computer in the cloud that you reach over SSH and configure once, with no app to install."
  - "Your agents share a repository, a build cache and one set of credentials, so a sandbox each is the cost you are removing."
  - "You want a fixed per-vCPU price rather than credits and seat tiers to interpret."
faq:
  - q: "Is Cloudroom free?"
    a: "Local and worktree threads are free forever, and the Free plan includes 1,000 cloud credits every 30 days. Pro is $50 a month, with Super and Ultra above that. You supply your own model subscription on every tier."
  - q: "Do Cloudroom agents keep working when my laptop closes?"
    a: "Cloud threads do. Local threads pause when the machine sleeps, which their own comparison table says plainly. That is the same limitation a local VM has."
  - q: "Can I self-host Cloudroom?"
    a: "Yes. The open-source Rust core runs on your own Ubuntu 24.04 server, installs with one command, and needs no database because session history stays on your machine."
  - q: "Is one Cubs machine less isolated?"
    a: "Yes. Agents on one machine share a filesystem and a user. Cloudroom's cloud sandboxes give each thread its own boundary, and if that matters more than a shared toolchain, use theirs."
sources:
  - label: "Cloudroom"
    url: "https://www.cloudroom.dev"
readNext:
  - "/vs/exe-dev/"
  - "/vs/kosa8/"
  - "/guides/run-parallel-claude-code-agents/"
---

## Credit where it is due

Cloudroom is the most interesting product in this set to compare against, because it is open source, Apache-2.0, and it does not insist on its own cloud. Local threads run in your open project folder. Worktree threads run several agents in parallel on separate branches. Cloud threads get an isolated sandbox each, with full admin inside and no access to any other sandbox. Their Rust core self-hosts on your own Ubuntu server with one command and keeps session history on your machine.

That is a serious piece of software with a real philosophy behind it, and their pitch, that cloud agents should be open source, is a position rather than a slogan. It also means the comparison has to be careful: on several dimensions they offer more than a plain rented computer does.

## The pricing shape is a seat, not a machine

The tiers are $0, $50, $150 and $500 a month, and the free plan includes 1,000 cloud credits every 30 days. Those are product tiers with a usage meter inside them, not a per-hour rate on a machine. Buying Pro does not buy you more machine; it buys you more credits and whatever else the tier includes.

That is a different buying experience from a per-vCPU price, and whether it is better depends on how predictable your usage is. A subscription you can forecast is easier to approve. A per-second meter that only charges for what ran is easier to keep small.

The one structural difference worth naming: on Cubs the model bill is always separate, because the platform never bills tokens. Cloudroom is explicit about the same principle, that it does not replace your inference provider or bill you for its model calls. Both products therefore have two bills, and both consider that a feature.

## Where a sandbox per thread stops fitting

Thread-scoped isolation is the right default for a chat-shaped product, and Cloudroom's own comparison acknowledges the cost: idle or sleeping sandboxes, desktop app, your AI tokens, your own VPS are all listed together as the things credits do not cover. The economics assume threads are the unit and that idle threads are normal.

The problem arrives with the parts of a project older than the conversation. A monorepo checkout is minutes and gigabytes. A local Postgres has state from last month. An SSH key and a `.env` are shared across every thread touching the same repository, and copying them per sandbox is a secrets distribution problem you have just invented.

The second problem is time. An agent watching a pull request, a queue or a build has to be awake when the thing happens. Cloud threads solve it, since they keep working with the laptop closed. But each thread is a separate sandbox with its own install, and a fleet of them waiting for events is a fleet of environments to keep in sync.

## One machine, with the trade stated

One machine puts every agent on the same disk, which is cheaper and more faithful to a project and strictly less safe. Two agents can read each other's files. An `rm -rf` in a home directory is not contained. There is no per-thread admin boundary, because there is one admin and it is you.

The mitigation is git, not virtualisation: a worktree and a branch per task so two agents cannot corrupt the same checkout, and a habit of pushing before anything risky. That is weaker than a hypervisor and it costs nothing to run.

The other trade is elasticity. A machine sized for four agents is slow with eight, and there is no resize in v1, so the answer is a second machine and a second bill. A credit-metered sandbox model absorbs that spike without a purchase.

## Choosing between two honest products

Choose Cloudroom if you want the GUI, the many harnesses, the open source, the self-hosting, and per-thread isolation in the cloud. That is a genuinely broader product than a rented computer, and the free local mode is a good way to find out whether you like the shape.

Choose a single computer if you want a headless box with an SSH endpoint, one toolchain, one disk and a price you can compute from a vCPU count. It is narrower on purpose, and the narrowness is the reason the bill is two numbers.

## What ten thousand agents started tells you

Their homepage reports hundreds of thousands of unique agents started on the product, with tens of thousands in the cloud in the last 30 days and Claude Code accounting for well over half of them. That distribution is useful information for anyone reading this page, because it describes what people actually do with agents: mostly Claude Code, mostly against one repository, increasingly in the cloud.

If most usage is one harness against one codebase, the case for a machine that holds one checkout is stronger than the case for a fleet of sandboxes. If your usage is the other pattern, ten agents on ten unrelated tasks, the fleet is right and Cloudroom has built the better interface for it.

## The self-hosting option deserves its own paragraph

Open source plus a one-command install on your own Ubuntu 24.04 server is a real answer to the objection that cloud agents put your code on someone else's hardware. It moves the machine back under your control while keeping the app, the harness management and the session history.

Compare that with renting a computer from a vendor. Self-hosting the control plane and renting the compute is a legitimate combination, and it is the combination a team with strict data rules will probably pick. Cubs is only the compute half of that, which is either exactly what you needed or half a solution depending on who you are.

---

Cubs is the shared-machine answer and admits the trade: no per-agent isolation, no chat surface, no automatic environment per conversation. What it has is one disk that stays put and one price per size, so a project can wait for you with everything where you left it.
