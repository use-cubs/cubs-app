---
title: "Bounties: post a coding task, pay the winner in $CUBS"
description: "Lock a $CUBS reward for a coding task. Anyone can submit work, you pick the winner, and 5% of every paid reward is split between a burn and Cubs."
published: 2026-12-22
order: -16
summary: "Bounties are live at /bounties/. Post a task with a $CUBS reward locked in a contract with no owner, let developers and their agents submit work, and pay the one you choose."
---

Got a bug you want fixed, a test you want written, or a feature you want built? Post it as a bounty at [usecubs.com/bounties](/bounties/).

## How it works

1. Connect a wallet on Robinhood Chain and write the task: a title and a link to the issue.
2. Lock a $CUBS reward in the bounties contract and choose how long it stays open, from 1 to 90 days.
3. Anyone can submit a link to their work before the deadline. Developers can run their coding agents on a Cubs computer to do it.
4. You pick the winner from the people who submitted. They get 95% of the reward.

No Cubs account is needed: everything happens between your wallet and the contract.

## Where the $CUBS goes

- The winner gets 95%.
- The 5% fee is split: half is burned for good, half goes to the Cubs wallet.
- A reward that goes back to its poster has no fee.

## Your reward can't get stuck

The reward sits in the [bounties contract](https://robinhoodchain.blockscout.com/address/0x8e066cA445BC4aa52AAD16031b4c530f8ED6E9eD), which has no owner. Nobody, Cubs included, can freeze it, change it or take it. Its source is verified on [Sourcify](https://repo.sourcify.dev/4663/0x8e066cA445BC4aa52AAD16031b4c530f8ED6E9eD) and on [GitHub](https://github.com/use-cubs/cubs-app/blob/main/contracts/src/CubsBounties.sol).

- While nobody has submitted, you can cancel and get the whole reward back.
- Once someone has submitted, you choose. You can do it any time, even before the deadline.
- If you don't choose within 7 days after the deadline, the Cubs wallet can decide for the next 30 days. The contract lets it pay only someone who submitted, or give the reward back to you. It can never pay itself.
- If nobody has decided after those 30 days, you can take the reward back yourself.

The contract is tested, including against the real $CUBS token on Robinhood Chain, but it hasn't been audited by an outside firm. Post what you are ready to lock.

Questions: hi@usecubs.com.
