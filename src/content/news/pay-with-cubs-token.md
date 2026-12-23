---
title: "Coming next: pay for Cubs with $CUBS, at a discount"
description: "Paying for Cubs credit with $CUBS at 25% off, and where every payment goes: 25% burned, 75% to the Cubs wallet for marketing and running Cubs. Now live."
published: 2026-12-17
order: -1
summary: "The plan for paying for Cubs credit with $CUBS at 25% off. It went live on 18 December; this post is the plan as we wrote it."
---

**Update, 18 December:** paying with $CUBS is live. See [Pay for Cubs with $CUBS, 25% off](/news/pay-with-cubs-live/) for how it works now. Two steps went differently from the plan below: the contract source is verified on Sourcify rather than RobinScan, and before it took payments we tested it with 100 real $CUBS instead of an outside review.

This one is a plan, not a release. Paying with $CUBS did not work yet when we wrote it. We are writing it down so you know what is coming and where to look when it ships.

## What we are building

Today you top up Cubs credit with crypto through the Billing page, and your computers use that credit. We are adding $CUBS as another way to top up:

- On the Billing page, choose $CUBS as the payment method.
- The app shows the exact amount of $CUBS to send, worked out from the market price, before you send anything.
- Send it to the Cubs payment contract on Robinhood Chain.
- Once the transfer confirms, your credit goes up, with 25% off for paying in $CUBS: $20 of credit costs $15 in $CUBS.

Credit bought with $CUBS works exactly like any other credit: same computers, same prices per hour, same balance.

## Where the $CUBS goes

Every payment is split by the contract itself:

- **25% is burned.** Sent to the dead address, for good. Every burn is a public transaction, and we will list each one on [usecubs.com/token](/token/).
- **75% goes to the Cubs wallet**, the wallet that deployed $CUBS. It pays for marketing (listings, campaigns, partnerships) and for the servers your computers run on, and can be sold to cover those costs.

The split is written into the contract, so nobody has to do it by hand. This is separate from the creator share of Pons trading fees, which already goes to running and building Cubs. (Update, 23 December: a quarter of that share now goes to holders. See [A quarter of our trading fees goes to holders](/news/trading-fees-for-holders/).)

## The order we will do it in

1. Write the payment contract and test it.
2. Publish its source, verified on RobinScan, and have it reviewed before it holds any tokens.
3. Post the contract address here and on the token page.
4. Open paying with $CUBS on the Billing page.

There is no date yet. It ships when those steps are done, not before.

## Until then

Nothing changes: top up as you do now. When paying with $CUBS goes live, it will be announced here first, in the [RSS feed](/news/rss.xml), and on [@use_cubs](https://x.com/use_cubs).
