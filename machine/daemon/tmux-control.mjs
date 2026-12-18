/**
 * A browser terminal attached to a tmux session through tmux's control mode (`tmux -C`).
 *
 * An ordinary tmux client redraws a screen. When output scrolls faster than it draws, it sends only the last screen and
 * moves it with "scroll up n", so the lines in between never reach the browser and its scrollback has holes. In control
 * mode tmux passes on what the program wrote, byte for byte (`%output`), and the browser's terminal is the terminal: its
 * scrollback, the wheel and selection are its own and need no round trip. tmux still holds the session, so the program
 * outlives the connection.
 *
 * On attach the browser is first given the terminal as it stands, built from tmux's copy of it (history, screen, cursor,
 * modes), and from then on the program's output. Keys go in with `send-keys`: ASCII as hex, so no byte ever needs quoting,
 * and everything else as literal UTF-8.
 */

/** Lines of history a browser is given when it attaches to a terminal that already ran. */
const HISTORY_LINES = 2000;

/* What `display-message` reports, in this order, about the pane before it is copied. The command is last: it may hold spaces. */
const FIELDS = [
  "pane_id",
  "alternate_on",
  "alternate_saved_x",
  "alternate_saved_y",
  "cursor_x",
  "cursor_y",
  "cursor_flag",
  "keypad_cursor_flag",
  "keypad_flag",
  "mouse_standard_flag",
  "mouse_button_flag",
  "mouse_any_flag",
  "mouse_sgr_flag",
  "insert_flag",
  "wrap_flag",
  "scroll_region_upper",
  "scroll_region_lower",
  "history_size",
  "pane_height",
  "pane_current_command",
];

/* tmux does not say whether a program asked for bracketed paste. These ask for it whenever they read input (bash and zsh at
   each prompt), so a terminal reattached while one of them is in front pastes as they expect. */
const BRACKETED = new Set(["bash", "zsh", "fish", "claude", "codex", "gemini", "node"]);

/** `%output` data: bytes below space and the backslash arrive as `\ooo`. */
export function unescapeOutput(data) {
  const out = Buffer.allocUnsafe(data.length);
  let size = 0;
  for (let i = 0; i < data.length; i += 1) {
    const byte = data[i];
    if (byte === 0x5c && i + 3 < data.length &&isOctal(data[i + 1]) && isOctal(data[i + 2]) && isOctal(data[i + 3])) {
      out[size++] = ((data[i + 1] - 0x30) << 6) | ((data[i + 2] - 0x30) << 3) | (data[i + 3] - 0x30);
      i += 3;
    } else {
      out[size++] = byte;
    }
  }
  return out.subarray(0, size);
}

const isOctal = (byte) => byte >= 0x30 && byte <= 0x37;

/** The `send-keys` commands that type `bytes` into the pane, in order. */
export function keysToCommands(bytes, target = "") {
  const at = target ? ` -t ${target}` : "";
  const commands = [];
  let hex = [];
  let start = -1;
  const flushHex = () => {
    if (hex.length) commands.push(`send-keys${at} -H ${hex.join(" ")}`);
    hex = [];
  };
  const flushText = (end) => {
    /* Only bytes from 0x80 up are here, so whole UTF-8 characters and never a quote or a backslash. */
    if (start >= 0) commands.push(`send-keys${at} -l -- '${bytes.subarray(start, end).toString("utf8")}'`);
    start = -1;
  };
  for (let i = 0; i < bytes.length; i += 1) {
    const byte = bytes[i];
    if (byte < 0x80) {
      flushText(i);
      hex.push(byte.toString(16).padStart(2, "0"));
      if (hex.length >= 512) flushHex();
    } else {
      flushHex();
      /* A long run is cut before a character's first byte, never inside one. */
      if (start >= 0 && i - start >= 1024 && (byte & 0xc0) !== 0x80) flushText(i);
      if (start < 0) start = i;
    }
  }
  flushText(bytes.length);
  flushHex();
  return commands;
}

/**
 * The bytes that draw the pane as tmux holds it, on a browser terminal of the same size. A terminal that has just been
 * reset ends up as tmux holds it; one that has not gets a clean screen first, and what it had scrolled away stays above.
 * `history` and `screen` are `capture-pane -e -J` lines; `saved` is the main screen while a program has the alternate one.
 */
export function snapshot(state, { history, screen, saved }) {
  const lines = (list) => list.map((line) => `${line}\x1b[0m`).join("\r\n");
  /* Back to the main screen, modes as a new terminal has them, the screen cleared. */
  let out = "\x1b[?1049l\x1b[!p\x1b[?1000l\x1b[?1002l\x1b[?1003l\x1b[?1006l\x1b[?2004l\x1b[H\x1b[2J";
  if (state.history_size > 0 && history.length) out += `${lines(history)}\r\n`;
  if (state.alternate_on) {
    out += lines(saved);
    out += `\x1b[${state.alternate_saved_y + 1};${state.alternate_saved_x + 1}H\x1b[?1049h\x1b[H`;
  }
  out += lines(screen);
  if (state.scroll_region_upper !== 0 || state.scroll_region_lower !== state.pane_height - 1) {
    out += `\x1b[${state.scroll_region_upper + 1};${state.scroll_region_lower + 1}r`;
  }
  if (!state.wrap_flag) out += "\x1b[?7l";
  if (state.insert_flag) out += "\x1b[4h";
  if (state.keypad_cursor_flag) out += "\x1b[?1h";
  if (state.keypad_flag) out += "\x1b=";
  if (state.mouse_standard_flag) out += "\x1b[?1000h";
  if (state.mouse_button_flag) out += "\x1b[?1002h";
  if (state.mouse_any_flag) out += "\x1b[?1003h";
  if (state.mouse_sgr_flag) out += "\x1b[?1006h";
  if (BRACKETED.has(state.pane_current_command)) out += "\x1b[?2004h";
  out += `\x1b[${state.cursor_y + 1};${state.cursor_x + 1}H`;
  if (!state.cursor_flag) out += "\x1b[?25l";
  return Buffer.from(out);
}

function parseState(line) {
  const parts = line.split(" ");
  const state = {};
  FIELDS.forEach((field, n) => {
    if (field === "pane_id") state[field] = parts[n];
    else if (field === "pane_current_command") state[field] = parts.slice(n).join(" ");
    else state[field] = Number(parts[n]) || 0;
  });
  return state;
}

/**
 * Attach to the tmux session `name` (made if it does not exist, running `command` or the default shell), `cols` by `rows`.
 * tmux may run a command read from the client before the client is attached to its session (tmux 3.3a does), so every
 * command waits for tmux to say it is attached (`%session-changed`), and names its target: one with none goes to the
 * session used last, not this client's.
 * `spawnTmux(args)` starts `tmux ...args` with piped stdin and stdout, as the user the terminal belongs to.
 * `onData(bytes)` receives what to draw, starting with the terminal as it stands; `onExit()` is called once the client ends.
 */
export function attachTmux({ spawnTmux, name, command, cols, rows, onData, onExit }) {
  const child = spawnTmux(["-C", "new-session", "-A", "-s", name, "-x", String(cols), "-y", String(rows), ...(command ? [command] : [])]);
  /* `=` makes tmux match the name exactly rather than as a prefix; the window is the session's current one. */
  const target = `=${name}:`;
  /* A handler for each command this client sent, in order; tmux answers each in a %begin ... %end block. */
  const answers = [];
  let block = null;
  let rest = Buffer.alloc(0);
  let pane = null;
  let live = false;
  let ended = false;
  /* Commands held until the client is attached, then sent in the order they were asked for. */
  let held = [];

  const send = (line, answer = null) => {
    if (ended || !child.stdin.writable) return;
    answers.push(answer);
    if (held) held.push(line);
    else child.stdin.write(`${line}\n`);
  };

  const line = (bytes) => {
    if (block) {
      const text = bytes.toString("latin1");
      if ((text.startsWith("%end ") || text.startsWith("%error ")) && text.split(" ")[2] === block.number) {
        const done = block;
        block = null;
        /* Flag 1 marks a command this client sent; the one tmux was started with is answered with 0. */
        if (done.mine) answers.shift()?.(done.lines.map((item) => item.toString("utf8")), text.startsWith("%error "));
      } else {
        block.lines.push(bytes);
      }
      return;
    }
    const head = bytes.subarray(0, Math.min(bytes.length, 64)).toString("latin1");
    if (head.startsWith("%session-changed ") && held) {
      const waiting = held;
      held = null;
      if (child.stdin.writable) child.stdin.write(waiting.map((item) => `${item}\n`).join(""));
    } else if (head.startsWith("%begin ")) {
      const [, , number, flags] = head.split(" ");
      block = { number, mine: flags === "1", lines: [] };
    } else if (head.startsWith("%output ")) {
      const space = bytes.indexOf(0x20, 8);
      if (space < 0 || !live || bytes.subarray(8, space).toString("latin1") !== pane) return;
      onData(unescapeOutput(bytes.subarray(space + 1)));
    }
  };

  child.stdout.on("data", (chunk) => {
    let data = rest.length ? Buffer.concat([rest, chunk]) : chunk;
    let at;
    while ((at = data.indexOf(0x0a)) >= 0) {
      line(data.subarray(0, at));
      data = data.subarray(at + 1);
    }
    rest = Buffer.from(data);
  });

  /* The terminal as it stands: output tmux took in before these commands ran is in the copy, and output after them follows
     the copy in order, so nothing shows twice or goes missing. */
  let state = null;
  const copy = {};
  send(`resize-window -t ${target} -x ${cols} -y ${rows}`);
  send(`display-message -p -t ${target} '${FIELDS.map((field) => `#{${field}}`).join(" ")}'`, (out) => {
    state = parseState(out[0] ?? "");
  });
  send(`capture-pane -p -t ${target} -e -J -S -${HISTORY_LINES} -E -1`, (out) => (copy.history = out));
  send(`capture-pane -p -t ${target} -e -J`, (out) => (copy.screen = out));
  send(`capture-pane -p -t ${target} -e -J -a -q`, (out, failed) => {
    copy.saved = failed ? [] : out;
    if (!state?.pane_id) return;
    pane = state.pane_id;
    live = true;
    onData(snapshot(state, copy));
  });

  child.on("close", () => {
    ended = true;
    onExit();
  });
  child.on("error", () => {});
  child.stdin.on("error", () => {});

  return {
    write(bytes) {
      for (const command of keysToCommands(Buffer.from(bytes), pane ?? target)) send(command);
    },
    resize(width, height) {
      send(`resize-window -t ${target} -x ${width} -y ${height}`);
    },
    pause: () => child.stdout.pause(),
    resume: () => child.stdout.resume(),
    close() {
      ended = true;
      child.stdin.end();
      child.kill();
    },
  };
}
