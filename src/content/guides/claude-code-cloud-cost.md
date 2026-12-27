---
title: "What running Claude Code in the cloud actually costs"
description: "You are paying two bills: the model and the machine. What each one looks like, where a 4 vCPU machine is cheap or expensive, and six ways to cut the total without cutting the work."
published: 2026-12-04
order: 8
lead: "Most cost surprises are not model costs. They are a machine billed by wall clock while the agent waits on a network response, and a subscription that was sized for someone working eight hours a day."
readNext:
  - "keep-claude-code-running"
  - "sandbox-or-vps-for-agents"
  - "keep-agent-work-safe"
faq:
  - q: "Is Claude Code cheaper on the subscription or the API?"
    a: "It depends on how many hours you run agents, and the break-even moves as vendors change prices. A subscription has a fixed monthly cost and usage limits; the API bills per token with no ceiling. Someone running one agent for an hour a day is usually better off on a subscription, and three agents running all day usually is not, but do the arithmetic on your own token counts with the vendor's current prices rather than trusting a comparison table, including this one."
  - q: "Why is my machine bill higher than the work I did?"
    a: "Because machine time is wall-clock time, not CPU time. An agent waiting on a model response for ninety seconds costs the same as one compiling for ninety seconds on a per-hour machine. Four agents that spend most of the day waiting still cost four machines' worth of hours. Pausing cuts a machine to its disk price, so pause a machine between jobs and delete what you are not using."
  - q: "Do cloud sessions cost extra for the VM?"
    a: "As published in October 2026, no: cloud sessions ran on the vendor's infrastructure and counted toward the plan's usage limits instead of being billed separately for the VM. That is a policy that can change, and the reason it matters is the trade-off: no separate VM charge, but the session's workspace is reclaimable and the work has to be committed to survive."
sources:
  - label: "Claude Code — manage costs and the /usage command"
    url: "https://code.claude.com/docs/en/costs"
  - label: "Claude plans and pricing"
    url: "https://claude.com/pricing"
  - label: "Claude API pricing"
    url: "https://platform.claude.com/docs/en/about-claude/pricing"
  - label: "Hetzner Cloud pricing"
    url: "https://www.hetzner.com/cloud/"
---

Two invoices, usually confused into one. The model bill is tokens or a subscription and it goes to the model vendor. The machine bill is hours or months and it goes to whoever runs the computer the agent sits on. Almost every "Claude Code is expensive" conversation is really about the second one.

Prices below are a dated snapshot, as published in October 2026. Re-verify before quoting, because vendor pricing pages move and an article is not a checkout page.

## Bill one: the model

Two shapes, and they suit different working patterns.

| Plan | Monthly, as published October 2026 | Suits |
|---|---|---|
| Pro | $20 | One person, moderate daily use, cloud sessions included |
| Max | from $100 | All-day use, several parallel sessions |
| Team | $25 per seat, premium seat $125 | Shared billing, admin controls |

The API is metered instead. Prices per million tokens, as published October 2026:

| Model | Input | Output | A small task, roughly |
|---|---|---|---|
| Opus 5.5 | $4 | $20 | 1M in + 100k out ≈ $6 |
| Sonnet 5.5 | $2 | $10 | 1M in + 100k out ≈ $3 |
| Haiku 5.5 | $0.10 | $0.50 | 1M in + 100k out ≈ $0.15 |

That last column is the only one most people need. The token counts are made up for scale (a real task is often 50k input and 5k output), but the ratio between rows is real, and it is why the model choice moves the bill by an order of magnitude while the machine choice moves it by a factor of two.

Prompt caching is the other lever that matters. A coding agent resends the same repository context constantly; cached reads are billed at a fraction of fresh input, and a session that starts with a cold cache pays for the whole context once. Long sessions with a stable context are much cheaper per turn than many short ones.

## Bill two: the machine

Here the arithmetic is simple and the variance is enormous.

| Where it runs | What you pay for | Idle cost | What it cannot do |
|---|---|---|---|
| Your laptop | Nothing extra | Zero, and everything stops when it sleeps | Run while closed |
| Vendor cloud sessions | Counts toward plan usage; no separate VM charge as published October 2026 | Nothing while you are not using it | Keep a workspace across a reclaim |
| Small VPS | A monthly charge, running or idle | Full price while idle | Size up without migrating |
| Cubs | A flat price per size, $67 a month for 4 vCPU running, metered per second from prepaid credit | $13 a month; pausing keeps the disk and bills only the disk | Resize after creation |

A 4 vCPU / 8 GB machine on Cubs is $67 a month running, or $0.0918 an hour, and $13 a month paused. The same shape elsewhere, as published in October 2026. The first six rows are that shape. The Hetzner row is not, and is included because it is the number readers ask about:

| Provider | Monthly, as published October 2026 |
|---|---|
| Cubs | $67 running, $13 paused |
| boat.dev | $26.28 |
| exe.dev | $35 |
| DigitalOcean | $48 |
| AWS c6a.xlarge | $111.69 |
| A sandbox provider at per-second rates | about $245 |
| Hetzner CX23 (their smallest shared plan, from) | €5.49 plus €0.50 for IPv4 |

The Hetzner row is there deliberately: it is not the same machine. A CX23 is a smaller, cheaper shared plan, and it is the honest low-cost option if you are willing to maintain it. Patching, keys, backups, and a reboot at the wrong moment are your problem rather than a line item. The bottom row is at the other extreme and is not a mistake either; per-second sandboxes charge for the shape of work they are built for.

The comparison that actually decides your bill is not provider against provider. It is how long the machine exists, because a Cubs machine bills at the running rate whether it is working or waiting, and at a much lower rate only once you pause it.

```bash
# A 4 vCPU machine kept for 10 days, then deleted
# 240 h x $0.0918 = $22.03
# The same machine kept for the whole month: 730 h x $0.0918 = $67
```

A machine you create for a project and delete when it ends costs the days it existed. A machine you keep costs the full month, and for a single machine that is a number worth knowing before you create it. It is before the model bill, which is the other half. Four machines is where it starts to be a lot.

## Three setups, priced

**1. Laptop only.** Model bill only, no separate machine bill, and the agent stops when the lid closes. Fine for a task you are sitting at, useless for anything overnight. The hidden cost is the retry after the lid closed at 60% of a long job.

**2. Vendor cloud sessions.** Model bill only, no separate VM charge as published October 2026. The least setup of the three for working from a phone. The cost is not money, it is the reclaim: background shell commands and subagents do not survive an expired environment, so anything worth keeping has to be committed and pushed before you walk away.

**3. A machine you keep.** Model bill plus $67 a month for 4 vCPU while it runs, whether the agent is working or not. Adds the thing the first two cannot: the same disk tomorrow, a dev server that keeps running, and terminals you can open beside the agent while it works. This is the setup the other guides in this set assume.

Put next to a full-time API user, the machine is the smaller bill by a wide margin. Put next to a Pro subscriber, it doubles the total. Both are honest descriptions; which one applies depends on whether you are running an agent or answering one.

## Six ways to spend less

1. **Delete the machine you are not using.** The single largest lever, and the one people forget. A paused machine keeps its disk and is billed only for that, $13 a month at 4 vCPU against $67 running. Pause a machine you will touch again this week; push your work and delete one you will not touch for months, and create a new one when you need it.
2. **Size for the workload, not the peak.** An agent that needs 8 GB once a week does not need a 16 GB machine every day. On Cubs the size is fixed at creation, so the honest move is to measure `free -h` under a real build and pick one step above that.
3. **Use the cheap model for the boring half.** Haiku at $0.10/$0.50 against Opus at $4/$20 is a 40× difference on input. Renames, test scaffolding and log triage do not need the expensive model; the design decision does.
4. **Keep the context stable inside a session.** Prompt caching rewards a long session with an unchanging prefix. Restarting the agent every twenty minutes throws the cache away and re-bills the repository context.
5. **Stop paying for idle agents.** Four agents left attached overnight are four sessions drawing on a plan's limits for nothing. If a task is not running, close it.
6. **Do not run a build suite four times in parallel.** Each agent running the full test suite on its own worktree multiplies both the machine size you need and the time you spend waiting. Run the fast subset per agent and the full suite once before the merge.

## The number that is not on either bill

An agent that dies at 3am costs nothing in compute and everything in the morning. That is the real argument for the third setup above, and it is not a rounding error: a night of lost work is worth several months of machine time at any of the prices in this article.

## Where Cubs fits

Cubs is the machine half of the bill and nothing else: a flat price per size, from $17 a month for 1 vCPU while running and $4 paused, metered per second from prepaid credit, paid in crypto with no card. Model usage is never billed by the platform: your Claude or Codex subscription or API key is your own, which keeps the two bills separate and auditable. Those figures are estimates on 730 hours; a [monthly plan](/pricing/#plans) is a fixed price instead. Billed by the second, a machine keeps the price it was created with.
