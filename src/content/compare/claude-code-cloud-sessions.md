---
competitor: "Claude cloud sessions"
title: "Cubs vs Claude cloud sessions"
description: "Claude cloud sessions run Claude Code on a VM Anthropic manages, with no separate VM charge. Cubs is a computer you own that runs any agent. What each one keeps."
published: 2026-12-04
checkedOn: 2026-12-04
order: 6
lead: "Cloud sessions are the cheapest way to start a Claude Code task and the least useful way to keep one. The distinction is where the filesystem lives."
shortVersion: "A Claude cloud session runs Claude Code on infrastructure Anthropic manages, keeps running after you close the laptop, and counts toward your plan's usage limits with no separate charge for the VM. It runs Claude Code and it is reachable from browser, desktop and phone. Cubs is a Linux computer you size and pay for, which runs any agent and keeps its disk between sessions. A cloud session is the shortest path to a finished change. A computer is where the environment that produces the change lives."
rows:
  - label: "Machine"
    them: "A VM on Anthropic-managed infrastructure, configured by a cloud environment that sets network access, environment variables and setup scripts. You do not size or see it."
    us: "A Linux computer sized 1 to 8 vCPU, with 2 GB RAM and 20 GB SSD at the smallest and 16 GB and 160 GB at the largest, which you administer from terminals in the browser."
  - label: "Stays running"
    them: "The session keeps running after you close your laptop, and you can steer it from any device. It is a session, though, so it ends, and environments expire."
    us: "The machine outlives any session. It runs until you pause or delete it, and a pause keeps the disk so the toolchain and uncommitted work are still there tomorrow."
  - label: "Size and price"
    them: "No separate charge for the cloud VM. Usage counts toward your plan's limits alongside the rest of your Claude and Claude Code usage."
    us: "A machine cost separate from the model bill: a flat price per size, lower while paused. A 4 vCPU machine is $67/month running, plus what the provider charges for tokens."
  - label: "Billing"
    them: "One bill from Anthropic, inside the plan's allowances. Plans from Pro upward include cloud sessions."
    us: "Two bills, deliberately: prepaid credit for the machine, metered per second, and the provider's bill for tokens. The platform never bills model usage."
  - label: "Agents included"
    them: "Claude Code, by definition. It is the agent and the reason the product exists."
    us: "Any agent: Claude Code, Codex, Gemini CLI, Copilot CLI, Cursor CLI, OpenCode, goose, Kimi. Installed and signed in as you."
  - label: "Your own tools"
    them: "Whatever the cloud environment provides through its setup script, with network access set to limited by default and configurable."
    us: "apt, dotfiles, editors, keys, private registries, long-running services. Installed once on a machine that is not rebuilt per session."
  - label: "Reaching it"
    them: "Browser at claude.ai/code, the Claude mobile app, the desktop app, and `claude --cloud` from a terminal. No SSH endpoint to point an editor at."
    us: "Terminals, a file browser and your agents in a browser tab and on a phone, and SSH from your own terminal, VS Code or Cursor. A dev server's port opens at localhost on your own computer over SSH."
whenThem:
  - "The task is one self-contained change against a repository on GitHub and you do not want to provision anything."
  - "You already pay for a Claude plan and would rather spend allowance than open a second bill for a machine."
  - "You want to start from your phone, send a follow-up from the CLI with `-p`, and teleport the session back into your terminal when you get to a desk."
whenUs:
  - "The environment itself is the work: a toolchain, a database, private packages, a service the agent has to keep running."
  - "You run more than one agent, or more than one model, and want them on one machine with one checkout each."
  - "You need to SSH in with your own editor, or keep a dev server up between sessions."
faq:
  - q: "Do cloud sessions cost extra for the VM?"
    a: "Their documentation says there is no separate charge for the cloud VM, and that a session counts toward your plan's usage limits alongside the rest of your Claude usage. That is a real advantage over paying for a machine and a model."
  - q: "Does a cloud session keep my uncommitted work?"
    a: "A session clones your repository from GitHub at your branch, not your local checkout. Their docs warn that `--cloud` clones the remote, so push first if you have local commits. What happens to the workspace at the end is a question for their environment-expiry docs."
  - q: "Can I run Claude Code on a Cubs machine?"
    a: "Yes. Install it, sign in with your own account, and the model usage stays on your Anthropic bill. The machine is a normal Linux box with a shell and an SSH endpoint."
  - q: "Do I need a Claude subscription to use Cubs?"
    a: "No. Cubs does not require a particular agent. Use whatever you already pay for, or a model running locally through a gateway."
sources:
  - label: "Claude Code in the cloud"
    url: "https://code.claude.com/docs/en/claude-code-on-the-web"
  - label: "Self-hosted environments"
    url: "https://code.claude.com/docs/en/self-hosted-environments"
readNext:
  - "/vs/github-codespaces/"
  - "/vs/kosa8/"
  - "/guides/keep-agent-work-safe/"
---

## The session is the unit, and that is the point

A Claude cloud session is the fastest path from a repository to a finished change that exists in this category. There is nothing to install, nothing to size and no machine to remember. You point it at a branch, it clones, it works, and you can watch it from a phone and steer it from a terminal with `--teleport`.

Their documentation is unusually clear about the economics: sessions are available on Pro, Max, Ultra and Team plans, they count toward the plan's usage limits alongside the rest of your Claude usage, and there is no separate charge for the cloud VM. That last sentence is the strongest argument on their side of this page, and it is not a small one. If you already pay for a plan, a session is free at the margin.

## What a session does not hold

The thing a session cannot do is persist an environment. It clones your repository at your branch, from GitHub rather than from your working copy, and their docs tell you to push first if you have local commits. The environment is defined by a cloud environment object, which sets network access, environment variables and a setup script, and the default is limited network access.

That is a good design for reproducibility and a bad fit for the environment you actually accumulated. The Python toolchain with three installers, the Postgres with six months of data, the `.envrc`, the private registry token, the SSH key that is not in GitHub: none of it is in the setup script, and writing it into one is a project rather than a step.

## Two bills, or one

The honest thing about cloud sessions is that they simplify billing. One invoice, one allowance, one thing to cancel, and the model you are paying for is the thing doing the work. That is worth something real.

Cubs splits it back into two on purpose. The machine is prepaid credit, metered per second, and the model usage stays with the provider, so a change of model does not change the machine and a change of machine does not touch the model account. The platform never bills tokens, which also means the platform cannot quietly become the expensive part of your month.

The split is worse for a person who wants one number. It is better for a person who wants to see which one costs what, and for a person who wants to run two providers side by side without their machine caring.

## Where the machine still matters

Some work only exists on a machine. A long test suite against a local Postgres, a build that needs private registries, a dev server on port 3000 that the agent and you both look at, an SSH session from your editor. A session-scoped environment hosts none of that between sessions; the state has to be recreated, or the work has to finish inside the window.

The two products are not really rivals so much as different layers. A cloud session is a good way to make a change. A persistent computer is where the change lives: the repo, the toolchain, the database and the four agents that keep touching all three.

There is also a self-hosted option worth knowing about. Anthropic documents self-hosted environments for cloud sessions, which puts the compute under your control while the session logic stays theirs. That is a real answer to the data-location objection, and it makes the choice about where the machine runs rather than whether you get one.

## Deciding with one question

Ask whether the environment is disposable. If you can describe everything the task needs in a setup script, and the repository is the only input that matters, a cloud session is cheaper and simpler than any machine you could rent. That is not a consolation prize; it is the right answer for a large share of agent work.

If the environment is the accumulated thing, the answer flips. A machine with a disk you keep, an agent you installed yourself, a database you did not recreate today, and an SSH endpoint your editor already knows is a different category of tool. It costs more and it survives.

## A note on running several agents

Cloud sessions parallelise well, and that is worth crediting. Their docs describe Projects, where Claude starts and tracks many sessions for one body of work, and cloud scheduled tasks, where each triggered run becomes a session. If your instinct is to fan a task out across ten sessions, the product is designed for it and the per-session VM charge is zero.

Cubs parallelises differently: several agents in several terminals on one machine, kept off each other by a worktree per task. The advantage is that ten agents share one install and one set of credentials. The disadvantage is the one this whole page keeps returning to, which is that there is no boundary between them.

Neither is a general improvement over the other. Fan-out across sessions suits exploration and isolated changes; fan-out across terminals on one machine suits a project where the agents are all reading the same code and the same database.

## What to verify on your own account

Two things change often enough that they belong in your own check rather than this page. The first is which plans include cloud sessions, because the docs list Pro, Max, Ultra, Team and Enterprise with premium seats, and that list will move. The second is environment expiry: how long a session's environment survives after you stop interacting with it, and what happens to the workspace when it expires.

Both are answered on their side in more detail than any comparison page can carry, and both decide whether a session is a scratchpad or a workspace for you.

---

Cubs is the machine layer and only that. It does not include a model, does not include a chat interface, and does not know what Claude Code is beyond a program you install. If what you wanted was the zero-setup path, the sessions product is the better answer, and it is not a close call.
