/* node cubit/unicode.mjs: writes engine/unicode.h, the letters (with the marks that belong to them), digits and spaces of every
   script, as ranges */
import { writeFileSync } from "node:fs";
import path from "node:path";

const ranges = (re) => {
  const out = [];
  let start = -1;
  for (let c = 0; c <= 0x110000; c++) {
    const yes = c < 0x110000 && !(c >= 0xd800 && c < 0xe000) && re.test(String.fromCodePoint(c));
    if (yes && start < 0) start = c;
    if (!yes && start >= 0) { out.push([start, c - 1]); start = -1; }
  }
  return out;
};
const print = (name, list) => `inline constexpr uint32_t ${name}[][2] = {${list.map(([a, b], i) => `${i % 12 === 0 ? "\n  " : " "}{${a},${b}}`).join(",")}};\n`;
writeFileSync(path.join(import.meta.dirname, "engine", "unicode.h"), `// Letters (with the marks that belong to them), digits and spaces of every script, as ranges of Unicode ${process.versions.unicode}.
// Made by cubit/unicode.mjs.
#pragma once
#include <cstdint>
namespace cubit {
${print("LETTERS", ranges(/[\p{L}\p{M}]/u))}${print("DIGITS", ranges(/\p{N}/u))}${print("SPACES", ranges(/\p{White_Space}/u))}}  // namespace cubit
`);
