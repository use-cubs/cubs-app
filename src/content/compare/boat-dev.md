---
competitor: "boat.dev"
title: "Cubs vs boat.dev: many sandboxes or one that stays on"
description: "boat.dev bills Ubuntu VMs per second from $20 a month and forks sandboxes from snapshots. Cubs bills per second too, and keeps the machine on. Where they differ."
published: 2026-12-04
checkedOn: 2026-12-04
order: 5
lead: "boat.dev and Cubs both bill per second and both keep files, so the price argument is closer than it looks. The difference is what the machine is for."
shortVersion: "boat.dev runs full Ubuntu VMs with Docker inside, billed per second with a $20 minimum per month, and forks them from snapshots at disk level. A 4 vCPU default sandbox is $0.036/hour, which is about $26 a month if it never stopped. Cubs is a flat monthly price per size, $34 for 2 vCPU and $67 for 4 vCPU while it runs, and a few dollars while it is paused, with no minimum. Both can fork a machine before a risky change: boat.dev from saved snapshots and in large numbers, Cubs with one press, as another computer of your account. If you want one machine that keeps its disk and stays put, that is what Cubs is."
rows:
  - label: "Machine"
    them: "A persistent Ubuntu VM with a public IPv6 address, Docker inside, and a 60fps virtual desktop. Sizes from 2 vCPU and 4 GB to 16 vCPU and 32 GB."
    us: "A persistent Linux computer sized 1 to 8 vCPU, with 2 GB RAM and 20 GB SSD at the smallest and 16 GB and 160 GB at the largest. Virtual cores on shared hardware, no GPU and no nested Docker."
  - label: "Stays running"
    them: "Bills only while running. Auto-stop defaults to one hour and can be set to 30 days or turned off on a paid plan. A stopped sandbox keeps its disk for at least 14 days."
    us: "Runs until you pause or delete it, with no auto-stop to configure. Pausing stops the processes and keeps the disk indefinitely, at a fraction of the running price: only the disk is billed."
  - label: "Size and price"
    them: "$0.018/h for 2 vCPU and 4 GB, $0.036/h for 4 vCPU and 8 GB, up to $0.200/h for 16 vCPU and 32 GB, with a $20 monthly minimum."
    us: "A flat price per size: $34/month for 2 vCPU and $67/month for 4 vCPU running, even at 730 hours, and $7 and $13 a month paused."
  - label: "Billing"
    them: "Per second against a plan's included VM time, which does not carry over. Snapshots bill at $0.056 a day each, and extra starts bill $0.03 to $0.07."
    us: "Prepaid credit metered per second, with no monthly minimum, no carry-over rule and no per-start charge."
  - label: "Agents included"
    them: "None bundled, though Claude Code, Codex and OpenCode are the intended tenants. Docker, Ghostty, GitHub CLI, Rust, Node and Bun come preinstalled."
    us: "None bundled. Install the agent you already pay for; sign-ins can be copied from your own machine rather than walked through again."
  - label: "Your own tools"
    them: "A full Ubuntu machine with apt, Docker, systemd and cron. Changes persist because the disk is saved every minute while the sandbox runs."
    us: "apt, dotfiles, CLI tools and private keys. No Docker inside, which is a real limitation if your build needs containers."
  - label: "Reaching it"
    them: "SSH and SCP, a 60fps virtual desktop, port forwarding and a CLI. Programmatic control through an API and SDKs."
    us: "Terminals, a file browser and your agents in a browser tab and on a phone, and SSH from your own terminal, VS Code or Cursor. A dev server's port opens at localhost on your own computer over SSH."
whenThem:
  - "You want a library of saved snapshots, and to fork many sandboxes from them."
  - "The build needs Docker inside or a virtual desktop, both of which boat.dev provides and Cubs does not."
  - "You want one platform for many sandboxes with tight programmatic control and accept that it starts at $20 a month."
whenUs:
  - "You want a fixed price per size and no monthly minimum to reach."
  - "You want one computer for all agents rather than one sandbox per task, so the clone and the toolchain exist once."
  - "You would rather not think about start charges, snapshot charges and a monthly minimum when the bill arrives."
faq:
  - q: "Both bill per second. Where is the difference?"
    a: "In the floor and the shape of the bill. boat.dev has a $20 monthly minimum and bills snapshot storage separately; Cubs has no minimum and one price per size, with a lower one while paused."
  - q: "Can I fork a Cubs machine?"
    a: "Yes. Fork makes a second computer with everything on the first one's disk, usually in about a minute, and the first goes on running. The copy is a computer of your account like any other, at the same price. There are no saved snapshots to go back to."
  - q: "Does boat.dev have a US region?"
    a: "Their documentation says sandboxes run in Germany, Finland and France, with no US or Asia region, though snapshot copies can be stored outside the EU. Check before you commit if data location matters to you."
  - q: "What does pause actually stop on Cubs?"
    a: "Processes stop; the disk stays and billing drops to the disk alone, $7 a month at 2 vCPU and $13 at 4. Pausing keeps your files at a fraction of the running price; delete a machine you will not need again."
sources:
  - label: "boat.dev"
    url: "https://boat.dev"
  - label: "boat.dev pricing documentation"
    url: "https://docs.boat.dev/pricing"
readNext:
  - "/vs/hetzner/"
  - "/vs/exe-dev/"
  - "/guides/keep-agent-work-safe/"
---

## Two products that agree about metering

Boat and Cubs make the same bet about billing, which is that per-second metering is the honest way to charge for a machine that is not always busy. That removes the usual argument about hourly rounding, and it makes the comparison unusually concrete: you can price a month for both and compare the totals rather than the philosophies.

The totals differ at the floor. Boat has a $20 minimum per month and includes $20 of VM time in it, which does not carry over. Cubs has no minimum and charges a low price for a paused machine and the size's full price only while it runs. For a machine that runs hard and is then deleted, both are cheap. For a machine that exists and does nothing for three weeks, boat charges the minimum and Cubs charges the paused price of the size you chose.

That is the whole price conversation, and it resolves itself as soon as you know your own pattern. The rest of the page is about the operations the two products make easy, because those matter more than a few dollars.

## What fork is genuinely for

Forking a machine is a superpower for a specific class of problem: you have a live environment in a known-good state and you want to try something that might wreck it. A migration against a real database, a package upgrade you are not sure about, a prompt change you want to A/B on the same repo state. Boat copies the disks at disk level and the copy diverges from there, which is much faster than re-provisioning and much more faithful than a config file.

Cubs has this operation in a smaller form. Fork makes a second computer with everything on the first one's disk, and the two go their own ways from there. What Cubs does not have is saved snapshots: there is no library of states to start from, and every copy counts as one of the computers on your account. If the shape of your work is branch the world many times a day, then compare, this is the decisive line on the page and the answer is boat.

## What boat gives you that a shell-only product cannot

Two things sit on the boat side of this comparison and should be stated plainly. The first is Docker inside the sandbox, with systemd and cron alongside it. That makes it a genuine development host for anything containerised, and Cubs cannot do it: Docker-in-Docker is not supported, full stop.

The second is the virtual desktop, at 60 frames per second, alongside SSH. An agent that needs to watch a UI, drive a browser, or check a layout has somewhere to look. Cubs offers terminals in the browser, which is a different and narrower surface.

Against that, boat's documentation is candid about a few constraints worth knowing before you choose: sandboxes run in Germany, Finland and France with no US or Asia region, there is no GPU on any size, and the IP address changes at each resume. None of those are hidden, and all of them matter to somebody.

## Why pausing beats stopping for agent work

The opposite workload shape is an agent that runs for days with long gaps: a reviewer that wakes on a pull request, a bot that answers in a channel, a build you inspect twice a day. Stopping that machine is fine if the disk survives, and boat keeps a stopped sandbox's disk for at least 14 days, which covers most gaps.

Pausing is the stricter version of the same idea. Processes stop, so nothing is watching while it is paused, but the disk stays and nothing runs out on a clock. The billing drops to the disk, because the CPU and memory are released. For a project that resumes on Monday it is the difference between keeping an environment and rebuilding one, at the price of the disk for the gap.

## The arithmetic of a kept machine

One number does the work on the Cubs side, the price of the size you chose. A 2 vCPU machine is $34 a month running and $7 paused, and a 4 vCPU machine is $67 and $13. Nothing else appears on the bill: no storage line, no egress line, no per-start charge, no minimum.

Compare that with a per-second platform by asking what a month looks like rather than what an hour looks like. An hour at the smallest size is a fraction of a cent anywhere. The month is where the products diverge, and the divergence is entirely about how much of that month the machine is awake and what the platform charges for the part when it is not.

## The smaller differences that show up monthly

Boat bills snapshot storage at $0.056 a day per saved snapshot, and extra starts above the included allowance at $0.03 to $0.07 each, with a 429 once you exceed three times the included rate per minute. Those are sensible controls for a platform designed to spawn thousands of short-lived sandboxes, and they are invisible if you run two.

They are not invisible if your agents restart a lot. A workflow that creates and destroys sandboxes per pull request, all day, is exactly the pattern those charges exist to price, and it is a pattern Cubs does not have because there is one machine with a fixed monthly cost. Neither approach is wrong; they just bill the same behavior very differently.

## Where the two agree

Both products assume you will keep something. Boat keeps a stopped sandbox's disk for at least 14 days and offers saved snapshots beyond that. Cubs keeps the home folder for as long as the machine exists, so tools installed there are still in place after a pause. Neither starts you from an empty workspace every morning, which is the property that separates both of them from the per-task sandbox products.

Both also assume you bring the agent. Neither includes a model, neither bills tokens, and neither cares whether you run Claude Code, Codex or something you wrote yourself. That is a more meaningful similarity than the price difference, because it means a switch between them is a migration of a machine rather than a migration of a workflow.

---

Boat is built around snapshots and many forks. Cubs can copy a computer when you ask for it, and otherwise answers a narrower question: one machine, sized once, that stays on while you are not looking and pauses without losing the disk, with no monthly minimum to clear first.
