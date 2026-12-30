---
title: "Crew: one goal, several agents, one result"
description: "Write one goal. One agent leads and splits it up, up to three others build their parts at the same time, and you get one result that was joined and checked."
published: 2026-12-31
order: -39
summary: "One agent leads and splits your goal, up to three others build their parts at the same time, and you get one checked result. A free AI can lead and help, so you need no account for it."
---

One agent works through a goal from top to bottom, although half of it could have been built at the same time. **Crew** gives the goal to several agents at once: one leads, the others build, and you get one result.

<video controls playsinline preload="metadata" poster="/news/crew.jpg" src="/news/crew.mp4" aria-label="One goal is split into three parts by a lead. Three agents build the sky, the skyline and the trains of a city at night, each on a line of its own, and the lead joins the three lines into one picture"></video>

The film shows a real run. Four free AIs got one goal and a repo with an empty canvas. One of them planned, three built the sky, the skyline and the trains, and about two minutes after the press the city was done: 780 lines of code, with 24 tests that pass. The city in the film is painted by that code.

## How it works

1. Open **Crew** on your computer, write the goal and pick a repo.
2. Choose who leads and who helps: Claude Code, Codex or the free AI, in any mix, with up to three helpers.
3. Press **Start the crew**. You can close the tab.

The lead reads the repo, prepares what the parts have in common, such as names and shapes of data, and gives each helper a part with files of its own. The helpers build at the same time, each in its own copy of the repo. Then the lead joins the parts and makes them work as one.

## Read the plan first

Tick **Show me the plan before they start** to see who gets what. Nobody builds before you press **Start the work**.

## Your check has the last word

Give the crew a command, such as `npm test`. Cubs runs it on the joined result, not on what an agent says about it. When it fails, the lead gets the output and repairs the cause, up to two times. If it still fails, the page tells you so.

What you like goes into your branch as one commit. Nothing is pushed until you push it.

## When someone cannot go on

A helper that reaches its limit does not stop the others: the lead does what is left. If the lead has to stop, or you pause the computer, everything done so far is kept, and **Go on** continues from there.

## No account needed

The free AI can lead and help. On our smallest computer, a crew of three added three commands to a small program, with a test for each, in under two minutes. It is good at small, clear parts, and less so at leading. The companies behind the free models see the code they read, so leave the free AI out of a crew that works on private code.

## Crew or Race?

[Race](/docs/project/#race) gives everyone the same task, and you keep the best answer. Crew gives everyone another part, and you keep them all.

## What it costs

Crew costs nothing extra on any plan. Claude Code and Codex use your own accounts, and a crew uses more of them than one agent would.

How it works is in the [docs](/docs/project/#crew).

Questions: hi@usecubs.com.
