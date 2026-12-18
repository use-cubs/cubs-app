/**
 * Local echo: what is typed is drawn at once, before the computer echoes it back.
 *
 * Every key travels to the computer and its echo travels back, so on a computer far away each letter appears a quarter
 * of a second late. This draws the letter, the paste or the Backspace immediately and takes the drawing away again just
 * before the computer's own output is written, so what stays on screen is always what the computer sent. The same idea
 * as mosh's predictions, kept to what is easy to get right: typing, pasting and erasing at the end of what was typed.
 *
 * It checks the screen, not the bytes. After the computer's output is written, the text after the prompt (on one row,
 * or wrapped over several) must be what some of the keys sent so far make of it. tmux does not answer key by key: four
 * quick Backspaces come back as one "four left, clear", a letter typed and erased as nothing at all, and a program may
 * redraw its whole input box. Every such answer still leaves the text the keys predict.
 *
 * Programs that draw their own cursor (Claude Code: the real one hidden, an inverted cell where it should be) are
 * drawn the same way, their cursor included. Every cell drawn over is put back exactly as it was, colours and all,
 * before the computer's next output is written.
 *
 * When it does nothing:
 *   - **Until the computer has proven it echoes.** After Enter the first key is only remembered, not drawn. Keys are
 *     drawn from then on, once the text has changed as the first predicted. A password prompt never echoes, so nothing
 *     typed there is ever shown.
 *   - **When the text is not what the keys predict** (a program that rewrites it, a pasted block shown as a summary):
 *     nothing is drawn until the computer echoes a key again.
 *   - **When the computer stays silent.** Keys it has not shown two seconds after they were sent are taken back.
 *   - **Where it cannot be sure**: a hidden cursor with nothing drawn in its place, or text to the right of the cursor.
 *     Near the right edge typing waits too: the program decides where a line wraps.
 *   - **Into the prompt.** The prompt is taken to end where the cursor was at the first key after Enter, and a Backspace
 *     is never drawn left of that.
 *   - **After any other key** (arrows, Tab, Ctrl-C, a pasted block of lines) until the computer has answered it.
 *     Escape, arrows and control keys also end the proof, as Enter does, since they can switch a program into a mode
 *     where a letter is a command (vim's normal mode).
 */
import type { IBufferCell, IBufferLine, Terminal } from "@xterm/xterm";

/** Keys remembered at most; past that they are left to the computer. */
const MAX_KEYS = 256;
/** A paste longer than this is left to the computer: programs show long ones as a summary. */
const MAX_PASTE = 200;
/** Keys the computer has not shown after this long are taken back. A far computer answers in about 300 ms. */
const GIVE_UP_MS = 2000;
/** How far above the cursor a wrapped line's prompt may be. */
const LOOKBACK_ROWS = 40;
/** Columns left alone at the right edge, for a program that wraps its own input by words. */
const WORD_WRAP_MARGIN = 12;
/** A row wrapped by words ends at most this far from the right edge: the word that did not fit went down. */
const WORD_WRAP_REACH = 25;

const PASTE_START = "\x1b[200~";
const PASTE_END = "\x1b[201~";
/** A program's own cursor, as Claude Code draws it. */
const FAKE_CURSOR = "\x1b[7m \x1b[27m";

/** Typed or pasted text, or null for a Backspace. */
interface Key {
  text: string | null;
  at: number;
}

/** One cell wide each, so a column is a character: wide letters (CJK, emoji) and control bytes are left to the computer. */
const plain = (text: string): boolean => [...text].every((char) => char >= " " && char !== "\x7f" && char < "ᄀ");

/** What the text after the prompt becomes after `key`. A Backspace with nothing typed changes nothing. */
const apply = (text: string, key: Key): string => (key.text === null ? text.slice(0, -1) : text + key.text);

/** Spaces carry no meaning where a program wraps by words and indents what follows. */
const squash = (text: string): string => text.replace(/ +/g, "");

const commonLength = (a: string, b: string): number => {
  let same = 0;
  while (same < a.length && same < b.length && a[same] === b[same]) same += 1;
  return same;
};

/** The SGR sequence that gives a cell its look. */
function sgrOf(cell: IBufferCell): string {
  const codes = ["0"];
  if (cell.isBold()) codes.push("1");
  if (cell.isDim()) codes.push("2");
  if (cell.isItalic()) codes.push("3");
  if (cell.isUnderline()) codes.push("4");
  if (cell.isBlink()) codes.push("5");
  if (cell.isInverse()) codes.push("7");
  if (cell.isInvisible()) codes.push("8");
  if (cell.isStrikethrough()) codes.push("9");
  const color = (palette: boolean, rgb: boolean, value: number, base: number, bright: number, extended: number) => {
    if (rgb) codes.push(`${extended};2;${(value >> 16) & 255};${(value >> 8) & 255};${value & 255}`);
    else if (palette) codes.push(value < 8 ? `${base + value}` : value < 16 ? `${bright + value - 8}` : `${extended};5;${value}`);
  };
  color(cell.isFgPalette(), cell.isFgRGB(), cell.getFgColor(), 30, 90, 38);
  color(cell.isBgPalette(), cell.isBgRGB(), cell.getBgColor(), 40, 100, 48);
  return `\x1b[${codes.join(";")}m`;
}

/** A cell as it was: what it showed and how. */
interface Cell {
  chars: string;
  sgr: string;
}

/** One row of the typed text, as the computer left it. */
interface Row {
  /** The row in the viewport, from 0; below 0 when it has scrolled out of reach. */
  row: number;
  /** The first column of typed text on the row: after the prompt, or after a wrapped row's indent. */
  start: number;
  text: string;
  /** The row from `start` to the right edge, to put back what is drawn over. Shorter when a wide letter stops it. */
  cells: Cell[];
}

/** Where the typed text is and how the cursor looks, as the computer last left it. The cursor is at the end of the last row. */
interface Anchor {
  /** From the prompt's row to the cursor's. */
  rows: Row[];
  /** The program draws its own cursor: an inverted blank cell, under the hidden real one. */
  fake: boolean;
}

/** What is drawn: each row's text, the row the cursor is on, and whether a space hides at that row's end. */
interface Drawing {
  texts: string[];
  at: number;
  /** A word-wrapped row's trailing space, still there after the row below was erased: the cursor stands after it. */
  gap: boolean;
}

interface Reading {
  /** The text after the prompt, over every row it is wrapped on. */
  typed: string;
  anchor: Anchor;
}

interface Floor {
  /** The first column after the prompt. */
  x: number;
  /** The prompt itself, to find its row again and to notice when the line has become another one. */
  left: string;
}

const asLeft = (anchor: Anchor): Drawing => ({ texts: anchor.rows.map((row) => row.text), at: anchor.rows.length - 1, gap: false });

const sameDrawing = (a: Drawing | null, b: Drawing | null): boolean =>
  a === b || (a !== null && b !== null && a.at === b.at && a.gap === b.gap && a.texts.every((text, n) => text === b.texts[n]));

export class LocalEcho {
  /** Where typing starts on the current line; null after Enter until the next key. */
  private floor: Floor | null = null;
  /** The text after the prompt as the computer last left it; null when that is unknown. */
  private base: string | null = null;
  /** Keys sent since `base` whose effect has not shown on the screen. */
  private keys: Key[] = [];
  private anchor: Anchor | null = null;
  /** The text has changed as a key predicted since the proof began. */
  private proven = false;
  /** Another key was sent and its answer has not been seen. */
  private blocked = false;
  /** Writes the terminal has not finished parsing; nothing is drawn while there are any. */
  private inflight = 0;
  private cursorHidden = false;
  /** What is drawn over the anchor's rows, or null when nothing is. */
  private shown: Drawing | null = null;
  private giveUp: ReturnType<typeof setTimeout> | null = null;
  /** How long a key takes to come back from the computer, in milliseconds; null until one has. */
  private roundTrip: number | null = null;
  private readonly encoder = new TextEncoder();

  constructor(private readonly term: Terminal) {
    const has25 = (params: (number | number[])[]) => params.some((param) => param === 25 || (Array.isArray(param) && param.includes(25)));
    /* DECTCEM: watched, never consumed, so the terminal still hides and shows its cursor as asked. */
    term.parser.registerCsiHandler({ prefix: "?", final: "l" }, (params) => {
      if (has25(params)) this.cursorHidden = true;
      return false;
    });
    term.parser.registerCsiHandler({ prefix: "?", final: "h" }, (params) => {
      if (has25(params)) this.cursorHidden = false;
      return false;
    });
    /* A soft reset (DECSTR, which starts every attach) and a full reset (RIS, before a reconnect) show the cursor without
       a ?25h: missed, a cursor once hidden by a program (Claude Code) would keep local echo off for good. */
    term.parser.registerCsiHandler({ intermediates: "!", final: "p" }, () => {
      this.cursorHidden = false;
      return false;
    });
    term.parser.registerEscHandler({ final: "c" }, () => {
      this.cursorHidden = false;
      return false;
    });
  }

  /** A key the person typed, or a paste, after it has been sent. */
  input(data: string): void {
    const key = this.keyOf(data);
    if (key) {
      /* Right after Enter the cursor is still on the old line: the prompt is found at the first key after its answer. */
      if (!this.floor && !this.blocked) this.startLine();
      if (!this.floor || this.base === null || this.keys.length >= MAX_KEYS) return;
      /* Kept while another key waits for its answer too, only not drawn: its echo must not look like a surprise. */
      this.keys.push({ text: key.text, at: performance.now() });
      this.draw();
      this.armGiveUp();
      return;
    }
    const paste = data.startsWith(PASTE_START) || (data.length > 1 && !data.startsWith("\x1b"));
    /* Tab keeps the proof: at a prompt it completes and typing carries on. Everything else ends it: a pasted block may
       be shown as a summary, and arrows, Escape and control keys can change what a letter does. */
    if (data !== "\t") this.proven = false;
    /* Enter and control keys may start a new line; Tab, an arrow or a paste stays on this one. */
    if (data.length === 1 && data !== "\t" && !paste) this.floor = null;
    this.blocked = true;
  }

  /**
   * What the computer sent: the drawing is taken away first, then its own output is written. Both go in one write, so
   * the terminal never paints the rows with the drawing taken away and the output not yet there.
   */
  output(bytes: Uint8Array): void {
    const undo = this.undraw();
    let data = bytes;
    if (undo) {
      const head = this.encoder.encode(undo);
      data = new Uint8Array(head.length + bytes.length);
      data.set(head);
      data.set(bytes, head.length);
    }
    this.inflight += 1;
    this.term.write(data, () => this.settled());
  }

  /**
   * Take back whatever is drawn and forget everything: the connection ended, or the terminal changed size. After a resize
   * the rows a drawing was on have moved, so nothing is written back there; the computer redraws the screen for the new size.
   */
  reset(resized = false): void {
    if (resized) this.shown = null;
    const undo = this.undraw();
    this.floor = null;
    this.base = null;
    this.keys = [];
    this.anchor = null;
    this.blocked = false;
    this.proven = false;
    if (undo) {
      this.inflight += 1;
      this.term.write(undo, () => this.settled());
    }
  }

  /** A key that can be predicted: a letter, a Backspace, or a short paste of plain text on one line. */
  private keyOf(data: string): { text: string | null } | null {
    if (data === "\x7f" || data === "\b") return { text: null };
    const text = data.startsWith(PASTE_START) && data.endsWith(PASTE_END) ? data.slice(PASTE_START.length, -PASTE_END.length) : data;
    return text && text.length <= MAX_PASTE && plain(text) ? { text } : null;
  }

  /** The first key on a line: the prompt ends at the cursor. Only once the computer's output is all written. */
  private startLine(): void {
    if (this.inflight > 0 || this.shown !== null) return;
    const buffer = this.term.buffer.active;
    const line = buffer.getLine(buffer.baseY + buffer.cursorY);
    if (!line || buffer.cursorX >= this.term.cols) return;
    this.floor = { x: buffer.cursorX, left: line.translateToString(false, 0, buffer.cursorX) };
    const reading = this.read();
    if (!reading || reading === "gone") {
      this.floor = null;
      return;
    }
    this.base = reading.typed;
    this.anchor = reading.anchor;
    this.keys = [];
  }

  /**
   * The typed text and the rows it is on, as the screen shows them now. "gone" when the prompt is not above the cursor
   * any more; null when it cannot be told for now (the cursor mid-line, or past the edge).
   */
  private read(): Reading | "gone" | null {
    const floor = this.floor;
    if (!floor) return "gone";
    const buffer = this.term.buffer.active;
    const cols = this.term.cols;
    const x = buffer.cursorX;
    const y = buffer.baseY + buffer.cursorY;
    const line = buffer.getLine(y);
    if (!line || x >= cols) return null;
    const fake = this.fakeCursorAt(line, x);
    /* Blank cells and spaces both count as nothing to the right. */
    if (line.translateToString(true, x + (fake ? 1 : 0)).trim().length > 0) return null;

    /* The prompt's row: the cursor's, or one above it with every row between wrapped on from the one above it. How
       each row wraps onto the next, by its index from the cursor's row up. */
    let top = -1;
    const wraps = new Map<number, "chars" | "words">();
    for (let row = y; row >= Math.max(0, y - LOOKBACK_ROWS); row -= 1) {
      const here = buffer.getLine(row);
      if (!here) return "gone";
      if ((row !== y || x >= floor.x) && here.translateToString(false, 0, floor.x) === floor.left) {
        top = row;
        break;
      }
      const above = buffer.getLine(row - 1);
      const wrap = above ? this.wrapOf(above, here) : null;
      if (!wrap) return "gone";
      wraps.set(row - 1, wrap);
    }
    if (top < 0) return "gone";

    const rows: Row[] = [];
    let typed = "";
    for (let index = top; index <= y; index += 1) {
      const row = buffer.getLine(index)!;
      const end = index === y ? x : cols;
      const lead = row.translateToString(false, 0, end);
      /* A row carried on by characters starts at its first column, a space there included; one carried on by words
         starts after its indent. */
      const start = index === top ? floor.x : wraps.get(index - 1) === "chars" ? 0 : lead.length - lead.trimStart().length;
      /* A row wrapped by characters holds text to the edge, spaces included; one wrapped by words ends before the space
         the next word was moved past, which the text still has. */
      const wrap = wraps.get(index);
      /* Empty cells at the end of a row wrapped by characters are not text: they show for a moment while the computer
         erases across the wrap in pieces. Spaces it wrote there are. */
      const text = index === y ? row.translateToString(false, start, x) : wrap === "chars" ? row.translateToString(true, start, cols) : row.translateToString(true, start).trimEnd();
      typed += text + (wrap === "words" ? " " : "");
      const cells: Cell[] = [];
      let cell: IBufferCell | undefined;
      for (let col = start; col < cols; col += 1) {
        cell = row.getCell(col, cell);
        if (!cell || cell.getWidth() !== 1) break;
        cells.push({ chars: cell.getChars(), sgr: sgrOf(cell) });
      }
      /* A wide letter in the typed text makes columns and characters differ: left to the computer. */
      if (cells.length < text.length) return null;
      rows.push({ row: buffer.cursorY - (y - index), start, text, cells });
    }
    return { typed, anchor: { rows, fake } };
  }

  /**
   * How `here` carries on the text of the row above it: wrapped by characters at the right edge, as a shell does, or by
   * words a little before it onto an indented row, as Claude Code does. Null for output that merely follows a line.
   */
  private wrapOf(above: IBufferLine, here: IBufferLine): "chars" | "words" | null {
    const cols = this.term.cols;
    const end = above.translateToString(true).trimEnd().length;
    if (here.isWrapped || end >= cols - 1) return "chars";
    const lead = here.translateToString(false);
    return lead.length > lead.trimStart().length && end >= cols - WORD_WRAP_REACH ? "words" : null;
  }

  /** An inverted blank under the cursor: a program drawing its own cursor there. */
  private fakeCursorAt(line: IBufferLine, x: number): boolean {
    const cell = line.getCell(x);
    return Boolean(cell?.isInverse()) && (cell!.getChars() === "" || cell!.getChars() === " ");
  }

  private settled(): void {
    this.inflight -= 1;
    if (this.inflight > 0) return;
    this.check();
    this.draw();
  }

  /** The computer's output is on screen: see which keys it shows, and whether the text is what they predict. */
  private check(): void {
    const reading = this.read();
    if (!reading || reading === "gone") {
      /* Mid-redraw, or an arrow moved the cursor: keys are kept, in case the next output settles it. */
      this.anchor = null;
      this.blocked = false;
      /* The prompt is not there any more (another program, a cleared screen) and no key is on its way: it is found
         again at the next key. */
      const oldest = this.keys[0];
      if (reading === "gone" && (!oldest || performance.now() - oldest.at > 3 * (this.roundTrip ?? GIVE_UP_MS))) {
        this.floor = null;
        this.base = null;
        this.keys = [];
      }
      return;
    }
    this.anchor = reading.anchor;
    if (this.base !== null) {
      const wrapped = reading.anchor.rows.length > 1;
      const seen = this.seen(this.base, reading.typed, (a, b) => a === b) ?? (wrapped ? this.seen(this.base, reading.typed, (a, b) => squash(a) === squash(b)) : null);
      if (seen !== null) {
        if (seen > 0) this.timeRoundTrip(performance.now() - this.keys[seen - 1]!.at);
        if (reading.typed !== this.base) this.proven = true;
        this.base = reading.typed;
        this.keys = this.keys.slice(seen);
        if (this.keys.length === 0) this.blocked = false;
        return;
      }
      /* Not what the keys make: the answer to a Tab or a paste, or a program that rewrites the text. */
      if (!this.blocked) this.proven = false;
    }
    /* Start again from the screen. Keys sent too recently to be on it yet are kept: dropped, their echoes would look
       like the next surprise, and the next, for as long as typing goes on. */
    const now = performance.now();
    const horizon = this.roundTrip === null ? 0 : this.roundTrip * 0.75;
    this.keys = this.keys.filter((key) => now - key.at < horizon);
    this.base = reading.typed;
    this.blocked = false;
  }

  /** The shortest time a key took to show, drifting up slowly so a connection that has become slower is followed. */
  private timeRoundTrip(sample: number): void {
    this.roundTrip = this.roundTrip === null ? sample : Math.min(sample, this.roundTrip * 1.02 + 1);
  }

  /** The fewest keys that make `typed` from `base`, so a key the computer has not seen yet is never taken as seen. */
  private seen(base: string, typed: string, same: (a: string, b: string) => boolean): number | null {
    let text = base;
    for (let count = 0; count <= this.keys.length; count += 1) {
      if (count > 0) text = apply(text, this.keys[count - 1]!);
      if (!same(text, typed)) continue;
      /* A Backspace with nothing left changes nothing; it is seen as soon as the keys before it are. */
      while (count < this.keys.length && this.keys[count]!.text === null && text === "") count += 1;
      return count;
    }
    return null;
  }

  /** The rows as they will be once every key is echoed, or null when nothing should be drawn. */
  private wanted(): Drawing | null {
    const anchor = this.anchor;
    if (!anchor || !this.proven || this.blocked || (this.cursorHidden && !anchor.fake)) return null;
    const cols = this.term.cols;
    const rows = anchor.rows;
    const last = rows.length - 1;
    const drawing = asLeft(anchor);
    const { texts } = drawing;
    /* Typing only on the cursor's row, over cells that can be put back, and never into the last column. */
    const limit = Math.min(cols - (anchor.fake ? WORD_WRAP_MARGIN : 2), rows[last]!.start + rows[last]!.cells.length);
    for (const key of this.keys) {
      if (key.text !== null) {
        if (drawing.at !== last || drawing.gap || rows[last]!.start + texts[last]!.length + key.text.length + (anchor.fake ? 1 : 0) > limit) break;
        texts[last] += key.text;
        continue;
      }
      if (drawing.gap) {
        drawing.gap = false;
        continue;
      }
      const at = drawing.at;
      if (texts[at]) texts[at] = texts[at]!.slice(0, -1);
      /* Nothing typed at all: a Backspace at the prompt changes nothing. */
      else if (at === 0) continue;
      else {
        /* Erasing past the start of a wrapped row goes on at the end of the row above, if it can be drawn there. */
        const above = rows[at - 1]!;
        if (above.row < 0 || above.cells.length < above.text.length + (anchor.fake ? 1 : 0)) break;
        drawing.at = at - 1;
        texts[at - 1] = texts[at - 1]!.slice(0, -1);
      }
      /* A row emptied below one that was wrapped by words: the cursor goes up, after that row's hidden space. */
      const now = drawing.at;
      if (!texts[now] && now > 0) {
        const above = rows[now - 1]!;
        const roomy = above.cells.length >= above.text.length + 2 && above.start + above.text.length < cols - 1;
        if (above.row >= 0 && roomy && texts[now - 1] === above.text) {
          drawing.at = now - 1;
          drawing.gap = true;
        }
      }
    }
    return sameDrawing(drawing, asLeft(anchor)) ? null : drawing;
  }

  /** Bring the drawing in line with the keys sent. Never while the computer's output is being parsed. */
  private draw(): void {
    if (this.inflight > 0) return;
    const want = this.wanted();
    if (sameDrawing(want, this.shown)) return;
    const undo = this.undraw();
    this.shown = want;
    const sequence = undo + (want === null ? "" : this.paint(want));
    if (sequence) this.term.write(sequence);
  }

  /** How many cells a drawing covers on a row, from its start: the text, a hidden space, the program's own cursor. */
  private extent(drawing: Drawing, index: number): number {
    const here = drawing.at === index;
    return drawing.texts[index]!.length + (here && drawing.gap ? 1 : 0) + (here && this.anchor!.fake ? 1 : 0);
  }

  /** The rows a drawing differs on from what the computer left. */
  private changed(drawing: Drawing): number[] {
    const left = asLeft(this.anchor!);
    return drawing.texts.map((_, index) => index).filter((index) => drawing.texts[index] !== left.texts[index] || index === drawing.at || index === left.at);
  }

  /** Draw over the anchor's rows, the program's own cursor included, and put the cursor where it will be. */
  private paint(drawing: Drawing): string {
    const anchor = this.anchor!;
    const left = asLeft(anchor);
    let sequence = "\x1b7";
    for (const index of this.changed(drawing)) {
      const row = anchor.rows[index]!;
      const text = drawing.texts[index]!;
      const same = commonLength(row.text, text);
      const here = drawing.at === index;
      /* Cells erased are left empty, as the computer's own erase leaves them, not filled with spaces. */
      const gone = Math.max(0, this.extent(left, index) - this.extent(drawing, index));
      const cursor = here ? `${drawing.gap ? " " : ""}${anchor.fake ? FAKE_CURSOR : ""}` : "";
      sequence += `\x1b[${row.row + 1};${row.start + same + 1}H\x1b[0m${text.slice(same)}${cursor}${gone ? `\x1b[${gone}X` : ""}`;
    }
    const row = anchor.rows[drawing.at]!;
    /* DECSC/DECRC keep the computer's colours and character set as they were; only the cursor moves. */
    return `${sequence}\x1b8\x1b[${row.row + 1};${row.start + drawing.texts[drawing.at]!.length + (drawing.gap ? 1 : 0) + 1}H`;
  }

  /** Put back the cells under the drawing, as they were, and the cursor where the computer left it. */
  private undraw(): string {
    const shown = this.shown;
    const anchor = this.anchor;
    this.shown = null;
    if (shown === null || !anchor) return "";
    const left = asLeft(anchor);
    let sequence = "\x1b7";
    for (const index of this.changed(shown)) {
      const row = anchor.rows[index]!;
      const same = commonLength(row.text, shown.texts[index]!);
      const end = Math.max(this.extent(left, index), this.extent(shown, index));
      sequence += `\x1b[${row.row + 1};${row.start + same + 1}H`;
      let sgr = "";
      /* Empty cells are put back empty (erased in their own colours, then stepped over), so they still read as blank. */
      let empty = 0;
      const flush = () => {
        if (empty) sequence += `\x1b[${empty}X\x1b[${empty}C`;
        empty = 0;
      };
      for (const cell of row.cells.slice(same, end)) {
        if (cell.sgr !== sgr) {
          flush();
          sequence += cell.sgr;
          sgr = cell.sgr;
        }
        if (cell.chars) {
          flush();
          sequence += cell.chars;
        } else empty += 1;
      }
      flush();
    }
    const last = anchor.rows[anchor.rows.length - 1]!;
    return `${sequence}\x1b8\x1b[${last.row + 1};${last.start + last.text.length + 1}H`;
  }

  /** Keys still not shown after GIVE_UP_MS are taken back: the computer is not echoing them. */
  private armGiveUp(): void {
    if (this.giveUp) return;
    this.giveUp = setTimeout(() => {
      this.giveUp = null;
      const oldest = this.keys[0];
      if (!oldest) return;
      if (performance.now() - oldest.at >= GIVE_UP_MS) {
        this.keys = [];
        this.proven = false;
        this.draw();
      }
      if (this.keys.length > 0) this.armGiveUp();
    }, GIVE_UP_MS / 4);
  }
}
