/**
 * The small drawings in the workspace: pane headers, the sidebar's tree, row buttons. One place, so a terminal looks the same
 * in its pane, its tab and the sidebar. Made with DOM calls from fixed path data, never from text.
 */

const NS = "http://www.w3.org/2000/svg";

const PATHS = {
  shell: ["M3 4l4 4-4 4", "M8.5 12.5h4.5"],
  agent: ["M8 2l1.4 3.6L13 7l-3.6 1.4L8 12l-1.4-3.6L3 7l3.6-1.4z"],
  server: ["M9 2L4 9h4l-1 5 5-7H8z"],
  repo: ["M2 4.5a1 1 0 0 1 1-1h3l1.5 1.5H13a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z"],
  file: ["M4 2h5l3 3v9H4z", "M9 2v3h3"],
  web: ["M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2z", "M2 8h12", "M8 2c2 2 2 10 0 12", "M8 2c-2 2-2 10 0 12"],
  rename: ["M10.5 3.5l2 2L6 12l-2.5.5L4 10z"],
  close: ["M4 4l8 8", "M12 4l-8 8"],
  chevron: ["M6 4l4 4-4 4"],
  plus: ["M8 3v10", "M3 8h10"],
  options: ["M3 5h10", "M3 11h10", "M6 3v4", "M10 9v4"],
  edit: ["M4 2h5l3 3v4", "M9 2v3h3", "M4 2v12h3", "M12.5 9.5l1.5 1.5-4 4H8.5V13.5z"],
  home: ["M2.5 7.5L8 3l5.5 4.5", "M4 6.5V13h8V6.5"],
  branch: ["M5 3v10", "M11 3a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z", "M5 13a1.5 1.5 0 1 0 0-3", "M11 6c0 3-6 2-6 5"],
} as const;

export type IconName = keyof typeof PATHS;

/** A 16px line drawing. The caller sizes it with CSS (`.ico`, `.rp__glyph`, ...). */
export function drawIcon(name: IconName, className = "ico"): SVGElement {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.3");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const d of PATHS[name]) {
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

/** A logo copied from its row on Agents & Tools, by catalog id or by the program it runs as; null when the page has none. */
function agentLogo(agentId: string | undefined, bin: string | undefined): Element | null {
  const row = agentId
    ? document.querySelector(`[data-agent-row][data-agent-id="${CSS.escape(agentId)}"]`)
    : bin
      ? document.querySelector(`[data-agent-row][data-bin="${CSS.escape(bin)}"]`)
      : null;
  const mark = row?.querySelector(".arow__tile")?.firstElementChild;
  if (!mark) return null;
  const wrap = document.createElement("span");
  wrap.className = "mark";
  wrap.setAttribute("aria-hidden", "true");
  const copy = mark.cloneNode(true) as Element;
  copy.removeAttribute("id");
  wrap.append(copy);
  return wrap;
}

/** Whether the page lists an agent that runs as this program. */
export const isAgentBin = (bin: string): boolean => bin !== "" && document.querySelector(`[data-agent-row][data-bin="${CSS.escape(bin)}"]`) !== null;

/**
 * A small square for a terminal in the sidebar, drawn from what it is now (see `lookOf`): the agent's own logo, a globe for
 * a dev server that listens, a page with a pencil for an editor, a bolt for a server that has not opened a port yet, and a
 * prompt for a shell. Each sits on a tile of its own colour so the list can be read at a glance.
 */
export function lookMark(look: { icon: "agent" | "web" | "edit" | "server" | "shell"; bin?: string }, agentId: string | undefined): Element {
  const tile = document.createElement("span");
  tile.setAttribute("aria-hidden", "true");
  if (look.icon === "agent") {
    const logo = agentLogo(look.bin ? undefined : agentId, look.bin) ?? agentLogo(agentId, undefined);
    if (logo) {
      tile.className = "tile tile--logo";
      tile.append(logo);
      return tile;
    }
  }
  const drawing: IconName = look.icon === "web" ? "web" : look.icon === "edit" ? "edit" : look.icon === "server" ? "server" : look.icon === "agent" ? "agent" : "shell";
  tile.className = `tile tile--${look.icon}`;
  tile.append(drawIcon(drawing, "tile__ico"));
  return tile;
}

