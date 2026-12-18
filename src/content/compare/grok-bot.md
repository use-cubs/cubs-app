---
competitor: "Grok Bot"
title: "Cubs vs Grok Bot: a shared computer or your own"
description: "Grok Bot gives every bot on your account one persistent cloud computer, paid from the X subscription pool. Cubs gives you a machine for any agent or model."
published: 2026-12-04
checkedOn: 2026-12-04
order: 11
lead: "Grok Bot is closer to this product than its name suggests: one persistent cloud computer per account, shared by every bot, with files and sessions that survive."
shortVersion: "Grok Bot gives each account one persistent cloud computer, shared by all of its bots, with a browser, a command line and files in `/workspace`. It runs while your laptop is closed, needs no separate subscription, and draws from the weekly usage pool on The X Subscription. It picks the model per task and does not show you which. Cubs is a computer you own that runs any agent you install, with real terminals and a disk you keep. If your agent should live inside X and Slack, the bot is the shorter path. If you want a shell you control, it is not."
rows:
  - label: "Machine"
    them: "One persistent cloud computer per account, a dedicated Firecracker microVM with its own kernel, shared by every bot you run. Each bot gets its own screen on it."
    us: "A Linux computer sized 1 to 8 vCPU, with 2 GB RAM and 20 GB SSD at the smallest and 16 GB and 160 GB at the largest, dedicated to your account and reached from a browser."
  - label: "Stays running"
    them: "Work runs on the cloud computer and continues when you close the laptop, app or phone. Closing things does not stop a background turn or a routine."
    us: "Runs until you pause or delete it. Pausing stops the processes and keeps the disk, so state survives a deliberate stop rather than an idle timer."
  - label: "Size and price"
    them: "No separate machine price: usage draws from the weekly shared pool on The X Subscription, which starts at $30 a month for Premium. Plus does not include Grok Bot."
    us: "The machine is the price: a flat price per size, lower while paused, plus the model provider's own bill. A 4 vCPU machine is $67 a month running."
  - label: "Billing"
    them: "One subscription covering Grok, Cursor and X, with a weekly usage pool per seat. Extra usage comes from prepaid top-ups, and spending caps are available."
    us: "Prepaid credit for the machine, separate from any model bill, paid in crypto with no card. Two bills, both legible."
  - label: "Agents included"
    them: "Grok Bot itself, with per-bot memory, plugins, custom MCP servers, and the ability to hand coding work to Cursor cloud agents."
    us: "Any agent, any provider: Claude Code, Codex, Gemini CLI, a local model. Installed and signed in as you, on a machine nobody else decides the model for."
  - label: "Your own tools"
    them: "A command line and a filesystem inside `/workspace`, with real limits: `node_modules` and virtualenvs are not saved across a computer update, so you reinstall them."
    us: "apt, editors, dotfiles, private keys, long-running services. A normal Linux box with nothing explicitly excluded from the disk."
  - label: "Reaching it"
    them: "The desktop app and mobile companion, X Chat, tagging @bot on X, and Slack. A computer preview shows the screen; there is no SSH endpoint."
    us: "Terminals, a file browser and your agents in a browser tab and on a phone, and SSH from your own terminal, VS Code or Cursor. A dev server's port opens at localhost on your own computer over SSH."
whenThem:
  - "The product is a bot that talks to people on X, in X Chat or in Slack, and being inside those surfaces is the feature."
  - "You want the cost inside a subscription you already pay for instead of a second bill for a machine."
  - "You would rather not choose a model per task, and having the platform route it is a feature rather than a loss."
whenUs:
  - "The agent works on repositories, runs tests and needs a toolchain rather than a chat surface."
  - "You change models, or run more than one, and will not accept a runtime that picks and hides the model."
  - "You need a real shell, a service on a port, and a disk where a virtualenv survives an update."
faq:
  - q: "Does Grok Bot really keep one computer for all my bots?"
    a: "Yes. Their docs say every bot on your account shares one persistent cloud computer, including files, browser sign-ins and command-line credentials, and that you should not treat separate bots as a security boundary."
  - q: "Do I need a separate subscription for Grok Bot?"
    a: "No. It comes with The X Subscription on Premium, Super and Ultra, and draws from the same weekly pool as Cursor and the Grok apps. Plus and Free do not include it."
  - q: "Can Grok Bot reach a Cubs machine?"
    a: "Only over the network, and only if you build that. Cubs is a Linux computer you control, not an integration with X, and it hosts no bots."
  - q: "Does Cubs include a model?"
    a: "No. The platform never bills model usage. You bring your own account or API key, and the token bill stays with whoever you chose."
sources:
  - label: "Grok Bot FAQ"
    url: "https://docs.x.ai/grok-bot/faq"
  - label: "Grok Bot on The X Subscription"
    url: "https://docs.x.ai/x-subscription/grok-bot"
readNext:
  - "/vs/claude-code-cloud-sessions/"
  - "/vs/digitalocean/"
  - "/guides/run-hermes-agent-on-a-server/"
---

## The shared-computer design is the same bet as ours

Read Grok Bot's documentation closely and it converges on the same architecture as this product: one persistent cloud computer per user, shared by every agent, with files and sign-ins that survive between tasks. Their FAQ is bracing about the consequence, telling users not to use separate bots as a security boundary because the files, cookies and command-line credentials are all shared.

That is the same trade Cubs makes, made by a company with a very different distribution strategy. It is also why this comparison is more interesting than the usual hosted-versus-self-hosted argument: both products have concluded that one machine per account is the right shape, and they differ in what they put on top of it.

## What sits on top of theirs

On top of the shared computer, Grok Bot puts a product: bots with memory and roles, a desktop app on macOS, Windows and Linux, a mobile companion, X Chat, tagging a bot on a post, and Slack. The bot picks a model per task from a mix of first-party and third-party providers and does not show you which, which is either the best interface decision in the category or the worst, depending on whether you care.

There are limits worth knowing because their own docs state them. A bot has no identity of its own, so it can do only what you can. The computer runs in the United States, and there is no on-premises or bring-your-own-image deployment. Files in `/workspace` survive normal updates, but `node_modules` and Python virtualenvs do not and must be reinstalled after an update or a reset.

## What sits on top of ours

On top of the shared computer, Cubs puts almost nothing, deliberately. No bots, no roles, no memory system, no chat surface. A shell, terminals in a browser, a file browser, and the agent you install yourself.

That is a worse product for a person who wants to talk to an agent in a chat window and a better one for a person who wants to run `claude` in a `tmux` session at 11pm and find it there in the morning. The difference is not quality; it is where the interface lives.

The model question is the sharpest divide. Grok Bot routes per task and hides the choice. Cubs has no opinion at all, because the model is whatever you configured in whatever CLI you installed. If you need to know that a particular task ran on a particular model, only one of those designs can answer you.

## The subscription economics, stated plainly

The X Subscription starts at $30 a month for Premium and includes Grok Bot, with a weekly usage pool shared across Grok, Cursor and the Grok apps. Plus at $8 does not include it. Extra usage after the pool comes from prepaid top-ups, with spending caps available.

That is genuinely convenient: one bill, model included, no machine to size. The catch is that the machine and the model are on the same meter, which means when the pool runs out you cannot tell whether a busy week of tokens or a long-running process consumed it, and you cannot buy more of one without buying more of the other.

Cubs separates them on principle, and that is either the right call or an inconvenience. A machine at a flat monthly price per size plus a model bill you already understand is two numbers you can reason about independently. It is also two accounts, two cards and two things that can lapse.

## Where each one genuinely wins

Grok Bot wins when the destination is a conversation on X or Slack, when you want the model routing done for you, and when a single subscription is worth more than a legible machine bill. It also wins on the mobile experience, because it is a product built for a phone as well as a desktop.

Cubs wins when the destination is a repository, when the toolchain is the work, when you need a real shell and a service on a port, and when the virtualenv has to survive an update. It is also the only one of the two where the agent is not a bot, which matters if what you want to run is a build.

## The isolation boundary is per user on both

One design detail deserves attention because it catches people on both products. On Grok Bot, isolation is strict between users and absent within one: each user gets a dedicated microVM, and every bot that user runs shares it, with shared cookies and shared credentials. Their docs are explicit that you should not use separate bots as a security boundary.

Cubs has the same property for the same reason. One machine per account, every process on it sharing a user, and no boundary between agents. Both products have concluded that per-account isolation is the useful unit and that per-agent isolation is a different product, which is exactly what kosa8 and Docker sell.

If you need per-agent isolation, neither of these pages is the one you want, and that is worth saying rather than burying.

## What each one is actually optimising for

Grok Bot optimises for a bot that is useful to a person in a conversation, in the apps where that person already is. The shared computer is what makes the bot feel like a colleague rather than a chat window: it remembers the site it signed into, the file it wrote, the pass it bought.

Cubs optimises for a terminal that is still open. The shared computer is the product, there is no bot on top of it, and the interface is the one you already use for every other server you own.

Those are different bets about what an agent is. One says an agent is a teammate you talk to. The other says an agent is a process you start, and the machine it starts on is the interesting part.

---

Cubs is the durable part and nothing else. No social integration, no bot runtime, no model, no opinion about which one you use. It is a computer with an SSH endpoint that a bot, a script or four agents can reach.
