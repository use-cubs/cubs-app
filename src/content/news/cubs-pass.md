---
title: "Cubs Pass: more computers for $CUBS stakers"
description: "Staking $CUBS now raises how many computers your account can hold: 6 for Holders, 10 for Whales. Your pass is in Settings."
published: 2026-12-22
order: -13
summary: "Cubs Pass turns your $CUBS stake into account perks. Holders can run up to 6 computers and Whales up to 10, on top of the existing schedule and Store perks."
---

Your $CUBS stake now sets your **Cubs Pass**, and the pass decides how many computers your account can hold.

| Pass | Staked | Computers | Schedules | Store author reward |
|---|---|---|---|---|
| Everyone | No stake | Up to 4 | 3 | $0.50 |
| Holder | 1,000,000 $CUBS | Up to 6 | 10 | $0.75 |
| Whale | 10,000,000 $CUBS | Up to 10 | 25 | $1.00 |

## Where to see it

Open **Settings → Cubs Pass** in the app. It shows your pass, how much $CUBS is counted, and how far you are from the next one. The sidebar now shows your own limit, for example `3 / 6`.

The API reports it too: `GET /api/v1/account` returns `maxComputers`.

## How it's counted

- Your pass uses the smallest amount you had staked at any moment in the last 7 days. A new stake counts once it has stayed for 7 days, so a quick stake and unstake can't buy a pass.
- Unstaking lowers your pass right away.
- Dropping to a lower pass never deletes a computer. You just can't create new ones until you're back under the limit.
- Computers are billed the same for everyone. The pass changes how many you can have, not what they cost.

Stake on the [$CUBS staking page](/stake/#pass). Questions: hi@usecubs.com.
