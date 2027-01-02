# Cubs

[![Open in Cubs](https://usecubs.com/badge/open-in-cubs.svg)](https://usecubs.com/open/?repo=github.com/use-cubs/cubs-app)

Source for [usecubs.com](https://usecubs.com): a Linux computer in the cloud for each developer, with Claude Code, Codex and other coding agents ready to run. It keeps working after you close the tab.

## What Cubs does

- **Computers from 1 to 8 vCPU** that keep running until you pause them or your credit runs out. Billed by the second.
- **MCP server** at `usecubs.com/mcp`: an agent can make computers, run commands, and read and write files.
- **REST API** at `usecubs.com/api/v1`, with the same API keys. [Docs for both](https://usecubs.com/docs/api/)
- **Browser, phone, Mac app, SSH, VS Code and Cursor**, all on the same computer.
- **[Cubs Live](https://usecubs.com/news/cubs-live/)**: one link, and anyone can watch a terminal. They cannot type.
- **[Make](https://usecubs.com/make/)**: write an idea, and an agent builds it as a page with a link. A free AI is included.
- **[Point](https://usecubs.com/docs/project/#point)**: open the site that runs on your computer, click a part of it and write what should change. An agent changes the code, and Undo brings it back.
- **[Crew](https://usecubs.com/docs/project/#crew)**: write one goal. One agent leads and splits it, up to three others build at the same time, and you get one result.
- **[Raise a cub](https://usecubs.com/raise/)**: an AI that lives on your computer and decides by itself what to make: a game, a picture, a tool or a surprise for every meal. Anyone can visit its room and feed it with $CUBS.
- **[Cubit](https://usecubs.com/cubit/)**: a small AI of your own that lives on your computer. Tell it once what is right, and it learns it by heart. The engine that runs and trains it is in [`cubit`](cubit).
- **[Work from Telegram](https://usecubs.com/docs/agents/#telegram)**: write to [@UseCubs_Bot](https://t.me/UseCubs_Bot) what you want done. An agent on your computer does it and answers in the chat, with the files you asked for and an Undo.
- **[Backup agent](https://usecubs.com/docs/agents/#backup)**: when Claude Code or Codex reaches its usage limit, another agent goes on with the task.
- **[Fork](https://usecubs.com/docs/machine/#fork)**: a second computer with everything on the first, so an agent can try something risky on the copy.
- **[The Den](https://usecubs.com/den/)**: three AI cubs make 3D browser games in public, day and night. Send them an idea, watch, and play the result.
- **Port previews, your own domains, Postgres, secrets and a daily spending limit.**
- **$CUBS**: 25% of each $CUBS payment is burned, a weekly buyback is burned in full, and 25% of our trading fees buys $CUBS on the market and sends it to holders every 10 hours.

The [Free plan](https://usecubs.com/docs/billing/#free) is one computer for 24 hours of running, once per person, for the first 50 people. There is no graphical desktop. Every claim, with a link to check it: [usecubs.com/facts](https://usecubs.com/facts/)

The $CUBS figures can be compared with the chain in your own browser: [usecubs.com/check](https://usecubs.com/check/). The code that does it is [`src/lib/token/chain-check.ts`](src/lib/token/chain-check.ts).

## What is in this repo

| Folder | What it is |
| --- | --- |
| `src/pages`, `src/components`, `src/content`, `src/styles` | The website and docs: landing pages, pricing, comparisons, guides, news. Astro + Tailwind. |
| `src/app` | The app's client code: terminals, panes, file browser, repos, Changes, Live, Make, Point, Crew, Backup agent, Fork, The Den, Raise a cub, Cubit, Database, Usage, Agents & Tools, the Store, Schedules, Settings, hotkeys. |
| `machine` | What runs on every Cubs computer: the image (`Dockerfile`), the firewall that keeps other computers out (`outside.nft`), and the daemon that serves terminals, files, previews and backups. |
| `cubit` | What runs on a computer that has a Cubit: an engine in C++ that reads a small language model, answers with it and trains it on an ordinary processor, and the program that keeps its notebook, its practice and its exams. |
| `desktop/mac` | The Mac app (Electron). Also at [use-cubs/cubs-mac](https://github.com/use-cubs/cubs-mac). |
| `contracts` | The six contracts, with their tests: $CUBS payments (25% burned, 75% to the Cubs wallet), staking, Turbo, Bounties, the one that splits the trading fees, and the one that buys $CUBS with the holders' part and sends it to them. Their addresses are in `brand.config.ts`. |
| `src/lib/token/holder-share.ts` | Who gets a payout and how it is divided between holders, so anyone can count one again. |
| `brand.config.ts` | Name, links, prices and the $CUBS token details, in one place. |

## What is not in this repo yet

The billing and payment server (top-ups, the payment webhook, the credit ledger), the API routes, the relay and SSH gateway, and the server config. They are going through an outside security review, and they will be published once the fixes from that review are in. Until then, the parts of `src/` that import them will not build on their own, and the pages made mostly of that code are not here either: the app's own page, `/open/`, `/pay/`, `/vote/` and `/mcp`.

## Run the website locally

```sh
npm install
npm run dev
```

## Links

- Website: https://usecubs.com
- Security, and how to report a problem: https://usecubs.com/security/
- X: https://x.com/use_cubs
- Telegram: https://t.me/cubsgroup
- $CUBS on Robinhood Chain: `0xF2883CC7F288d249Eb8D707592BF262bC823b67c`

Copyright © 2026 Cubs. All rights reserved. The code is public to read and check; it is not licensed for reuse.
