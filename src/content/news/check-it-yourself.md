---
title: "Check our $CUBS figures yourself"
description: "A new page where your own browser reads the $CUBS supply, burns, buybacks and holder payouts from the chain and compares them with this site. Files also has search."
published: 2026-12-25
order: -25
summary: "Press one button and your browser reads the $CUBS supply, burns, buybacks and holder payouts from the chain, then compares them with ours. Files also has search now."
---

We publish a lot of figures about $CUBS. Until now, checking them meant opening the explorer and adding up transactions by hand.

[usecubs.com/check](/check/) does it for you. Press **Check it now** and your browser reads seven figures from Robinhood Chain and puts them beside the ones on this site:

- the total supply
- everything burned so far
- what payments burned
- what the weekly buyback bought and burned
- the share of each payment that is burned
- the ETH paid to holders
- the share of our trading fees that goes to holders

Each row says **Match**, **Differs** or **Not read**. (Update, 2 January: there is an eighth row, the $CUBS sent to holders. See [Holders now get $CUBS, every 10 hours](/news/holders-get-cubs/).)

## Where the answers come from

Your browser asks the chain's public node, which is not ours. The answers don't pass through our server. It takes a few seconds, and you don't need a wallet or an account.

The check is still a script on our page, so [its code is public](https://github.com/use-cubs/cubs-app/blob/main/src/lib/token/chain-check.ts). Each row also links to the explorer, if you would rather look there.

It can't check everything. Accounts, computers and hours on [Stats](/stats/) come from our own records, and the chain knows nothing about them.

## Search in Files

The Files pane has a magnifier. Type part of a name and it looks in the folder you are in and the folders below it. Press a file to open it, or a folder to go there.

It works on every computer that can show files, so there is nothing to update. It doesn't look inside folders such as `node_modules`, and it stops after 400 folders. To search deeper, open a folder as root first.
