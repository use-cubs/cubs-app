---
title: "Three more in the Store: n8n, JupyterLab and Uptime Kuma"
description: "Workflow automation, research notebooks with exchange data, and a monitor for your sites and bots, each one click away in the Cubs Store."
published: 2026-12-20
order: -8
summary: "The Store now has six setups. n8n for automations, JupyterLab with ccxt for market research, and Uptime Kuma to watch your sites and bots."
---

The Store started with three trading and agent setups. Three more join today, all tools that make a computer that keeps running more useful.

## n8n

Workflow automation with a visual editor. Connect APIs, schedule jobs and build AI agent flows by dragging nodes together. The setup installs n8n in your home folder and starts its editor on port 5678. Open it from Previews on your computer and make your owner account. Your workflows are kept in `~/.n8n`.

n8n is fair-code under its own Sustainable Use License, which allows using it for your own work.

## JupyterLab

Notebooks for code, data and charts. The setup adds pandas, matplotlib and [ccxt](https://github.com/ccxt/ccxt), which reads prices, candles and order books from most exchanges without an account. A starter notebook in `~/notebooks` plots the last 48 hours of BTC/USD from Kraken.

JupyterLab runs on port 8888 and asks for a token. Yours is printed when it starts and saved in `~/.cubs/jupyter-token`.

## Uptime Kuma

A monitor for websites, APIs, ports and bots. It checks them on a schedule and alerts you on Telegram, Discord, email and many other channels when one goes down. The setup installs version 2.5.13, the newest stable release that runs on the Node.js 22 every Cubs computer has, and starts it on port 3001. Open it from Previews, pick SQLite and make your account.

## Same rules as every setup

Each script is shown in full on its Store page and runs only if its SHA-256 matches what you saw. Everything installs in your home folder, so it is still there after a pause. A setup runs while the computer runs: after a pause, start it again with the command its script prints.

Before each one was listed, we ran it on a real Cubs computer: installed it, checked it was working, paused the computer, started it again and checked it still was.

[Open the Store](/store/)
