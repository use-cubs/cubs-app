---
title: "Stake $CUBS, get credit every day"
description: "Stake $CUBS on usecubs.com/stake and share $5.00 of Cubs credit every day. Unstake whenever you want, from a contract nobody owns."
published: 2026-12-19
order: -2
summary: "Staking is live. Every day, $5.00 of Cubs credit is split between everyone who stakes $CUBS, by size. There is no lock: unstake whenever you want."
---

Staking is live at [usecubs.com/stake](/stake/). Stake $CUBS and get a share of the Cubs credit paid out every day. Credit runs your computers and coding agents, the same as credit you top up.

## How it works

1. Open [Stake](/stake/), sign in to Cubs and connect the wallet that holds your $CUBS.
2. Stake any amount. Your wallet asks twice the first time: once to allow the contract to take that amount, once to stake it. The stake is linked to the account you are signed in to.
3. Each day, $5.00 of credit is split between staked wallets by size, and lands in your account a few minutes after 00:00 UTC.

## The rules

- **No lock.** Unstake whenever you want, straight back to your wallet. Cubs takes no fee; you pay only the network's gas.
- **A day counts when your stake was in for all of it.** A stake made today counts from tomorrow. If you unstake during a day, that day counts only what stayed in the whole time. Staking for an hour to collect a day's credit earns nothing.
- **The pool is fixed, not per wallet.** $5.00 a day is shared by everyone. The more people stake, the smaller each share. The reward does not follow the token's price, so it never promises more than Cubs can pay.
- **The reward is Cubs credit.** It is not $CUBS and not cash.
- **If the pool changes, it is announced here first.**

## The contract

The staking contract is [`0x3dd9A43a11f302AaaDc1b0E88bfEA82692d0db2d`](https://robinhoodchain.blockscout.com/address/0x3dd9A43a11f302AaaDc1b0E88bfEA82692d0db2d) on Robinhood Chain, with its source verified on Sourcify.

It has no owner and no admin. It holds the tokens people stake, gives each wallet back only its own stake, and cannot be paused, upgraded or emptied by anyone, Cubs included. Its whole job is three functions: `stake`, `unstake` and `link`.

Stake only with the Stake button. $CUBS sent straight to the contract address is not a stake: it earns nothing, and because nobody controls the contract, it can never be taken out.

Before it went live it was tested with random sequences of stakes and unstakes across many wallets, checking every time that the contract can pay everyone back in full, and once against a copy of the live chain with the real $CUBS token. It has not been audited by an outside firm. Stake what you are comfortable with.

## Where it fits

Staking joins the other ways $CUBS ties back to Cubs: paying for credit in $CUBS burns 25% of it, and referrals pay in credit. The weekly buyback, with a share of credit paid in other coins, starts once its wallet is funded. All of it is on the [$CUBS page](/token/).
