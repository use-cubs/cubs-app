---
competitor: "DigitalOcean"
title: "Cubs vs DigitalOcean: Droplets, microVMs or a computer"
description: "DigitalOcean sells Droplets you administer, managed agents you do not, and Agent Droplets with a monthly price. Cubs is the middle: one computer, kept warm."
published: 2026-12-04
checkedOn: 2026-12-04
order: 10
lead: "DigitalOcean now has three shapes for agent work: a Droplet with root, a managed agent runtime on microVMs, and a monthly Agent Droplet. Each answers a different question."
shortVersion: "DigitalOcean sells Droplets with root and hourly billing capped monthly, a Managed Agents runtime where each session gets its own Firecracker microVM with roughly 300 ms resumes, and Agent Droplets, monthly bundles announced at $50 and $200 with inference and compute discounted. Cubs is one persistent computer sized once, metered per second from prepaid credit. A Droplet is the most freedom for the least money if you accept the upkeep. The managed products are the least upkeep for the least control. Cubs is the narrow middle."
rows:
  - label: "Machine"
    them: "A Droplet, which is a full VM with root chosen from a plan list; or a Managed Agents session in its own Firecracker microVM; or an Agent Droplet, a monthly bundle that includes microVM compute and inference."
    us: "One Linux computer sized 1 to 8 vCPU, with 2 GB RAM and 20 GB SSD at the smallest and 16 GB and 160 GB at the largest, with no managed layer in front of it."
  - label: "Stays running"
    them: "A Droplet runs until you power it off. The Managed Agents runtime pauses microVMs automatically when idle, with resumes measured in milliseconds. Agent Droplets follow the managed runtime's rules."
    us: "Runs until you pause or delete it. Pause stops the processes and keeps the disk, so resuming is not a re-provision."
  - label: "Size and price"
    them: "Fixed Droplet plans with hourly metering capped monthly, from a few dollars a month for the smallest. Agent Droplets were announced as monthly bundles at $50 and $200. Add-ons bill separately."
    us: "A flat price per size, with a lower one while paused. A 4 vCPU machine with 8 GB RAM and 80 GB SSD is $67/month running and $13 paused, which is more than a plain Droplet of the same shape and more than the cheapest Agent Droplet."
  - label: "Billing"
    them: "A card on file and monthly invoices, hourly with a monthly cap. Snapshots, bandwidth over the allowance and reserved IPs have their own rules."
    us: "Prepaid credit metered per second, no invoice and no overage. At zero the machine pauses and the disk is not deleted."
  - label: "Agents included"
    them: "The managed offerings include agent tooling and model access as part of the platform, with governed access to a large tool catalog. A bare Droplet includes nothing."
    us: "No agent and no model bundle. You bring the agent and the account you already pay for, and the platform never bills model usage."
  - label: "Your own tools"
    them: "Full freedom on a Droplet plus the responsibility: kernel updates, firewall rules, backups, disk monitoring."
    us: "Your tools on a box you keep, with terminals in the browser and no firewall to hand-write before the first clone."
  - label: "Reaching it"
    them: "SSH to a Droplet, plus a web console for recovery. The managed products are reached through their console, API and SDK."
    us: "Terminals, a file browser and your agents in a browser tab and on a phone, and SSH from your own terminal, VS Code or Cursor. A dev server's port opens at localhost on your own computer over SSH."
whenThem:
  - "You need a general-purpose server with root, private networking and a public IP, and you are happy to run it."
  - "You want the managed agent product: model access, tool governance and hosting on one bill, with per-session isolation you do not build."
  - "You already run infrastructure there and want the agent's host inside the same project and network."
whenUs:
  - "You do not want to be the sysadmin, but you do want SSH and your own toolchain rather than a managed runtime."
  - "The machine is for agents rather than for serving the public internet, so a domain and a firewall are overhead you do not need."
  - "You want to pay for hours used from a prepaid balance and pause rather than destroy a machine between projects."
faq:
  - q: "Is a Droplet cheaper than a Cubs machine?"
    a: "For the same vCPU count, usually. The difference is what comes with it, which is nothing. Setup, updates, firewalling and recovery are yours, and the price only wins if that time is free."
  - q: "What are DigitalOcean's microVMs for?"
    a: "They are the unit inside Managed Agents and Agent Droplets: one Firecracker microVM per session with its own compute and filesystem, pausing when idle. It is a session runtime, not a server you keep for a month."
  - q: "Can I move work off a Droplet to Cubs?"
    a: "It is a Linux box with a shell, so yes: copy the repository, reinstall the toolchain, move the files you care about. Nothing is imported automatically and there is no migration tool."
  - q: "Do I administer a Cubs machine?"
    a: "You get a shell on your own machine as your own user. There is no panel and no separate console, because SSH and the browser terminal are the interface."
sources:
  - label: "DigitalOcean Droplets"
    url: "https://docs.digitalocean.com/products/droplets/"
  - label: "DigitalOcean Managed Agents"
    url: "https://www.digitalocean.com/products/managed-agents"
readNext:
  - "/vs/hetzner/"
  - "/vs/docker-cloud-sandboxes/"
  - "/guides/claude-code-cloud-cost/"
---

## Three products, three control levels

The Droplet is the familiar one: a distribution image, root, a public address, and every decision afterwards yours. It is also the only one of the three where a long-lived process is unambiguously the customer's business, which makes it the closest thing to a traditional server in this comparison.

Managed Agents went the other way. Every session gets its own Firecracker microVM with its own kernel and filesystem, starts in about a second, resumes in roughly 300 milliseconds, and pauses when idle. On top of that sits governed access to a large catalog of tools and hosted inference. You describe the agent; they run the machine.

Agent Droplets, announced in October 2026, package that into a monthly price: bundles reported at $50 and $200 with inference, compute, memory, session storage and tool access discounted together. One line on an invoice instead of four.

## What the middle looks like

Cubs is none of these, which is either the reason to keep reading or the reason to stop. It is a single-tenant Linux machine with a persistent disk, sized by vCPU, priced per second from prepaid credit, with nothing managed about it beyond the act of creation.

No inference. No tool catalog. No per-session isolation. No automatic pause, because there is no session to be idle in. What there is: an SSH endpoint, `sudo`, `apt`, a disk that survives a month of neglect, and a browser terminal that works from a phone.

That is a narrower product than any of the three above, and it is the only one of the four where an agent you installed yourself, signed in as yourself, on a machine you configured once, still exists next Tuesday without anyone having thought about it.

## What an agent host needs that a web server does not

An agent host is a development machine with an unusual access pattern: idle most of the time, busy in bursts, and the agent using it does not care what time it is. That pattern is bad for a monthly plan and good for per-second metering, and it is bad for a snapshot-and-destroy model because the state that accumulates is exactly what the agent needs next time.

The concrete requirements are unglamorous. Enough disk for a monorepo and a `node_modules` tree. A shell with a package manager. An SSH endpoint for an editor. A way to see a dev server without configuring TLS. A Droplet gives you all four and a to-do list. The managed products give you none of the four and no to-do list.

## The honest cost comparison

A Droplet of the same shape costs less than a Cubs machine, and that is the whole argument for a Droplet. Agent Droplets start higher: $50 a month buys a lot of managed runtime, and if you need inference and tool governance it is good value. Cubs at $67 for a 4 vCPU machine costs more than either, and is not the cheapest of them.

Against a Droplet, the honest ledger has three lines. A Droplet bills its monthly price whether or not you use it, while a paused Cubs machine drops to its disk price, $13 a month at 4 vCPU. Disk comes with the plan on both. And an IPv4 address plus backups are extra lines. Against an Agent Droplet, the ledger is simpler: they include a model account and you do not.

## Choosing, in one pass

If you want the cheapest box and you enjoy running boxes, the Droplet is right and this page will not talk you out of it.

If the agent's whole job is to call models and tools and you would rather not think about a machine at all, Managed Agents or an Agent Droplet is the right answer, and the monthly bundle is easier to approve than four metered lines.

If you want a computer: a shell, a kept disk, your own agent, a phone view and a price you can multiply in your head, that is the narrow thing Cubs is.

## The migration question nobody asks

Whichever way you move, the work is the same and it is worth costing before you commit. Moving an agent host means moving a disk: the repository, the uncommitted branches, the dotfiles, the credentials, and the parts of the toolchain that were installed by three different mechanisms over a year and are not reproducible from a file.

That is the strongest argument against moving a workstation often, and it is why the shape of the product matters more than the price. A machine you keep is a machine whose migration cost you pay once. A session-scoped runtime has no migration cost and no accumulation, which is why it is cheap to adopt and expensive to depend on for a long project.

## What a kept machine does about disk

The disk is not sized for a web server; it is sized for a development machine. A 4 vCPU machine gets 80 GB, which is a monorepo, a `node_modules` tree, a package cache and a local database without anything being tight.

A Droplet's disk is fixed by plan, and going over means resizing the Droplet rather than buying more room. An Agent Droplet includes session storage, which is a different resource with a different lifetime. Neither is worse advice; both are worth checking against the size of your actual checkout before you pick a tier.

---

None of the three DigitalOcean shapes is a worse product than this one. They are three different answers to what an agent needs, and the useful question is which one matches what your agent actually does all day.
