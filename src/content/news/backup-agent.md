---
title: "Backup agent: when one reaches its limit, the next goes on"
description: "When Claude Code or Codex reaches its usage limit, another agent goes on with the same task in the same folder. The first one hears what was done."
published: 2026-12-30
order: -35
summary: "When Claude Code or Codex reaches its usage limit, another agent goes on with the same task. When the first one is back, it hears what was done."
---

You give your agent a long task and go to bed. An hour later it reaches its usage limit, and the task waits until the limit resets. With **Backup agent** on, another agent goes on.

<video controls playsinline preload="metadata" poster="/news/backup-agent.jpg" src="/news/backup-agent.mp4" aria-label="Claude Code reaching its usage limit on a Cubs computer, Codex finishing the task in its place, and Claude Code hearing what was done"></video>

Both agents and every screen in the video are real. The limit and the answers were prepared for the recording.

## How to switch it on

1. Open **Backup agent** on your computer, below **Agents & Tools**, and switch it on.
2. Choose who may take over: Claude Code, Codex, or the free AI. The first two use your own accounts, so sign in to both.
3. Work in a terminal as always. When one agent reaches its limit, the next one starts in the same folder, also while your laptop is closed.

## The next one knows what you asked

The backup reads your messages, the last thing the first agent said, its to-do list, the commands it ran and the files it changed. Then it looks at the folder as it is and does what is left.

**What it was told** shows you the whole text. Keys and saved secrets that Cubs recognizes are left out. The text goes to the company behind the agent that takes over, so allow only agents you would give it to yourself.

## It never gets more freedom

If your agent asks before it acts, the backup may change files in the project folder and nothing else, and it says what is left for you to do. If your agent was only planning, the backup changes nothing.

## The first one hears what was done

As soon as the first agent goes on, it is told what the backup did and which files changed. If the backup is still at work, the first agent waits for it.

## Good to know

- It is off until you switch it on, for each computer.
- It covers the Claude Code and Codex conversations in your terminals. Races, schedules and scripts are not handed over.
- A Codex conversation from before you switched it on cannot call for a backup. Type `/new` there to begin one that can.
- **Hand over** passes a conversation on without waiting for a limit.
- With agent messages on, the Telegram bot tells you who reached a limit and who goes on.

Backup agent costs nothing extra on any plan. How it works is in the [docs](/docs/agents/#backup).

Questions: hi@usecubs.com.
