---
title: "Pay for Cubs with $CUBS, 25% off"
description: "Top up Cubs credit with $CUBS and pay 25% less. Every payment goes to a contract with no owner that splits it: 25% burned, 75% to the Cubs wallet."
published: 2026-12-18
order: -1
summary: "$CUBS now pays for Cubs credit, at 25% off. Payments go to a contract with no owner that burns a quarter of every one."
---

You can now top up Cubs credit with $CUBS, and you pay 25% less for it: $20 of credit costs $15 in $CUBS.

## How to pay

1. In the app, open **Credit**, choose an amount and press **Add credit**.
2. Pick **$CUBS**. The screen shows the exact amount to send, with six decimals, and holds that price for 15 minutes.
3. Send that exact amount from your own wallet on Robinhood Chain, in one transfer, to the address shown.
4. Once the transfer is in a block, the credit is on your account. The screen links to the transaction.

The price comes from the main $CUBS pool, taking the lower of the price now and the price an hour ago, so a sudden jump never makes credit cheaper. Up to $100 of credit a day can be paid this way.

## Where the $CUBS goes

Payments go to the Cubs payment contract:

`0x699812Fb26607478B9c1Ee5A765499c44131ee8f`

It has no owner and no admin functions. Anyone can call its `split()`, which sends what it holds on:

- **25% burned**, to the dead address `0x000000000000000000000000000000000000dEaD`, for good.
- **75% to the Cubs wallet**, `0xF8Bcb13186e77d568eE94396767B460b5640e4fd`, the address that deployed $CUBS. It pays for marketing and for the servers your computers run on, and can be sold to cover those costs.

The shares and both addresses are fixed in the contract. Its source matches the deployed code exactly on [Sourcify](https://repo.sourcify.dev/4663/0x699812Fb26607478B9c1Ee5A765499c44131ee8f), and the same file is in our [public repository](https://github.com/use-cubs/cubs-app/blob/main/contracts/src/CubsPaymentSplitter.sol). Before opening payments we sent it 100 $CUBS and called `split()`: 25 went to the dead address and 75 to the Cubs wallet, with nothing left in the contract ([transaction](https://robinhoodchain.blockscout.com/tx/0xc23a112bb9760c2400d5ceaa6e792495fd1f4b1090f8599dd909563e239579ed)).

## Before you send

- Send the exact amount. A different amount, a payment split over two transfers, or a withdrawal from an exchange that takes a fee on the way cannot be matched to your payment.
- Send before the timer runs out.
- $CUBS sent to the contract cannot be returned. If something goes wrong, write to hi@usecubs.com with the transaction link.

The details are in the [docs](/docs/billing/#cubs), and the contract and the live supply are on [usecubs.com/token](/token/).
