/**
 * The documentation sidebar, in one place.
 *
 * Every docs page renders this same tree through DocsLayout, and marks the entry
 * whose `href` equals the current path. Keeping it here means a page is added by
 * adding one line, not by editing a sidebar copied into twenty files.
 *
 * Icon keys resolve against the `icons` map in DocsLayout. Hrefs are real routes;
 * `scripts/test-links.mjs` fails the build if one does not resolve, which is the
 * check that keeps the menu honest — a link in the sidebar is a page that exists.
 */
export interface DocsNavItem {
  label: string;
  href: string;
  icon: string;
}

export interface DocsNavGroup {
  title: string | null;
  items: DocsNavItem[];
}

export const docsNav: DocsNavGroup[] = [
  {
    title: null,
    items: [
      { label: "Overview", href: "/docs/", icon: "overview" },
      { label: "Get started", href: "/docs/get-started/", icon: "rocket" },
      { label: "Sign in and keys", href: "/docs/sign-in/", icon: "key" },
      { label: "Find your way around", href: "/docs/tour/", icon: "compass" },
    ],
  },
  {
    title: "Workspace",
    items: [
      { label: "Repos and worktrees", href: "/docs/repos/", icon: "branch" },
      { label: "Files and terminals", href: "/docs/terminals/", icon: "terminal" },
      { label: "The main tab", href: "/docs/screens/", icon: "window" },
      { label: "Previews", href: "/docs/previews/", icon: "globe" },
      { label: "Project tools", href: "/docs/project/", icon: "code" },
    ],
  },
  {
    title: "Your computer",
    items: [
      { label: "Machine", href: "/docs/machine/", icon: "cpu" },
      { label: "Credit and billing", href: "/docs/billing/", icon: "card" },
      { label: "Agents and tools", href: "/docs/agents/", icon: "bot" },
      { label: "SSH", href: "/docs/ssh/", icon: "plug" },
      { label: "Phone app", href: "/docs/phone/", icon: "phone" },
    ],
  },
  {
    title: "Recipes",
    items: [
      { label: "Run an agent overnight", href: "/docs/recipes/overnight/", icon: "moon" },
      { label: "Run agents in parallel", href: "/docs/recipes/parallel/", icon: "columns" },
      { label: "Run an agent on a schedule", href: "/docs/recipes/schedule/", icon: "clock" },
      { label: "Connect your agent accounts", href: "/docs/recipes/connect/", icon: "link" },
      { label: "Drive it from your agent", href: "/docs/recipes/from-agent/", icon: "code" },
    ],
  },
  {
    title: "Reference",
    items: [
      { label: "Keyboard shortcuts", href: "/docs/shortcuts/", icon: "keyboard" },
      { label: "API reference", href: "/docs/api/", icon: "code" },
      { label: "FAQ", href: "/docs/faq/", icon: "help" },
      { label: "Pricing", href: "/pricing/", icon: "tag" },
    ],
  },
];
