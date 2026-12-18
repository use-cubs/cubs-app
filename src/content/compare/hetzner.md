---
competitor: "Hetzner Cloud"
title: "Cubs vs Hetzner: the cheapest server is not the cheapest setup"
description: "A Hetzner Cloud server costs a few euros a month and arrives empty. Cubs is a computer ready in minutes. The difference is who does the upkeep at 3am."
published: 2026-12-04
checkedOn: 2026-12-04
order: 7
lead: "Hetzner is the honest answer to what is the cheapest reliable Linux box. It is also a box delivered with nothing on it, which is a different thing from a computer."
shortVersion: "A Hetzner Cloud server is the cheapest credible compute you can rent: a shared-vCPU instance from a few euros a month, hourly billing capped at the monthly price, and no managed layer at all. An IPv4 address, volumes and snapshots bill separately. Cubs is a computer sized 1 to 8 vCPU, metered per second from prepaid credit, with a shell in the browser ready in minutes. If you enjoy the setup and want the lowest line item, Hetzner wins and it is not close. If the setup is the cost you are trying to remove, the cheaper instance is the more expensive evening."
rows:
  - label: "Machine"
    them: "A general-purpose server with root on an empty distribution image, shared or dedicated vCPU, chosen from a plan list. Adding volumes, snapshots and a private network is up to you."
    us: "A Linux computer sized 1 to 8 vCPU, with 2 GB RAM and 20 GB SSD at the smallest and 16 GB and 160 GB at the largest, provisioned with a shell and ready for agents."
  - label: "Stays running"
    them: "Runs like a server until you power it off or it fails. A powered-off server still bills for its disk, and it stays off only until something reboots it."
    us: "Runs until you pause or delete it. Pause stops the processes and keeps the disk at a fraction of the running price, and resuming is not a re-image."
  - label: "Size and price"
    them: "Hourly metering capped at a monthly price, from single-digit euros for the smallest shared instance. An IPv4 address bills separately, and so do volumes, snapshots and traffic beyond the included allowance."
    us: "A flat price per size: 4 vCPU is $67 running and $13 paused, with 8 GB RAM and 80 GB SSD, and there is no address to rent."
  - label: "Billing"
    them: "Invoiced or charged to your account with a card or another payment method, per server, per volume, per address."
    us: "Prepaid credit metered per second and debited as the machine runs. The balance floors at zero instead of owing money."
  - label: "Agents included"
    them: "None. You install the agent, its dependencies, and whatever keeps it running after a reboot, and you own the systemd unit that does it."
    us: "No agent bundled either, but the machine is built for this: install in a terminal, copy agent sign-ins from your own machine, run several agents on one box."
  - label: "Your own tools"
    them: "Whatever you install. Kernel updates, firewall rules, backups and disk monitoring are yours to run."
    us: "Your tools on a machine you keep: apt, editors, keys and dotfiles survive a pause, so you configure it once and it stays configured."
  - label: "Reaching it"
    them: "SSH as root or as a user you create, plus a firewall you write yourself. Browser and phone access is whatever you build on top of it."
    us: "Terminals, a file browser and your agents in a browser tab and on a phone, and SSH from your own terminal, VS Code or Cursor. A dev server's port opens at localhost on your own computer over SSH."
whenThem:
  - "You want the lowest possible monthly cost and you are comfortable with the setup, the firewall and the updates."
  - "The machine has to be a general server: mail, a public database port, a proxy in front of other hosts."
  - "You want the infrastructure underneath: custom images, volumes, snapshots, private networks and floating IPs."
whenUs:
  - "You would rather not be the person who patches the box, and you want the agent working minutes after you decide to start."
  - "The machine should keep its disk and its state while nobody is using it, without a snapshot and restore to script."
  - "You want browser and phone access without standing up a reverse proxy and a certificate yourself."
faq:
  - q: "Is Hetzner cheaper than Cubs?"
    a: "Per vCPU, usually yes, often by a wide margin. That comparison only holds if your own time is free and the box never needs recovering at an inconvenient hour. Add setup, firewalling, backups and updates to the line item and the gap narrows."
  - q: "Can I power off a Hetzner server to stop billing?"
    a: "Powering off stops compute billing but not storage billing, and the address and any volumes keep their own charges. Read their pricing page, because those rules are theirs to change and the details matter."
  - q: "How long does setup take on Cubs?"
    a: "Minutes. You create the machine at a size you choose and SSH in with a key. There is no image to pick, no cloud-init script to write and no firewall rule to add before the first clone."
  - q: "Are the vCPUs dedicated?"
    a: "No. They are virtual cores on shared hardware, as on most cloud servers. It is a machine of your own, not a dedicated-core one."
sources:
  - label: "Hetzner Cloud"
    url: "https://www.hetzner.com/cloud"
readNext:
  - "/vs/digitalocean/"
  - "/vs/railway/"
  - "/guides/claude-code-cloud-cost/"
---

## The setup is the product you are buying instead

Renting a server and running an agent host are the same task for about ten minutes, and then they are not. The first ten minutes are `ssh`, a package manager and a clone. The rest is everything that keeps a server alive: unattended upgrades, a firewall that does not lock you out, log rotation that stops the disk filling, a monitoring check that tells you it stopped, and a systemd unit so the agent comes back after a reboot.

None of that is hard. All of it is interrupt-driven. The failure mode of a cheap server is not the invoice, it is the evening you spend at 23:00 because a package filled `/var` and the agent has been dead since lunch. That is the real cost comparison, and it is the one a per-vCPU line item cannot show.

## What the price difference actually buys

The cheapest shared instance is a few euros a month and it is genuinely good hardware. A Cubs machine at 2 vCPU is $34 a month, which is a good deal more, and the difference is not hardware. It is the layer above it: a shell you did not install, an SSH key you did not configure, a preview of a port you did not proxy, a phone view you did not build, and a stopped state you did not have to script with a snapshot and a restore.

Whether that is worth $34 is a personal question and it has an honest answer on both sides. If you already have a Terraform module that stands up an agent host in four minutes, buy the cheaper instance and keep your module. You are not the customer for this page.

## Pause, and the shape of a month

The biggest behavioural difference is what happens in the gaps. A server that is powered off still bills for its disk, and a server you destroy to stop paying takes its files with it. Coming back means re-imaging and re-cloning, unless you kept a snapshot and accept the restore time.

A paused Cubs machine keeps everything: the repository, the installed packages, the agent's history, the local database, the configuration file you edited at midnight. It bills only its disk, a fraction of the running price, so for a project that runs three weeks on and two weeks off the honest answer is to keep paying for the gap; for a gap of months, delete the machine and rebuild it.

For a machine that must answer requests twenty-four hours a day, pause is irrelevant and the comparison reduces to the per-vCPU rate, where the cheaper server wins. That is the honest split, and it lines up with what each product is for.

## What a raw server still does better

A Hetzner server is not a worse computer. It is a computer with fewer assumptions, and some work needs that. Running a mail server with a reverse DNS record, exposing a database port to a partner's IP, hosting a proxy for six other machines, attaching a volume that outlives the instance: all of it is ordinary on a server and none of it is a feature of a product that hands you one machine with a shell.

There is also the boring advantage that matters to some people: an invoice in euros from a company that has been doing this for years, with a price list that has not changed shape five times.

## Where the risk sits

The risk of the cheap option is availability of a different kind. A box you own can be in a state you do not understand, months after you set it up, and the person who understands it is you at 23:00 with a phone. The risk of the managed option is that you cannot reach the parts of the machine the product did not think about.

Cubs keeps the second risk small by being unambitious. It is a Linux box with sudo, apt and an SSH key; there is no panel to fight and no abstraction to work around. What it withholds is the infrastructure layer, and if you need that layer, Hetzner sells it and you should buy it there.

## The five-minute checklist nobody does

If you keep a server, the list of things that will eventually bite you is short and unglamorous. Unattended upgrades, so a kernel patch arrives without a Tuesday maintenance window. A firewall written before the first port opens, because writing it afterwards means an outage to test it. Log rotation, because `/var/log` filling is the most common silent death of a small box. A disk usage check, because the second most common is a build cache. And one external check, because a machine that is down cannot tell you it is down.

Every one of those is a decision you make once and own forever, and every one of them has a default on a managed computer. That is not a technical difference; it is an ownership difference. Cubs' answer is that the machine exists so the agent has somewhere to run, not so you can learn systemd.

## When the cheap box is clearly right

There is a category of work where Hetzner is not just cheaper but better. Anything that must be a general server: mail with reverse DNS, a database with a public port and an allowlist, a proxy in front of six other hosts, a VPN endpoint, a box with attached volumes that outlive the instance. None of that fits in a product that gives you one machine and a shell.

There is a second category: teams that already have the automation. If a Terraform module or an Ansible playbook stands up your agent host with the firewall, the user, the keys and the systemd unit, the setup cost has already been paid, and paying for it again in the price of a machine is paying twice.

---

Cubs is the version of this with the setup already done. It is not cheaper than raw compute and does not pretend to be. The trade is the difference in price against an evening you do not get back.
