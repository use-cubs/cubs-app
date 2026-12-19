---
title: "A browser and Foundry for your agents"
description: "Agents & Tools now installs agent-browser, a headless browser your agent drives, and Foundry for smart contracts, each with one click."
published: 2026-12-19
order: -4
summary: "Two new one-click installs: agent-browser lets your agent open pages, click, fill forms and take screenshots, and Foundry brings forge, cast, anvil and chisel for Solidity."
---

Agents & Tools has two new rows. They are tools for your agents rather than agents, and neither needs an account, so **Install** goes straight to the terminal.

<video controls playsinline preload="metadata" poster="/news/browser-and-foundry.jpg" src="/news/browser-and-foundry.mp4" aria-label="Installing agent-browser and Foundry on a Cubs computer, then an agent using the browser and Foundry deploying a contract to a local chain"></video>

**agent-browser** is a headless browser your agent drives from the terminal. It opens pages, clicks, fills forms, reads text and takes screenshots. Install puts it in your home folder and downloads Chrome for it once, about 400 MB. Then ask your agent to use it; `agent-browser skills get core` shows it how. It's handy for testing the site you're building, checking a page after a deploy, or a chore on a site with no API.

**Foundry** is the standard toolkit for Solidity smart contracts. `forge` builds and tests, `cast` talks to a chain, `anvil` runs a local chain and `chisel` is a Solidity shell. Write a contract with your agent, test it on a local chain and deploy it, all on the same computer. Run `foundryup` again later to update.

Both live in your home folder, so they are still there after a pause.

**On a computer made before 19 December:** new computers come ready for both. On an older one, run `agent-browser install --with-deps` after each start, and add Foundry to your path once with `echo 'export PATH="$PATH:$HOME/.foundry/bin"' >> ~/.bashrc`. The [Agents docs](/docs/agents/#browser-onchain) have the details.
