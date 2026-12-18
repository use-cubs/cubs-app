---
title: "Six new coding agents, 27 in all"
description: "Antigravity CLI, Auggie, Cline, Kilo CLI, Letta Code and Zero join Agents & Tools. Every agent now installs into your home folder, so it stays after a pause."
published: 2026-12-19
order: -1
summary: "Six more agents install in two clicks on any Cubs computer, and every install now lands in your home folder, so nothing has to be installed again after a pause."
---

Agents & Tools now lists 27 coding agents. Open a computer, choose **Agents & Tools**, find the agent and press **Install**. Cubs runs the vendor's own install command in a terminal on your computer, then starts the agent so you can sign in.

## The six new ones

- **Antigravity CLI** (`agy`), from Google. The Gemini CLI README says free access and Google AI Pro and Ultra plans moved here on June 18, 2026. Sign in with your Google account.
- **Auggie**, from Augment Code. Run `auggie login` and sign in to your Augment account.
- **Cline**, the Cline agent in a terminal. `cline auth` lets you sign in with Cline, with a ChatGPT subscription, or with your own API key.
- **Kilo CLI**, from Kilo Code. Its README says no API key is needed to start: create a Kilo account or connect a provider.
- **Letta Code**, from Letta. On first launch choose to sign in with Letta or to run locally, then `/connect` adds your own model keys.
- **Zero**, an open-source terminal agent under the MIT license. Pick a model and a provider in its picker.

Each command was read from the vendor's own page, and a check runs against those pages so a command that changes is caught.

## Installs now stay after a pause

Pausing a computer keeps your home folder, `/home/ubuntu`. Everything outside it starts fresh when the computer starts again. Two agents, Crush and Gemini CLI, used to install with `sudo npm install -g`, which writes outside the home folder, so they had to be installed again after a pause.

Every npm agent now installs with the vendor's npm line plus `--prefix ~/.local`. The program lands in `~/.local/bin`, needs no `sudo`, and is still there after a pause. The other agents already installed into your home folder.

If you install something yourself, the same rule applies: tools in your home folder stay, and a package installed system-wide with `sudo apt install` has to be installed again after you resume. The [Machine docs](/docs/machine/) spell it out.
