---
title: "Changes, GitHub, Database, Domains, Secrets and Usage"
description: "New pages in the app: review what your agent changed, add Postgres, use your own domain, save API keys once, and set a daily limit. GitHub is next."
published: 2026-12-23
order: -20
summary: "Review what your agent changed, add a Postgres database, use your own domain, save API keys once, and stop spending you did not plan. GitHub is next."
---

Open a computer in the [app](/app/) and look under **Project** in the sidebar. Changes, Database, Domains, Secrets and Usage are there now. GitHub joins them when we switch it on.

<video controls playsinline preload="metadata" poster="/news/project-tools.jpg" src="/news/project-tools.mp4" aria-label="Changes, GitHub, Database, Domains, Secrets and Usage shown one after another"></video>

## Changes

See every file your agent touched, line by line. Tick the ones you want, then commit and push without typing a command. Discard the rest: a copy is kept for a week, in case you change your mind.

## GitHub, next

You will sign in once and choose which repos Cubs may use. They are then listed in the app, one press away from a clone, and Changes can open a pull request for you. Agents can push too, if you let them.

## Database

One press sets up Postgres on your computer, and your programs find it in `DATABASE_URL`. The data is still there after a pause.

## Domains

Show a website that runs on your computer at your own address, with HTTPS. The page gives you the DNS record to copy and tells you when it works.

## Secrets

Save an API key once and find it in the terminals of all your computers. Values are encrypted, and the app never shows them again.

## Usage

Graphs of processor, memory and disk, and what you spent on each of the last 14 days. Two switches keep the bill where you want it:

- **Pause when idle** pauses a computer when nothing has happened on it for 30 minutes to 4 hours.
- **Daily limit** pauses all your computers when the day's spending reaches your amount.

Both are off until you turn them on.

If your computer was made before 19 December, pause it and start it again once. That brings it to the current version, and your files are kept.

These pages cost nothing extra. You pay for the computer, as before. How each one works is in the [docs](/docs/project/).

Questions: hi@usecubs.com.
