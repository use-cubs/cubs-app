---
competitor: "InstaBox"
title: "Cubs vs InstaBox: many agent VMs or one computer"
description: "InstaBox gives every agent its own Firecracker VM with a desktop and snapshots. Cubs gives one sized computer all of them. Where each shape actually wins."
published: 2026-12-04
checkedOn: 2026-12-04
order: 1
lead: "InstaBox is the closest thing to this product on the market: a real Linux VM per agent, per-second billing, files that persist. The difference is how many machines you want."
shortVersion: "InstaBox gives each agent its own Firecracker VM, 4 vCPU and 8 GB by default, starting in under a second, with Claude Code and Codex preinstalled and a desktop template for computer use. It is per-second billed, pauses on idle, and the free tier runs one machine. Cubs is a single Linux computer you size from 1 to 8 vCPU, with the disk and the credentials shared by every agent on it. If you want ten sealed agents with their own kernels, InstaBox is the better fit and it is not close. If you want one box holding one checkout and one toolchain, one computer is cheaper than ten."
rows:
  - label: "Machine"
    them: "A Firecracker microVM per agent, Debian with root through sudo and Docker inside. Default size is 4 vCPU and 8 GB; larger sizes need a paid plan."
    us: "One Linux computer sized 1 to 8 vCPU, with 2 GB RAM and 20 GB SSD at the smallest and 16 GB and 160 GB at the largest, shared by every agent you run."
  - label: "Stays running"
    them: "Pauses automatically after 30 minutes idle with memory intact, and resumes in about a second. Snapshots let you boot new machines from a configured one."
    us: "Runs until you pause or delete it. Pausing stops the processes and keeps the disk, including uncommitted work and installed packages."
  - label: "Size and price"
    them: "Free tier runs one machine. Paid plans start around $20/month and come back as usage credit, with larger sizes on the higher tiers. Check their pricing page for current numbers."
    us: "A flat price per size, with a lower one while paused. A 4 vCPU machine with 8 GB RAM and 80 GB SSD is $67/month running and $13 paused, about $0.0918/hour running."
  - label: "Billing"
    them: "CPU and memory billed per second while a machine runs; a paused machine costs only its disk. Paid plans are a monthly fee that returns as credit."
    us: "Prepaid credit metered per second and debited from the balance. The machine pauses at zero instead of owing money."
  - label: "Agents included"
    them: "Claude Code, Codex and OpenCode preinstall on most templates, and an agent prompt command drives them from your terminal."
    us: "No agent bundled. Install Claude Code, Codex, Gemini CLI or anything else and sign in as yourself; the provider bills the model usage."
  - label: "Your own tools"
    them: "A real Debian box with apt and Docker, so your packages work. Setup repeats per machine unless you build a snapshot to boot from."
    us: "apt, dotfiles, editors and private keys installed once on the machine, kept across pauses because the disk is the machine."
  - label: "Reaching it"
    them: "A CLI, a TypeScript SDK, a REST API and SSH, plus a desktop template with Chromium for computer use."
    us: "Terminals, a file browser and your agents in a browser tab and on a phone, and SSH from your own terminal, VS Code or Cursor. A dev server's port opens at localhost on your own computer over SSH."
whenThem:
  - "You want a hard boundary between agents, so one cannot read another's files or credentials."
  - "Your agents need to click through a GUI, and a Linux desktop with Chromium in the box is worth more than 32 vCPUs to you."
  - "You are building a product that creates machines through an API, where a per-machine primitive is the whole point."
whenUs:
  - "Several agents work on the same repository and should share one clone, one build cache and one set of credentials."
  - "You would rather configure a machine once than maintain a snapshot pipeline to keep ten of them identical."
  - "You want a fixed monthly number you can budget: one published price per size, not a metered curve."
faq:
  - q: "Is InstaBox free?"
    a: "It has a free tier that runs one machine, and it left beta in November 2026. More than one machine needs a paid plan, whose monthly fee comes back as usage credit. Read their pricing page before you plan around a number."
  - q: "Does InstaBox really persist files between sessions?"
    a: "Yes. A machine has a persistent data disk that survives pauses and stops, and snapshots let you start new machines from a configured state. That is a genuine difference from a throwaway sandbox."
  - q: "How is this different from Cubs if both keep files?"
    a: "The unit. InstaBox gives each agent a machine and expects you to have several. Cubs gives you one computer and expects you to run several agents on it, separated by git worktrees rather than by a hypervisor."
  - q: "Does Cubs have computer use?"
    a: "No. You get a shell, SSH, and browser terminals with port forwarding. If an agent has to click through a GUI, that is a different product category."
sources:
  - label: "InstaBox documentation"
    url: "https://instabox.sh/docs"
readNext:
  - "/vs/exe-dev/"
  - "/vs/docker-cloud-sandboxes/"
  - "/guides/run-parallel-claude-code-agents/"
---

## The closest competitor, described fairly

InstaBox is the product most often mistaken for this one, so it deserves a straight description rather than a caricature. It launched in October 2026 as free cloud computers for agents and left beta in November with a free tier and paid plans. Each machine is a Firecracker microVM running Debian, with root through sudo, Docker inside, and a persistent data disk. Machines start in about a second, pause after 30 minutes idle with memory intact, and resume from a snapshot in about the same. Claude Code, Codex and OpenCode come preinstalled on most templates, and an `instabox` command can drive an agent inside a machine from your terminal.

That is not a thin wrapper over somebody else's container. It is a real VM with its own kernel, and the design has a clear opinion: give every agent its own machine so they stop fighting over ports, memory and a shared home directory. The opinion is defensible, and on a default machine of 4 vCPU and 8 GB it is also roughly the size of a capable laptop, which tells you who the product thinks the competition is.

## Where that opinion costs you

The cost appears in the denominator. If the unit is a machine per agent, then the thing you set up has to be set up once per agent. A monorepo clone, a package install, a sign-in for every provider: those were one-time costs on a single box and become a pipeline on a fleet.

InstaBox is honest about this and ships the answer, which is snapshots: configure one machine, checkpoint it, boot the rest from that. It works, and the same idea shows up in every serious platform in this category. But a snapshot pipeline is infrastructure you now own. When the base image drifts, you rebuild it. When an agent needs a different toolchain, you fork a different snapshot. When a new agent CLI ships a config format, you update the template and re-verify every machine built from it.

That is fine if your product creates machines through an API for other people's agents, which is exactly what InstaBox's SDK is for. It is overhead if you are one person with four agents in one repository and no intention of ever needing a fifth kernel.

## What one computer does differently

One machine puts every agent on the same disk. That sounds like a downgrade until you look at what the agents actually spend their time on. A cold install of a modern JavaScript project is minutes and about a gigabyte. On one machine that happens once, and every agent after the first starts with a warm `node_modules` and a populated package cache. On ten machines it happens ten times, unless a snapshot was built first, and then it happened once at snapshot-build time and every machine is at risk of drifting from it.

The separation you give up is real and worth naming precisely. Two agents on one machine share a user and a filesystem. A stray `rm -rf` in a home directory is not contained by anything, and neither is an agent that writes a credential to a place the next agent can read. The mitigation is git and a worktree per task: each agent gets its own checkout and its own branch, so two agents cannot corrupt each other's working tree, and the merge is the merge you would have done anyway.

What worktrees do not do is protect anything outside the repository. If you run code you would not run on your own laptop, one machine is the wrong shape and this page's recommendation is InstaBox, not Cubs.

## Pricing, stated the same way for both

Both products meter by the second, which makes the numbers unusually comparable. InstaBox bills CPU and memory while a machine runs, and a paused machine costs only its disk. Cubs works the same way with a flat price per size: $34 a month for 2 vCPU and $67 for 4 while running, $7 and $13 paused, with memory and disk included.

Read the two as different shapes rather than different rates. Four agents on InstaBox, if you want four VMs at the default size, is four machines to pay for and four to keep in sync. Four agents on Cubs is one 4 vCPU machine at $67 a month, or an 8 vCPU machine at $134 if they are all busy at once.

The shapes diverge in the gaps. A paused InstaBox machine costs only its disk, so a project that runs hard for two weeks and then sits for three is cheap there. On Cubs a machine bills the same whether it works or waits, so a gap is paid for in full, or you delete the machine and keep nothing.

## Picking between two good products

Choose InstaBox when the boundary is the requirement. Untrusted code, an agent that clicks through a vendor's web console, a product where each of your customers gets a machine and must never see another's. Its API-first design is aimed exactly at that, and its computer-use template with a Chromium desktop and a screenshot-and-click API is genuinely better than anything a shell-only product can offer.

Choose a single computer when the repository is the unit of work. One checkout, one toolchain, one SSH key, four agents in four terminals, worktrees to keep them off each other's branches, one bill with two numbers in it. That is a smaller and duller product, and it is the right shape for a person whose agents are all reading the same code.

---

Cubs is the dull one, deliberately. One computer, sized once, one price per size, reachable by SSH from an editor and by a terminal from a phone. It has no per-agent isolation, no snapshots and no computer use, and it does not want any of them.
