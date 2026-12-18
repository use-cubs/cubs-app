/**
 * Colours for the file pane, from a small tokenizer of our own: no library, no network, nothing run.
 *
 * It does not parse a language. It walks the text once and sorts it into six kinds (comment, string, number, keyword,
 * literal such as true or null, and markup tag) using a short table per language. That is enough to read code by, and it
 * can never fail the page: any text in, the same text out. The tokens, joined, are always exactly the input, which a test
 * checks on every language. A language it does not know gets no colours, only the plain text it had before.
 *
 * The result is plain data; the page makes a `<span>` per token with `textContent`, so a file's text is never markup.
 */

export type Kind = "plain" | "comment" | "string" | "number" | "keyword" | "literal" | "tag";
export interface Token {
  kind: Kind;
  text: string;
}

interface Lang {
  /** Line comment starts. A `#` counts only at the start of a line or after a space, so `$#` and `a#b` are left alone. */
  line?: readonly string[];
  block?: readonly [string, string];
  /** Characters that open a string that ends on the same line; a backslash skips the next character. */
  quotes?: string;
  /** Characters whose string may run across lines (a template string, a Python or Go raw string). */
  multi?: string;
  /** Python and friends: three quotes in a row open a string that runs across lines. */
  triple?: boolean;
  keywords?: ReadonlySet<string>;
  literals?: ReadonlySet<string>;
  /** Keywords match without regard to case (SQL). */
  ci?: boolean;
  numbers?: boolean;
  /** HTML-like: `<name` and `>` are tags and strings count only inside a tag. */
  markup?: boolean;
  /** Markdown: a heading line is a keyword; backtick spans are strings. */
  markdown?: boolean;
}

const words = (text: string): ReadonlySet<string> => new Set(text.split(/\s+/).filter(Boolean));

const JS_KEYWORDS = words(
  "abstract as async await break case catch class const continue debugger declare default delete do else enum export extends finally for from function get if implements import in instanceof interface is keyof let namespace new of override private protected public readonly return satisfies set static super switch this throw try type typeof var void while with yield",
);
const COMMON_LITERALS = words("true false null undefined nil None True False NaN Infinity");

const LANGS: Record<string, Lang> = {
  js: { line: ["//"], block: ["/*", "*/"], quotes: "'\"", multi: "`", keywords: JS_KEYWORDS, literals: COMMON_LITERALS, numbers: true },
  json: { quotes: '"', literals: words("true false null"), numbers: true },
  py: {
    line: ["#"],
    quotes: "'\"",
    triple: true,
    keywords: words("and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case"),
    literals: words("True False None"),
    numbers: true,
  },
  sh: {
    line: ["#"],
    quotes: "'\"",
    keywords: words("if then else elif fi for while until do done case esac in function select return exit export local readonly source alias unset set cd echo"),
    literals: words("true false"),
    numbers: false,
  },
  css: { block: ["/*", "*/"], quotes: "'\"", keywords: words("@media @import @font-face @keyframes @supports @layer @theme @tailwind @apply"), numbers: true },
  html: { block: ["<!--", "-->"], quotes: "'\"", markup: true },
  md: { quotes: "`", markdown: true },
  yaml: { line: ["#"], quotes: "'\"", literals: words("true false null yes no on off True False"), numbers: true },
  toml: { line: ["#"], quotes: "'\"", literals: words("true false"), numbers: true },
  go: {
    line: ["//"],
    block: ["/*", "*/"],
    quotes: "'\"",
    multi: "`",
    keywords: words("break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var"),
    literals: words("true false nil iota"),
    numbers: true,
  },
  rs: {
    line: ["//"],
    block: ["/*", "*/"],
    quotes: '"',
    keywords: words("as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait type unsafe use where while"),
    literals: words("true false None Some Ok Err"),
    numbers: true,
  },
  c: {
    line: ["//"],
    block: ["/*", "*/"],
    quotes: "'\"",
    keywords: words("auto break case catch char class const constexpr continue default delete do double else enum explicit extern float for friend goto if inline int long namespace new operator private protected public register return short signed sizeof static struct switch template this throw try typedef typename union unsigned using virtual void volatile while #include #define #ifdef #ifndef #endif #if #else #pragma"),
    literals: words("true false NULL nullptr"),
    numbers: true,
  },
  java: {
    line: ["//"],
    block: ["/*", "*/"],
    quotes: "'\"",
    keywords: words("abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long native new package private protected public return short static super switch synchronized this throw throws try void volatile while var record"),
    literals: words("true false null"),
    numbers: true,
  },
  rb: {
    line: ["#"],
    quotes: "'\"",
    keywords: words("alias and begin break case class def defined do else elsif end ensure for if in module next not or redo rescue retry return self super then undef unless until when while yield require require_relative attr_accessor"),
    literals: words("true false nil"),
    numbers: true,
  },
  php: {
    line: ["//", "#"],
    block: ["/*", "*/"],
    quotes: "'\"",
    keywords: words("abstract and array as break case catch class const continue default do echo else elseif empty extends final finally fn for foreach function global if implements include interface isset namespace new or print private protected public require return static switch throw trait try use var while yield"),
    literals: words("true false null TRUE FALSE NULL"),
    numbers: true,
  },
  sql: {
    line: ["--"],
    block: ["/*", "*/"],
    quotes: "'\"",
    ci: true,
    keywords: words("select from where and or not insert into values update set delete create table alter drop index join left right inner outer on as group by order having limit offset union all distinct primary key foreign references default null is in like between exists case when then else end begin commit rollback"),
    literals: words("true false null"),
    numbers: true,
  },
};

const BY_EXTENSION: Record<string, keyof typeof LANGS> = {
  js: "js", mjs: "js", cjs: "js", jsx: "js", ts: "js", mts: "js", cts: "js", tsx: "js", vue: "html", svelte: "html",
  json: "json", jsonc: "json", json5: "json", map: "json", lock: "json",
  py: "py", pyw: "py",
  sh: "sh", bash: "sh", zsh: "sh", fish: "sh", env: "sh",
  css: "css", scss: "css", less: "css",
  html: "html", htm: "html", astro: "html", xml: "html", svg: "html", xhtml: "html",
  md: "md", markdown: "md", mdx: "md",
  yml: "yaml", yaml: "yaml", toml: "toml", ini: "toml", conf: "toml", cfg: "toml",
  go: "go", rs: "rs",
  c: "c", h: "c", cc: "c", cpp: "c", cxx: "c", hpp: "c", hh: "c",
  java: "java", kt: "java", kts: "java", cs: "java", swift: "java", dart: "java", scala: "java",
  rb: "rb", php: "php", sql: "sql",
};

const BY_NAME: Record<string, keyof typeof LANGS> = {
  ".bashrc": "sh", ".zshrc": "sh", ".profile": "sh", ".bash_profile": "sh", ".zprofile": "sh", ".env": "sh",
  ".gitconfig": "toml", ".editorconfig": "toml", ".gitignore": "sh", ".npmrc": "sh", ".dockerignore": "sh",
  dockerfile: "sh", makefile: "sh", gemfile: "rb", rakefile: "rb",
};

/** Which language a file's name stands for, or null when there is no table for it. */
export function langFor(fileName: string): string | null {
  const lower = fileName.toLowerCase();
  if (Object.hasOwn(BY_NAME, lower)) return BY_NAME[lower]!;
  const dot = lower.lastIndexOf(".");
  const extension = dot >= 0 ? lower.slice(dot + 1) : "";
  return Object.hasOwn(BY_EXTENSION, extension) ? BY_EXTENSION[extension]! : null;
}

const DIGIT = /[0-9]/;
/** Languages whose words may hold a dash (CSS properties, YAML keys, shell options, tag attributes). */
const DASHED = new Set(["css", "yaml", "toml", "sh", "html", "md"]);

/** The text sorted into tokens, in order, whose text joined is exactly the input. An unknown language is one plain token. */
export function highlight(text: string, lang: string | null): Token[] {
  const spec = lang && Object.hasOwn(LANGS, lang) ? LANGS[lang] : undefined;
  const dash = DASHED.has(lang ?? "");
  const IDENT = dash ? /[A-Za-z0-9_$-]/ : /[A-Za-z0-9_$]/;
  const IDENT_START = dash ? /[A-Za-z_$@#-]/ : /[A-Za-z_$@#]/;
  if (!spec || text === "") return text === "" ? [] : [{ kind: "plain", text }];
  const out: Token[] = [];
  let plain = "";
  const flush = () => {
    if (plain !== "") out.push({ kind: "plain", text: plain });
    plain = "";
  };
  const push = (kind: Kind, piece: string) => {
    flush();
    out.push({ kind, text: piece });
  };
  const n = text.length;
  let i = 0;
  let inTag = false;
  while (i < n) {
    const ch = text[i]!;
    const atLineStart = i === 0 || text[i - 1] === "\n";

    if (spec.markdown && atLineStart && ch === "#") {
      const end = text.indexOf("\n", i);
      const stop = end === -1 ? n : end;
      const heading = text.slice(i, stop);
      if (/^#{1,6}\s/.test(heading)) {
        push("keyword", heading);
        i = stop;
        continue;
      }
    }

    if (spec.block && text.startsWith(spec.block[0], i)) {
      const close = text.indexOf(spec.block[1], i + spec.block[0].length);
      const stop = close === -1 ? n : close + spec.block[1].length;
      push("comment", text.slice(i, stop));
      i = stop;
      continue;
    }

    if (spec.line) {
      const start = spec.line.find((mark) => text.startsWith(mark, i));
      if (start && (start !== "#" || atLineStart || /\s/.test(text[i - 1]!))) {
        const end = text.indexOf("\n", i);
        const stop = end === -1 ? n : end;
        push("comment", text.slice(i, stop));
        i = stop;
        continue;
      }
    }

    if (spec.markup) {
      if (!inTag && ch === "<" && /[A-Za-z/!?]/.test(text[i + 1] ?? "")) {
        const name = /^<\/?[A-Za-z][A-Za-z0-9:._-]*/.exec(text.slice(i, i + 80));
        if (name) {
          push("tag", name[0]);
          i += name[0].length;
          inTag = true;
          continue;
        }
      }
      if (inTag && ch === ">") {
        push("tag", ">");
        inTag = false;
        i += 1;
        continue;
      }
      if (inTag && ch === "/" && text[i + 1] === ">") {
        push("tag", "/>");
        inTag = false;
        i += 2;
        continue;
      }
    }

    const stringsHere = spec.quotes !== undefined && (!spec.markup || inTag);
    const isQuote = stringsHere && spec.quotes!.includes(ch);
    const isMulti = spec.multi !== undefined && spec.multi !== "" && spec.multi.includes(ch);
    if (isQuote || isMulti) {
      if (spec.triple && isQuote && text.startsWith(ch.repeat(3), i)) {
        const close = text.indexOf(ch.repeat(3), i + 3);
        const stop = close === -1 ? n : close + 3;
        push("string", text.slice(i, stop));
        i = stop;
        continue;
      }
      let j = i + 1;
      const crosses = isMulti;
      while (j < n) {
        const c = text[j]!;
        if (c === "\\" && !spec.markdown) {
          j += 2;
          continue;
        }
        if (c === ch) {
          j += 1;
          break;
        }
        if (c === "\n" && !crosses) break;
        j += 1;
      }
      const stop = Math.min(j, n);
      push("string", text.slice(i, stop));
      i = stop;
      continue;
    }

    if (spec.numbers && DIGIT.test(ch) && (i === 0 || !IDENT.test(text[i - 1]!))) {
      let j = i + 1;
      while (j < n && /[0-9A-Za-z_.]/.test(text[j]!)) {
        /* A dot ends a number when a letter follows (1.toString), and a second dot ends it. */
        if (text[j] === "." && !DIGIT.test(text[j + 1] ?? "")) break;
        j += 1;
      }
      push("number", text.slice(i, j));
      i = j;
      continue;
    }

    if ((spec.keywords || spec.literals) && IDENT_START.test(ch) && (i === 0 || !IDENT.test(text[i - 1]!))) {
      let j = i + 1;
      while (j < n && IDENT.test(text[j]!)) j += 1;
      /* A trailing dash is not part of a word (`foo-` then something else), but `a-b` stays one. */
      while (j > i + 1 && text[j - 1] === "-") j -= 1;
      const word = text.slice(i, j);
      const key = spec.ci ? word.toLowerCase() : word;
      if (spec.keywords?.has(key)) push("keyword", word);
      else if (spec.literals?.has(key)) push("literal", word);
      else plain += word;
      i = j;
      continue;
    }

    plain += ch;
    i += 1;
  }
  flush();
  return out;
}

/** Tokens cut into lines at each newline (the newline is not kept). A string or comment that runs over lines is cut with it. */
export function splitLines(tokens: readonly Token[]): Token[][] {
  const lines: Token[][] = [[]];
  for (const token of tokens) {
    const pieces = token.text.split("\n");
    pieces.forEach((piece, index) => {
      if (index > 0) lines.push([]);
      if (piece !== "") lines.at(-1)!.push({ kind: token.kind, text: piece });
    });
  }
  return lines;
}
