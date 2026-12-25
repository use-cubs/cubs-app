---
title: "Pick the colors of your workspace"
description: "Eight sets of colors for the Cubs app and its terminals, from Honey to Phosphor. Terminal text also fits its window again."
published: 2026-12-25
order: -26
summary: "The app and its terminals now come in eight sets of colors. Pick one in Settings and everything changes at once, open terminals included."
---

Until now the app came in dark grey, or light if you prefer. Now there are eight sets of colors to choose from.

Open **Settings**, then **Appearance**, and pick one under **Colors**:

- **Cubs**, the grey you know
- **Honey**, dark brown with gold
- **Polar**, dark sea blue with ice blue
- **Forest**, dark green
- **Berry**, plum with pink
- **Ember**, dark red-brown with orange
- **Midnight**, navy with violet
- **Phosphor**, green on black, like an old terminal

The whole app changes as you click. So do the terminals you have open: nothing restarts, and programs keep running.

Each set also has its own colors for what programs print in a terminal, such as the red and green in a `git diff`. We measured the text in every set against its background, so it stays easy to read.

Your choice is kept in the browser you made it in. With the light theme the app stays light and only the terminals change.

## Terminal text fits again

While building this we found a fault. Terminals measured their letters before the font had loaded, so bold text was drawn too wide and the end of a long line could be cut off. It was easiest to see on a phone. Terminals now wait for the font, and long lines fit.
