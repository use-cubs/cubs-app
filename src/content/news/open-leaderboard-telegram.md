---
title: "Open in Cubs, a leaderboard and a Telegram bot"
description: "Open a public repo on a cloud computer from its README, see who stakes, burns and wins the most $CUBS, and start or pause your computers from Telegram."
published: 2026-12-22
order: -18
summary: "Three new features: a README badge that opens a repo on a Cubs computer, a leaderboard read from the chain, and @UseCubs_Bot, which starts and pauses your computers from Telegram."
---

Three new features are live. Here they are in one video.

<video controls playsinline preload="metadata" poster="/news/open-leaderboard-telegram.jpg" src="/news/open-leaderboard-telegram.mp4" aria-label="Open in Cubs, the leaderboard and the Telegram bot shown one after another"></video>

## Open in Cubs

Put a badge in your README, and anyone can open your repo on their own Cubs computer. It works with public repos on GitHub, GitLab, Codeberg and Bitbucket.

The badge leads to a page with the repo and the exact command that clones it. After signing in, you pick a computer and press **Clone repo**. Nothing runs before that. The repo lands in `~/repos`, with a terminal open in it.

Make your badge at [/open/](/open/). Ours is in the README of [use-cubs/cubs-app](https://github.com/use-cubs/cubs-app).

## Leaderboard

[/leaderboard/](/leaderboard/) shows the top 10 wallets on three boards:

- **Stakers:** the $CUBS each wallet has staked right now.
- **Burners:** the $CUBS burned by paying for credit, Turbo and bounties.
- **Bounty hunters:** the $CUBS won in paid bounties, and how many were won.

Every row links to its wallet on the explorer, so anyone can check it.

## Telegram bot

[@UseCubs_Bot](https://t.me/UseCubs_Bot) works with your Cubs account from a chat:

- `/computers` lists your computers, with buttons to start and pause them.
- `/credit` shows your credit.
- `/cubs` shows the $CUBS price, stake and burns, and `/vote` shows open Holder Votes. Both also work in groups.

It also sends you a message when your credit runs low and when a new Holder Vote opens.

To link it, open **Settings → Telegram** in the app and press **Connect Telegram**. The link works once, for 10 minutes. `/unlink` disconnects the chat.

Questions: hi@usecubs.com.
