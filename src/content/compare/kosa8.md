---
competitor: "kosa8"
title: "Cubs vs kosa8: a sealed sandbox or a computer that stays on"
description: "kosa8 seals every agent in its own microVM with allow-listed egress and no persistence by default. Cubs is one computer that keeps its disk. Different goals."
published: 2026-12-04
checkedOn: 2026-12-04
order: 12
lead: "kosa8 is a security product first: every agent in its own microVM, an allow-listed network, keys brokered outside the box. Cubs is a computer that stays on. Neither substitutes."
shortVersion: "kosa8 runs each agent in its own microVM, with egress allow-listed by default, API keys brokered on the way out so they never enter the sandbox, human approval for risky steps and a tamper-evident audit log. Sandboxes do not persist unless you keep a snapshot. It runs as a managed cloud, on Linux hosts you control, or air-gapped. Cubs is one persistent computer sized once. If the problem is that an agent must never reach an unknown host, kosa8 is built for that and Cubs is not."
rows:
  - label: "Machine"
    them: "A microVM per agent with its own Linux kernel. Runs in kosa8 Cloud, on Linux hosts you control, or air-gapped from an offline bundle."
    us: "One persistent Linux computer sized 1 to 8 vCPU, with 2 GB RAM and 20 GB SSD at the smallest and 16 GB and 160 GB at the largest, shared by every agent you run."
  - label: "Stays running"
    them: "Nothing persists by default: delete a sandbox and its disk goes with it, and you keep only what you choose as a snapshot. Its fleet mode is built for thousands of short-lived sandboxes."
    us: "Runs until you pause or delete it. Pausing stops the processes and keeps the disk, so the checkout and the toolchain are there tomorrow."
  - label: "Size and price"
    them: "Gated by their plans and free tier rather than a published per-vCPU rate; start free without a card. Check their pricing page for current machine sizes and rates."
    us: "A flat price per size: $34/month for 2 vCPU and $67/month for 4 vCPU running, $7 and $13 paused, with RAM and disk included."
  - label: "Billing"
    them: "A managed product with a free start and paid tiers, plus a site license for air-gapped deployments. Not metered per vCPU per month."
    us: "Prepaid credit metered per second and debited from the balance, paid in crypto with no card."
  - label: "Agents included"
    them: "Works with Claude Code, Codex, Gemini CLI, Cursor, Cline, MCP servers, LangChain and the Vercel AI SDK. The agent is yours; the boundary is theirs."
    us: "No agent bundled and no sealed boundary per agent. You install the agents you use and they run as your user."
  - label: "Your own tools"
    them: "Your tools inside each sealed VM. Egress goes only to package registries, GitHub and the AI APIs plus hosts you name, so private registries and odd ports need allow-listing."
    us: "One machine, one toolchain: apt, dotfiles, keys and editors installed once, kept across pauses, with unrestricted egress."
  - label: "Reaching it"
    them: "Their API, SDKs for Python and JavaScript, and a cloud or self-hosted control plane with audit export to a SIEM."
    us: "Terminals, a file browser and your agents in a browser tab and on a phone, and SSH from your own terminal, VS Code or Cursor. A dev server's port opens at localhost on your own computer over SSH."
whenThem:
  - "You are running code you do not trust and want a boundary per agent rather than per account."
  - "The work must not leave hardware you control, or must run air-gapped with a signed site license."
  - "You need an audit trail your security team will accept: chained entries, SIEM export, scoped keys and human approval for deletes."
whenUs:
  - "The agents have to keep working after the laptop closes, overnight, and come back to the same disk."
  - "The toolchain is the work, and re-installing it because nothing persists by default is the cost you are removing."
  - "You want an SSH endpoint and a shell, not an SDK and an approval flow, for a machine that only you use."
faq:
  - q: "Is a microVM per agent safer than one computer?"
    a: "For untrusted code, yes. A microVM has its own kernel, and kosa8 adds allow-listed egress and brokered keys on top. One computer has no per-task boundary at all. If the agent is the threat, that difference is decisive."
  - q: "Does kosa8 keep files between runs?"
    a: "Not by default. Their documentation says deleting a sandbox deletes its disk and that you keep only what you choose as a snapshot. That is a deliberate design for fleets and evals."
  - q: "Can I run kosa8 and Cubs together?"
    a: "They compose reasonably: sealed sandboxes for code you do not trust, a persistent computer for the work that has to outlive your laptop. Nothing about one forbids the other."
  - q: "What happens to my Cubs machine when I close the laptop?"
    a: "Nothing, because it is not your laptop. It keeps running until you pause it, and pausing is an action you take in the browser or on your phone."
sources:
  - label: "kosa8"
    url: "https://kosa8.com"
  - label: "kosa8 how it works"
    url: "https://docs.kosa8.com/guides/how-it-works/"
readNext:
  - "/vs/docker-cloud-sandboxes/"
  - "/guides/sandbox-or-vps-for-agents/"
  - "/guides/keep-agent-work-safe/"
---

## Sealing is the right instinct, and they do it properly

An agent that writes and executes code is a process with your permissions and your network. kosa8's answer is a microVM per agent with its own kernel, and then three layers on top of the boundary rather than just the boundary.

The first is egress. By default a sandbox reaches only package registries, GitHub and the AI APIs, plus hosts you name, and everything else is refused. That turns exfiltration from a risk into an allow-list decision.

The second is credentials. API keys stay outside the sandbox and a broker attaches them on the way out, so an agent that dumps its environment learns nothing worth having.

The third is accountability: every call carries a scoped key, audit entries are chained so an edit or a gap shows, and risky steps like a delete wait for a signed approval from a person. That last one is unusual and it is the sort of control a security team asks for before it says yes to anything.

## What that design gives up, deliberately

Nothing persists by default. Deleting a sandbox deletes its disk, and you keep only what you choose, as a snapshot. Their fleet mode is built around thousands of short-lived sandboxes for rollouts and evals, each graded in a sealed copy, which is a workload where persistence would be a bug rather than a feature.

That is a coherent position and it is the opposite of the one on this page. A machine that keeps everything is a liability if the agent is untrusted; a sandbox that keeps nothing is a tax if the agent is trusted and the toolchain took an hour to install.

The other consequence is egress. An allow-list that refuses everything unnamed is exactly right for a production agent calling three APIs and exactly wrong for the afternoon you need a package from a private registry on a non-standard port. Both statements are true and neither is a flaw.

## What a kept computer is for

Cubs is not a security product and should not be sold as one. It is a single-tenant Linux machine with a disk that survives a pause, an SSH key, and a shell. There is no per-agent boundary, no egress policy, no key broker and no audit chain.

What it has is time. The checkout is there in the morning. The virtualenv survived the weekend. The toolchain you installed in March still works in June, because nobody reset anything. For an agent working on a repository you wrote, with credentials you chose to give it, that continuity is the whole value of the product and the reason not to rebuild the environment daily.

The honest way to hold both facts is that they describe different threat models. If the agent is a stranger, seal it. If the agent is your tool on your code with your key, keep it a machine.

## Where the overlap is uncomfortable

There is one situation where the two collide, and it is worth naming rather than smoothing over. An agent that needs a long-lived environment and cannot be trusted is a real case: a coding agent working unattended on a branch nobody has reviewed, with a deploy key in scope.

Neither product answers that cleanly. kosa8 gives the boundary and takes the environment. Cubs gives the environment and takes no boundary. The pragmatic answer is both, which is why their own deployment options, on your own Linux hosts, matter: the boundary can run where the machine already is.

## Pricing, which is genuinely hard to compare

kosa8 does not publish a per-vCPU monthly rate, so this page does not invent one. It has a free start without a card, paid tiers, and a site license for air-gapped deployments, and the numbers live on their pricing page where they can be current.

Cubs publishes one per size: $34 a month for 2 vCPU, $67 for 4 while running, $7 and $13 paused. That is easier to compare and easier to plan, and it is not a like-for-like purchase. One is a security platform with an SDK, the other is a computer with an SSH endpoint, and a cheaper computer is not an argument against a control you need.

## Choosing without pretending

Choose kosa8 if a stranger's code will run, if egress must be enumerable, if a security reviewer will read the audit log, or if the work must stay on hardware you control or in an air-gapped network. Those are requirements, not preferences, and no amount of convenience substitutes for them.

Choose Cubs if the agent is a tool you configured, on a repository you own, and the problem you are solving is that it stopped at 2am when the laptop slept. That is an availability problem, and this page is about the machine that fixes it.

## What persistence does to an audit story

One more difference follows from the design and is easy to miss. A product that keeps nothing has an easy answer to what data is on the machine, because the answer is nothing until the sandbox is created and nothing after it is deleted. A product that keeps a disk for months has to answer a harder question, and Cubs' answer is short: the disk is yours, nobody indexes it, and deleting the machine deletes it.

That answer is fine for a person and inadequate for a compliance program. If someone will ask you in a review what happened on a machine six weeks ago and expect a log rather than a shell history, the sealed product with a chained audit trail is what you need, and a kept computer is a gap you would have to fill yourself.

The reverse is also true. If nobody is going to ask, a chained audit log is overhead you are paying for and not reading.

## The one configuration worth knowing about

kosa8 runs on Linux hosts you control, not only in their cloud. That changes the comparison from either-or to both, because the boundary can sit on the same hardware as the machine. You do not have to choose between a persistent environment and an allow-listed network if the sealed runtime runs next to the thing you keep.

Cubs has nothing to offer that configuration beyond being a machine, which is the point. It is the floor of the stack rather than the whole of it.

---

Cubs is the availability answer: one computer, sized once, a flat price per size, reachable from a phone. It has no per-agent boundary, no egress policy and no rewind, and a page that hid that would be selling you the wrong safety property.
