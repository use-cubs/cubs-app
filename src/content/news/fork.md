---
title: "Fork: copy a computer with everything on it"
description: "One press makes a second computer with everything on the first one's disk. Let an agent try something risky there, and keep the one you like."
published: 2026-12-30
order: -38
summary: "One press makes a second computer with everything on the first one's disk. Let an agent try something risky on the copy, and keep the one you like."
---

Some changes are hard to take back: a database migration, a large upgrade, an agent that wants to rewrite half the project. **Fork** makes a second computer with everything on the first one's disk. Let the agent try it there.

<video controls playsinline preload="metadata" poster="/news/fork.jpg" src="/news/fork.mp4" aria-label="A computer called shop being copied with one press, then a table being dropped on the copy while the same table still has its 1204 rows on the first computer"></video>

The film shows a real run. The page counted the seconds in it, and the two computers gave the answers in the terminals.

## How to fork

1. Open your computer and choose **Fork**, below **Backup agent**.
2. Keep the name that is filled in, or type your own, and press **Fork this computer**.
3. Open the copy. It is usually ready in about a minute, and you can go on working on the first one meanwhile.

A paused computer can be forked too, and so can a copy.

## What comes along

Everything in the home folder is on the copy: projects with the changes you have not committed, tools and settings, agents with their sign-ins and conversations, and the database with its rows. Your secrets, the auto-pause setting and the SSH keys you added go along as well.

## What stays behind

Open terminals and running programs stay with the first computer. So do schedules, domains, live links, Turbo and a monthly plan. Agents on the copy may not push to GitHub until you allow it there.

## Neither sees the other

Drop a table on the copy, and it is still there on the first. When you know which of the two you want, delete the other.

## For agents too

An agent can make the copy itself before it does something risky, through the [MCP server or the API](/docs/api/).

## What it costs

Copying is free. The copy is a computer like any other: the same price as the one it came from, by the second, and it counts as one of your computers.

## Also new

- The name of a computer you deleted can be used again. Until today that ended in an error.
- Starting a new computer now waits longer for it. Until today it could give up after about 20 seconds.
- The API docs now say that a new computer is paused until you start it, which is what it does.

How it works is in the [docs](/docs/machine/#fork).

Questions: hi@usecubs.com.
