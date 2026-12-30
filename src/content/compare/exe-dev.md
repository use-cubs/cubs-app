---
competitor: "exe.dev"
title: "Cubs vs exe.dev: a pool of VMs or one computer"
description: "exe.dev sells a pool of vCPU and RAM you divide into up to 50 VMs from $15 a month. Cubs sells one machine. The trade is isolation against duplication."
published: 2026-12-04
checkedOn: 2026-12-04
order: 4
lead: "exe.dev is the most direct competitor on price, and it arrives at a different shape: buy a pool, slice it into many small VMs, let each agent have one."
shortVersion: "exe.dev sells a monthly pool of vCPU and memory, starting at 2 vCPU and 4 GiB for $15 a month, that you divide into as many as 50 VMs with SSH and root. The VMs start fast and fork fast, and Google sign-in lets an agent act on your calendar and mail. Cubs is one computer sized once, metered per second from prepaid credit. Many small VMs suit many unrelated tasks and a hard boundary between them. One larger machine suits several agents on one repository, where the clone, the build cache and the credentials are shared rather than copied fifty times."
rows:
  - label: "Machine"
    them: "Persistent Ubuntu VMs with SSH and root, carved out of a CPU and memory pool you buy as a plan. The Personal plan allows up to 50 VMs."
    us: "One persistent Linux computer sized 1 to 8 vCPU, with 2 GB RAM and 20 GB SSD at the smallest and 16 GB and 160 GB at the largest, which is the whole machine."
  - label: "Stays running"
    them: "VMs persist for as long as the plan does, and their site says plainly that they keep them running for you. They are long-lived rather than per-task."
    us: "Runs until you pause or delete it. Pause stops the processes and keeps the disk, so resuming is not a rebuild."
  - label: "Size and price"
    them: "Plan-based pools: 2 vCPU and 4 GiB for $15 a month, up to 32 vCPU and 64 GiB for $315 a month, with 100 GiB of filesystem and 200 GiB of bandwidth on Personal. A 4 vCPU and 8 GiB pool is $35 a month."
    us: "One price per size with no pool to divide, lower while paused. A 4 vCPU machine is $67/month running and $13 paused, with 8 GB RAM and 80 GB SSD included."
  - label: "Billing"
    them: "A monthly plan for the pool, with a 7-day trial. Unused capacity is not refunded, because the pool is the purchase."
    us: "Prepaid credit metered per second, so a machine that runs four hours costs four hours. Monthly figures are estimates at 730 hours. Monthly plans exist too."
  - label: "Agents included"
    them: "Their own agent and preinstalled tooling are part of the product, and you can run your own CLIs inside the VMs."
    us: "No agent bundled. Install Claude Code, Codex or anything else, and copy sign-ins from your machine so you are not re-authenticating per box."
  - label: "Your own tools"
    them: "A standard Ubuntu userland with root. You install what you need on each VM, so setup multiplies with the number of VMs unless you build a base image."
    us: "apt, dotfiles, editors and private keys installed once on the machine rather than per task, kept across pauses."
  - label: "Reaching it"
    them: "SSH, which is the front door: `ssh exe.dev` gets you in. Each VM is reachable over SSH without a public IP of its own."
    us: "Terminals, a file browser and your agents in a browser tab and on a phone, and SSH from your own terminal, VS Code or Cursor. A dev server's port opens at localhost on your own computer over SSH."
whenThem:
  - "You want many independent environments, one per client or one per experiment, with a real boundary between them."
  - "You like buying a pool and deciding later how to divide it, rather than committing to a machine size at creation."
  - "You want an agent that can act on your Google calendar and mail, which their sign-in integration provides."
whenUs:
  - "Several agents work on the same repository and should share the clone, the build cache and the credentials."
  - "A single build wants 8 or 16 vCPU at once, which is awkward to carve out of a pool shared with other VMs."
  - "You would rather pay per second for hours used than commit to a monthly pool that idles at the weekend."
faq:
  - q: "Why would 50 small VMs be worse than one machine?"
    a: "Because the setup repeats 50 times and the disk is allocated from a fixed quota. If the agents share a repository, each VM needs its own clone, its own install and its own sign-in."
  - q: "Can I run several agents on one Cubs machine?"
    a: "Yes. They are ordinary processes in ordinary terminals, and a git worktree per task keeps two agents from editing the same checkout at once."
  - q: "Does a Cubs machine give each app a public URL?"
    a: "You forward a port and open the preview in the browser. The machine has an SSH endpoint, not a domain per service and not a TLS certificate per port."
  - q: "Is a monthly pool cheaper than paying per second?"
    a: "Usually, for the same 2 vCPU. A $15 pool for 2 vCPU costs less than a $34 Cubs machine, and you can divide it into several VMs. The Cubs machine is the better fit when you want one larger computer for one project rather than a pool."
sources:
  - label: "exe.dev pricing"
    url: "https://exe.dev/pricing"
readNext:
  - "/vs/boat-dev/"
  - "/vs/instabox/"
  - "/guides/run-parallel-claude-code-agents/"
---

## The pool is the interesting idea

Slicing one bought pool into many VMs is a genuinely good design for a particular workload: a person or a team who wants a dozen autonomous agents that never touch each other's files. Instead of a dozen machines, you buy capacity once and hand each agent a slice. The VM boundary does the work that a code review would otherwise do.

Their pricing makes the shape concrete. Personal starts at 2 vCPU and 4 GiB for $15 a month and runs to 32 vCPU and 64 GiB for $315, with up to 50 VMs and 100 GiB of filesystem on the plan. You are not buying a machine; you are buying a budget of cores and memory and deciding its shape later. That flexibility is real and it is the strongest argument on their side of this page.

The cost shows up in the denominator. Fifty VMs sharing one pool share one disk budget, and each VM's disk comes out of a quota rather than growing on demand. A repository with heavy assets will fit in one large VM and fail in twelve small ones, and the failure is a `no space left on device` twenty minutes into a build.

## Where duplication becomes the expense

The thing that makes one machine cheaper is not the vCPU price, it is that the expensive work happens once. A cold install of a modern JavaScript project takes minutes and a gigabyte. Multiply by the number of VMs and you have created a second job for yourself: keeping the images in sync.

The same applies to credentials. Every agent that needs to push a branch needs a key or a token that can push. Copying that per VM is a key management problem with a blast radius that grows with the fleet. Keeping it on one machine is one file with mode 600 and one place to rotate it.

None of this makes the pool wrong. It makes it a different bargain: you pay in setup automation for a boundary you would otherwise have to enforce with discipline.

## What one machine gives up

It gives up boundaries. Agents on one machine share a user and a filesystem, so an agent that deletes the wrong directory takes the other agents' work with it. Worktrees reduce the blast radius for source code and do nothing for a stray `rm -rf` in a home directory.

It also gives up elasticity, and this is the part people underestimate. If you size a machine for four agents and one day run eight, the answer is a second machine, not a resize, because there is no resize in v1. That is a real limit and it is worth planning around at creation: pick the size for the workload you expect in a month, not the one you need today. A machine chosen for today's two agents will be the reason you buy a second one in six weeks.

There is a third thing it gives up, which is the pleasure of not deciding. A pool defers the sizing question; a machine forces it at creation. That is worse for exploration and better for the bill, because a deferred decision is usually a decision made by accident.

## Two products, two answers to 'how many'

The clean way to choose is to count the repositories. If every agent works in a different repository, for a different client, with a different secret, the pool of VMs matches the shape of the work and the boundary is worth the duplication. If every agent works in the same repository on a different branch, the pool pays fifty times for something you needed once.

The second case is more common than it sounds. Most people running several agents are running them against one project: one agent on the test suite, one on the docs, one on a flaky integration, one reviewing what the others did. That is four processes, one checkout source, one toolchain, and a machine that can hold all of it.

## What the fork capability changes

One thing on their side deserves specific credit. Their VMs fork fast, which means you can take a machine in a known-good state and make a copy to break. That is the operation you want before a migration against a real database, before a package upgrade you are unsure about, before you let an agent loose on a branch with no safety net. The copy diverges, you compare, you throw it away.

Cubs can do this too: Fork makes a second computer with everything on the first one's disk, usually in about a minute. The difference is in the bill. A copy on Cubs is one more computer at the normal price, counted by the second. On exe.dev a copy comes out of the pool you already pay for, so more of them cost nothing extra until the pool is full. For one copy before a risky change, both do the job. For a habit of many, theirs fits better.

## A note on what a pool buys you later

The other thing a pool does that a fixed machine cannot is absorb a busy day without a new purchase. If four agents become eight for an afternoon, the pool has capacity you already paid for and the eighth VM costs nothing extra. A machine sized at four cores will simply be slow, and a second machine is a second monthly line.

Whether that matters depends on how spiky your work is. A steady two agents a day is a machine. A burst of twelve on a Tuesday and nothing until Friday is a pool, and paying for the pool's unused Wednesday is the price of not thinking about it.

---

Cubs bets on the shared machine and prices it by size: $34 a month for 2 vCPU, $67 for 4, disk included. exe.dev bets on many sealed VMs from one pool, from $15 a month. If two agents must not see each other's files, that bet is the correct one and it is not close.
