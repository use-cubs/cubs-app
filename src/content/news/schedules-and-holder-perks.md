---
title: "Schedules, holder perks and Store author pages"
description: "Run Claude Code, Codex or a command on your Cubs computer every hour, day or week. Staking $CUBS now raises your limits, and every Store author has a public page."
published: 2026-12-20
order: -9
summary: "Agents that run on a clock, perks for $CUBS holders, and a public page for every Store author."
---

Three updates today: your computer can now run work on a clock, holding $CUBS changes what you get, and the people who publish to the Store get a page of their own.

## Schedules

Open a computer, then Agents & Tools, then Schedules. Pick Claude Code, Codex or a command, write the task, and choose every hour, day or week. At the set time Cubs starts it on your computer in the background, in the folder you chose, and keeps the end of its output. Each run shows whether it finished, its exit code and what it printed. Turn on Email me the output to get it in your inbox.

A morning brief is a good first one: "Check BTC, ETH and SOL, the biggest moves in the last 24 hours and the news behind them, and write a short brief to ~/briefs/today.md." Sign in to the agent in a terminal once before its first run.

A few rules, so nothing surprises you:

- A run happens only while the computer is running. A paused computer skips the run and the list says so. A schedule never starts a paused computer, so it never adds hours you did not choose.
- Agents run with their permission prompts off, because nobody is there to answer them. They run as your user on your computer, like a terminal you left open.
- A run still going after 3 hours is stopped, with everything it started. A schedule waits for its last run to finish before the next one.

The [docs](/docs/recipes/schedule/) have the details.

## Holder perks

Staking $CUBS now sets a holder status. It counts the smallest amount you had staked at any moment in the last 7 days, so a stake counts once it has stayed in a week, and unstaking lowers it right away.

| Status | Needs | Schedules | Author reward |
| --- | --- | --- | --- |
| Everyone | No stake | 3 | $0.50 per new paying runner |
| Holder | 1,000,000 $CUBS staked | 10 | $0.75 |
| Whale | 10,000,000 $CUBS staked | 25 | $1.00 |

Holders and whales also get a badge, shown in the app and on their Store author page. Staking still earns daily credit the same way; the [staking page](/stake/) has both.

## Store author pages

Everyone who publishes to the Store now has a public page: their listed setups, how often those were run, what they earned and how much has been paid out in $CUBS. Open a setup and press the author's name. The setups Cubs makes are on [their own page](/store/by/cubs/).
