---
title: "The Cubs Store, and agents that pay with $CUBS"
description: "One-click trading bots and AI agents in the new Store, $CUBS rewards for people who publish setups, and an API and MCP flow that lets an agent add its own credit in $CUBS."
published: 2026-12-20
order: -7
summary: "The Store puts Freqtrade, OctoBot and ElizaOS on your computer in one click. Anyone can publish a setup and earn $CUBS when paying users run it, and agents can now top up their own credit in $CUBS."
---

Three things shipped today, and $CUBS is part of all of them.

## The Store

The [Store](/store/) is a shelf of setups that install and start something on your Cubs computer in one click. It opens with three:

- **Freqtrade**, the open-source trading bot. It starts in paper trading on Kraken with a starter strategy, so nothing trades real money until you change the config.
- **OctoBot**, a trading bot with a web dashboard. Open it from Previews on port 5001.
- **ElizaOS**, the framework for AI agents that chat, post and act on-chain. It makes a new agent project in `~/my-agent`; add a model key and start it.

A Cubs computer keeps running after you close the tab, so a bot keeps working while you sleep. Pause the computer and the bot stops; its files and settings stay for next time.

In the app, open the Store tab, pick a setup and press Run. The app types one line into a terminal on your computer, and you watch it install. The line downloads the script, checks its SHA-256 against the one on the Store page and only then runs it. If the script changed after we read it, it does not run. Every script is on its setup's page in full, so you can read what it does before you run it.

## Publish a setup, earn $CUBS

Anyone with a Cubs account can publish a setup from the Store tab: a name, a short description, the script, and a Robinhood Chain wallet for rewards.

We read every script before it is listed, and an edit sends it back to be read again. Each time a paying Cubs user runs your setup for the first time, you earn **$0.50, paid in $CUBS** to your wallet. Running your own setup earns nothing, an account counts once per setup, and an author earns up to $25 a week. Your setups, their runs and every payout, with its transaction, are under My setups in the Store tab.

## Agents that pay for themselves

The [API and MCP server](/docs/api/) can now add credit with $CUBS, at the same 25% off as the app. An agent with a wallet opens a top-up, sends the exact amount of $CUBS it is given on Robinhood Chain, and checks back until the credit lands. Credit is added only when we read that exact transfer to the payment contract on the chain. A pasted transaction hash is never accepted.

```
POST /api/v1/topups      {"creditUsd": 20}
GET  /api/v1/topups/{id}
```

Over MCP these are `top_up_with_cubs` and `get_top_up`, next to `list_store_setups` and `run_store_setup`. So you can tell Claude Code: "run Freqtrade on my trading-box computer, and if my credit is under $5, add $20 with $CUBS." Credit from $CUBS is capped at $100 a day per account.

The details are in the docs: [Store setups](/docs/api/#store) and [Add credit with $CUBS](/docs/api/#topups).
