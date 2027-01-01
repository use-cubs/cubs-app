---
title: "How $CUBS fits in: burns, a buyback and referrals"
description: "Paying with $CUBS burns 25%. Every week, 10% of credit sold in other coins buys $CUBS back and burns it. Referrals earn 10% of what the accounts you bring pay, as credit."
published: 2026-12-18
order: -3
summary: "Three ways the product and the token are tied together, each one you can check: the burn tracker, a weekly buyback, and referrals paid in credit."
---

People asked how $CUBS connects to the product. Here is the whole loop, with what is live today and what starts next.

## 1. Credit runs your agents

Every Cubs computer runs on prepaid credit, billed by the second. That is the only thing customers buy, and everything below is tied to it.

## 2. Paying with $CUBS burns 25%

Credit paid in $CUBS costs 25% less. The $CUBS goes to the payment contract, which has no owner and splits every payment: 25% to the dead address, 75% to the Cubs wallet. Once a day our server calls `split()` if the contract holds anything; anyone can call it sooner.

The [$CUBS page](/token/) now shows what the contract has received, burned and passed on, read from the chain, with a link to every split. The 25 $CUBS burned so far came from our own launch test of 100 $CUBS, and it is labelled as that.

## 3. A weekly buyback, all of it burned

Every week, 10% of what customers pay for credit in other coins (USDC, USDT, ETH, SOL and the rest) buys $CUBS on the market, and all of it goes to the dead address. Payments in $CUBS are left out, because they burn 25% already.

The buys come from one public wallet. We publish its address on the $CUBS page before the first one, and from then on the page lists what it bought and burned, read from the chain like everything else there. We will not lower the 10% without saying so here first.

The buyback wallet is live. Once a day our server swaps the ETH we send it for $CUBS on the market and sends all of it to the dead address. Wallet: `0xf30c34A402b67df7F40cF18f9A4Db7005b526D88`

## 4. Referrals pay in credit

In the app, **Credit** now has an **Invite and earn** box with your own link. When someone makes an account from it, you get 10% of every top-up they pay, as Cubs credit, a minute or so after their payment lands.

- The link counts for 30 days in the browser it is opened in, and only for an account made from it. An existing account cannot be attached later.
- Credit you are given, such as a referral reward, earns nothing for anyone. Only paid top-ups do.
- It goes one level: if the person you brought brings someone else, the reward is theirs, not yours.

## What this is not

None of this is a promise about the price of $CUBS, and none of it pays out money or tokens to holders. It is a set of rules about where payments go, and every part of it is on the chain or in your account, where you can check it.

**Update, 23 December:** one thing now does pay out to holders, in ETH. See [A quarter of our trading fees goes to holders](/news/trading-fees-for-holders/). Since 2 January it pays out in $CUBS: [Holders now get $CUBS, every 10 hours](/news/holders-get-cubs/).
