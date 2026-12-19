---
title: "Stake $CUBS, get credit every day"
description: "Stake $CUBS on usecubs.com/stake and earn 15% a year in Cubs credit, paid every day. Unstake whenever you want, from a contract nobody owns."
published: 2026-12-19
order: -2
summary: "Staking is live. Every account that stakes $CUBS earns 15% a year on what its stake is worth, paid in Cubs credit every day. There is no lock: unstake whenever you want."
---

Staking is live at [usecubs.com/stake](/stake/). Stake $CUBS and earn Cubs credit every day. Credit runs your computers and coding agents, the same as credit you top up.

**Changed on 19 December, before the first day was paid:** staking opened with $5.00 of credit a day shared between everyone. That is replaced by a reward of your own, 15% a year on what your stake is worth, which does not shrink as more people stake. Nothing had been paid under the old rule.

## How it works

1. Open [Stake](/stake/), sign in to Cubs and connect the wallet that holds your $CUBS.
2. Stake any amount. Your wallet asks twice the first time: once to allow the contract to take that amount, once to stake it. The stake is linked to the account you are signed in to.
3. Each day you earn 15% a year on what your stake is worth. The credit lands in your account a few minutes after 00:00 UTC.

## The rules

- **No lock.** Unstake whenever you want, straight back to your wallet. Cubs takes no fee; you pay only the network's gas.
- **A day counts when your stake was in for all of it.** A stake made today counts from tomorrow. If you unstake during a day, that day counts only what stayed in the whole time. Staking for an hour to collect a day's credit earns nothing.
- **Your reward is your own.** 15% a year of what your stake is worth in US dollars, paid daily. It does not shrink when more people stake. A stake worth $1,000 earns about $0.41 of credit a day.
- **One price for each day.** The worth uses the $CUBS price Cubs records for that day, so a short spike up or down changes nothing.
- **From 100,000 $CUBS, up to $10,000.** A stake under 100,000 $CUBS earns nothing. Above $10,000 of value per account, it counts as $10,000, which is about $4.11 of credit a day. Both limits count all of an account's wallets together, so splitting a stake across wallets earns nothing extra.
- **The reward is Cubs credit.** It is not $CUBS and not cash.
- **If the rate changes, it is announced here first.**

## The contract

The staking contract is [`0x3dd9A43a11f302AaaDc1b0E88bfEA82692d0db2d`](https://robinhoodchain.blockscout.com/address/0x3dd9A43a11f302AaaDc1b0E88bfEA82692d0db2d) on Robinhood Chain, with its source verified on Sourcify.

It has no owner and no admin. It holds the tokens people stake, gives each wallet back only its own stake, and cannot be paused, upgraded or emptied by anyone, Cubs included. Its whole job is three functions: `stake`, `unstake` and `link`.

Stake only with the Stake button. $CUBS sent straight to the contract address is not a stake: it earns nothing, and because nobody controls the contract, it can never be taken out.

Before it went live it was tested with random sequences of stakes and unstakes across many wallets, checking every time that the contract can pay everyone back in full, and once against a copy of the live chain with the real $CUBS token. It has not been audited by an outside firm. Stake what you are comfortable with.

## Where it fits

Staking joins the other ways $CUBS ties back to Cubs: paying for credit in $CUBS burns 25% of it, and referrals pay in credit. The weekly buyback, with a share of credit paid in other coins, starts once its wallet is funded. All of it is on the [$CUBS page](/token/).
