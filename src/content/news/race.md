---
title: "Race: one task, several agents, keep the best"
description: "Give the same task to up to four Claude Code or Codex agents at once. Cubs tests every result, shows them side by side, and brings in the one you choose."
published: 2026-12-26
order: -27
summary: "Give one task to up to four agents at once. Each works in its own copy of your repo, Cubs runs your tests on every result, and you keep the best one with one press."
---

Ask two agents for the same thing and you get two different answers. Sometimes one is wrong. Until now you found that out one agent at a time.

With **Race** they work at the same time. Open your computer, press **Race** in the sidebar, write what you want, and pick up to four agents. You can mix Claude Code and Codex, or give one of them two places with different models.

## What happens then

Every agent gets its own copy of your repo, on its own branch. They cannot get in each other's way, and they do not touch your files. You see what each one is doing as it works: the file it reads, the command it runs, how long it has been busy.

When an agent is done, Cubs runs your check on its result, for example `npm test`. The page then shows, for each agent:

- whether the check passed
- how long it took
- how many files and lines it changed
- what it cost, if the agent reports that
- what it says it did

Open **See changes** to read every line. Press **Use this** on the one you like, and it becomes a commit on your branch. If you changed the same lines in the meantime, Cubs tells you and leaves your repo as it was. Nothing is pushed until you push it.

## You can close the tab

A race runs on your cloud computer, not in your browser. Start one, close the laptop, and get an email or a Telegram message when it is done.

## Good to know

Race costs nothing extra at Cubs. The agents use your own Claude or OpenAI account, so three agents use about three times as much as one. They work without asking for permission, each in its own copy.

The [docs](/docs/project/#race) have the details.
