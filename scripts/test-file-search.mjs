#!/usr/bin/env node
/** Search in the Files pane (src/app/file-search.ts): what is found, in what order, and where it stops. */
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "..");
const { rankOf, sortHits, searchTree, searchLine, SEARCH_FOLDERS, SEARCH_AT_ONCE, SEARCH_HITS } = await import(pathToFileURL(path.join(ROOT, "src", "app", "file-search.ts")).href);

let pass = 0;
let fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) pass += 1;
  else {
    fail += 1;
    console.log(`[FAIL] ${name}${detail ? ` — ${detail}` : ""}`);
  }
};
const file = (name) => ({ name, kind: "file", size: 1, modified: 0 });
const dir = (name) => ({ name, kind: "dir", size: null, modified: 0 });
const home = {
  "": [dir("proj"), dir("node_modules"), dir(".config"), file("README.md"), file("notes on price.txt"), { name: "price-link", kind: "link", size: null, modified: 0 }],
  proj: [dir("src"), file("price.ts"), file("readme.md")],
  "proj/src": [file("PricePage.tsx"), dir("deep")],
  "proj/src/deep": [file("price.ts")],
  node_modules: [file("price.js")],
  ".config": [file("price.json")],
};
const asked = [];
const go = (query, extra = {}) => {
  asked.length = 0;
  return searchTree({ root: "", query, hidden: false, cancelled: () => false, list: async (p) => (asked.push(p), home[p] ? { entries: home[p], truncated: false } : null), ...extra });
};
const paths = (end, query) => sortHits(end.hits, query).map((h) => h.path).join();

check("case does not matter", rankOf("a/README.md", "readme") === 1 && rankOf("a/README.md", "readme.md") === 0);
check("every word must be in the name, in any order", rankOf("x/price-page.ts", "page price") === 2 && rankOf("x/price-page.ts", "price footer") === null);
check("the folder is not the name", rankOf("price/a.ts", "price") === null);
check("a slash looks in the whole path", rankOf("src/price/a.ts", "price/a") !== null && rankOf("src/price/a.ts", "price/b") === null);
check("no words find nothing", rankOf("a", "  ") === null);

{
  const end = await go("price.ts");
  check("a file is found in every folder below, nearest first", paths(end, "price.ts") === "proj/price.ts,proj/src/deep/price.ts", paths(end, "price.ts"));
  check("node_modules is not looked inside", !asked.includes("node_modules"));
  check("hidden folders are left alone while they are hidden", !asked.includes(".config"));
  const all = await go("price", { hidden: true });
  check("and looked in when they are shown", all.hits.some((h) => h.path === ".config/price.json"));
  check("a link is found but not followed", all.hits.some((h) => h.path === "price-link") && !asked.includes("price-link"));
  check("node_modules itself can be found", (await go("node_mod")).hits.length === 1);
  check("a search that starts in node_modules looks there", (await go("price", { root: "node_modules" })).hits[0]?.path === "node_modules/price.js");
  check("it says how much it looked at", searchLine(end, "price.ts") === "2 found in 4 folders.", searchLine(end, "price.ts"));
  check("and when there is nothing", searchLine(await go("zzz"), "zzz") === 'Nothing named "zzz" in 4 folders.');
}
{
  const wide = Array.from({ length: SEARCH_FOLDERS * 2 }, (_, i) => dir(`d${i}`));
  let reads = 0;
  let open = 0;
  let most = 0;
  const end = await go("nothing", { list: async (p) => { reads += 1; open += 1; most = Math.max(most, open); await null; open -= 1; return { entries: p === "" ? wide : [], truncated: false }; } });
  check("it stops at the folder limit and says so", reads === SEARCH_FOLDERS && end.folders === SEARCH_FOLDERS && end.limit === "folders" && /more folders/.test(searchLine(end, "nothing")), `${reads} ${end.limit}`);
  check("no more than a few folders are asked for at once", most <= SEARCH_AT_ONCE, String(most));
  const many = await go("f", { list: async () => ({ entries: Array.from({ length: 900 }, (_, i) => file(`f${i}`)), truncated: true }) });
  check("it stops at the result limit", many.hits.length === SEARCH_HITS && many.limit === "hits" && /first 200/.test(searchLine(many, "f")));
  const long = await go("f1", { list: async () => ({ entries: [file("f1")], truncated: true }) });
  check("a folder too long to list whole is said", long.limit === "long" && /only in part/.test(searchLine(long, "f1")));
}
{
  const hurt = await go("price.ts", { list: async (p) => (p === "proj/src" ? null : { entries: home[p] ?? [], truncated: false }) });
  check("one closed folder is passed over and said", hurt.unread === 1 && hurt.hits.length === 1 && /1 could not be read/.test(searchLine(hurt, "price.ts")));
  let n = 0;
  const off = await go("price", { list: async (p) => (++n > 1 ? "Resume the computer to browse its files." : { entries: home[p], truncated: false }) });
  check("a computer that went away ends the search with its reason", off.stopped !== null && /stopped early: Resume the computer/.test(searchLine(off, "price")));
  let stop = false;
  let late = 0;
  await go("price", { cancelled: () => stop, list: async (p) => { late += 1; stop = true; return { entries: home[p], truncated: false }; } });
  check("typing something else ends the old search at once", late === 1);
}

console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
