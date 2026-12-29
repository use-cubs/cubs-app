/**
 * Pages shown on /make/, each exactly as Make delivered it from the idea next to it: public/make/<id>.txt, with its picture beside it.
 * They are text files on purpose. Like every made page they only run inside the locked frame (src/app/made-frame.ts).
 */
export const MAKE_SHOWN: readonly { id: string; title: string; idea: string; by: string; madeMs: number }[] = [
  { id: "ice-hop", title: "Pip's Ice Hop", idea: "A game with one button where a bear cub hops across drifting ice floes to reach its mother. The floes get smaller and faster. Night sky, falling snow, soft blues, and a little tune when it lands.", by: "Muse Ember 1.1", madeMs: 58_514 },
  { id: "paper-plane", title: "Paper Plane at Dusk", idea: "A game where you fly a paper plane through a city at dusk, dodging washing lines and collecting stars", by: "Muse Ember 1.1", madeMs: 81_434 },
  { id: "lantern", title: "Lantern Café", idea: "A page for a small café called Lantern: the menu with prices, opening hours that show whether it is open right now, and how to find it. Warm paper colours, big serif headings, hand-drawn line pictures.", by: "Muse Ember 1.1", madeMs: 34_542 },
];
