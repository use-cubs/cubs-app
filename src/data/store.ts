/**
 * Setups made by Cubs, listed first in the Store (src/lib/store/setups.ts).
 *
 * Each script was run end to end on a real Cubs computer before it was added here: installed, started, and checked again
 * after the computer was paused and started (scripts/smoke-store.mjs does the same). Everything installs in the home
 * folder, the only folder kept when a computer is paused. Logos are each project's own, from its GitHub organisation or
 * repository, saved in public/store/.
 *
 * Scripts are kept as raw strings: they contain no backtick and no dollar-brace, which a test checks.
 */
export interface OfficialSetup {
  slug: string;
  name: string;
  summary: string;
  category: "trading" | "agents" | "tools";
  logo: string;
  homepage: string;
  /** What is running afterwards and what to do next. */
  after: string;
  script: string;
}

export const OFFICIAL_SETUPS: OfficialSetup[] = [
  {
    slug: "freqtrade",
    name: "Freqtrade",
    summary: "Open-source crypto trading bot. Installs it, makes a starter strategy and starts paper trading on Kraken.",
    category: "trading",
    logo: "freqtrade.png",
    homepage: "https://www.freqtrade.io",
    after: "The bot is paper trading BTC, ETH and SOL against USD on Kraken, with no money. Settings are in ~/freqtrade/config.json; add exchange keys and set dry_run to false only when you are ready to trade for real. It runs while the computer runs.",
    script: String.raw`#!/usr/bin/env bash
# Freqtrade: an open-source crypto trading bot (https://www.freqtrade.io).
# Installs it in your home folder, makes a starter strategy and a paper-trading config, then starts the bot.
# Paper trading (dry run) uses no money. To trade for real, add your exchange keys to ~/freqtrade/config.json
# and set "dry_run" to false. Freqtrade's own docs explain every setting.
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"

echo "==> 1/4  uv, to install Python apps in your home folder"
command -v uv >/dev/null 2>&1 || curl -LsSf https://astral.sh/uv/install.sh | sh

echo "==> 2/4  Freqtrade (a few minutes the first time)"
uv tool install --python 3.12 freqtrade

echo "==> 3/4  A folder, a starter strategy and a paper-trading config in ~/freqtrade"
mkdir -p "$HOME/freqtrade"
cd "$HOME/freqtrade"
freqtrade create-userdir --userdir user_data >/dev/null
[ -f user_data/strategies/CubsStarter.py ] || freqtrade new-strategy --strategy CubsStarter --userdir user_data >/dev/null
if [ ! -f config.json ]; then
cat > config.json <<'JSON'
{
  "max_open_trades": 3,
  "stake_currency": "USD",
  "stake_amount": "unlimited",
  "tradable_balance_ratio": 0.99,
  "dry_run": true,
  "dry_run_wallet": 1000,
  "trading_mode": "spot",
  "timeframe": "5m",
  "exchange": {
    "name": "kraken",
    "key": "",
    "secret": "",
    "pair_whitelist": ["BTC/USD", "ETH/USD", "SOL/USD"]
  },
  "pairlists": [{ "method": "StaticPairList" }],
  "entry_pricing": { "price_side": "same", "use_order_book": true, "order_book_top": 1 },
  "exit_pricing": { "price_side": "same", "use_order_book": true, "order_book_top": 1 },
  "bot_name": "cubs-freqtrade",
  "initial_state": "running",
  "internals": { "process_throttle_secs": 5 }
}
JSON
fi

echo "==> 4/4  Starting the bot in paper-trading mode. It keeps running when you close this tab."
echo "    Stop it with Ctrl+C. Start it again with:"
echo "    cd ~/freqtrade && freqtrade trade --config config.json --strategy CubsStarter"
exec freqtrade trade --config config.json --strategy CubsStarter
`,
  },
  {
    slug: "octobot",
    name: "OctoBot",
    summary: "Open-source crypto trading bot with a web dashboard. Installs it and starts it on port 5001.",
    category: "trading",
    logo: "octobot.png",
    homepage: "https://www.octobot.cloud",
    after: "OctoBot is running with its dashboard on port 5001: open it from Previews on this computer. It paper trades until you add an exchange in the dashboard. It runs while the computer runs.",
    script: String.raw`#!/usr/bin/env bash
# OctoBot: an open-source crypto trading bot with a web dashboard (https://www.octobot.cloud).
# Installs it in your home folder and starts it. Its dashboard is on port 5001: open it from the Previews
# button on this computer. It starts in paper trading (no money) until you add an exchange in the dashboard.
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"

echo "==> 1/3  uv, to install Python apps in your home folder"
command -v uv >/dev/null 2>&1 || curl -LsSf https://astral.sh/uv/install.sh | sh

echo "==> 2/3  OctoBot (a few minutes the first time)"
uv tool install --python 3.12 octobot

echo "==> 3/3  Starting OctoBot in ~/octobot. Its dashboard is on port 5001: open it from Previews."
echo "    It keeps running when you close this tab. Stop it with Ctrl+C. Start it again with:"
echo "    cd ~/octobot && OctoBot"
mkdir -p "$HOME/octobot"
cd "$HOME/octobot"
exec OctoBot
`,
  },
  {
    slug: "elizaos",
    name: "ElizaOS",
    summary: "Open-source framework for AI agents that chat, post and act on-chain. Installs it and makes a new agent project.",
    category: "agents",
    logo: "elizaos.png",
    homepage: "https://elizaos.ai",
    after: "Your agent project is in ~/my-agent. Put a model key (OPENAI_API_KEY or ANTHROPIC_API_KEY) in ~/my-agent/.env, then run: cd ~/my-agent && elizaos start",
    script: String.raw`#!/usr/bin/env bash
# ElizaOS: an open-source framework for AI agents that chat, post and act on-chain (https://elizaos.ai).
# Installs Bun and the elizaos command in your home folder, then makes a new agent project in ~/my-agent.
set -euo pipefail

echo "==> 1/3  Bun, the JavaScript runtime ElizaOS uses"
if ! command -v bun >/dev/null 2>&1 && [ ! -x "$HOME/.bun/bin/bun" ]; then
  # Bun's installer unpacks a zip. unzip is only needed for this step, so it is fine that it is gone after a pause.
  command -v unzip >/dev/null 2>&1 || { sudo apt-get update -qq && sudo apt-get install -y -qq unzip >/dev/null; }
  curl -fsSL https://bun.sh/install | bash
fi
export PATH="$HOME/.bun/bin:$PATH"

echo "==> 2/3  The elizaos command"
bun install -g @elizaos/cli
# ~/.bun/bin is only on the PATH of interactive terminals. ~/.local/bin is on every shell's PATH, API calls included.
mkdir -p "$HOME/.local/bin"
ln -sf "$HOME/.bun/bin/bun" "$HOME/.local/bin/bun"
ln -sf "$HOME/.bun/bin/elizaos" "$HOME/.local/bin/elizaos"

echo "==> 3/3  A new agent project in ~/my-agent"
cd "$HOME"
[ -d my-agent ] || elizaos create my-agent --yes
echo
echo "Done. Next:"
echo "  1. Add a model key: open ~/my-agent/.env and set OPENAI_API_KEY or ANTHROPIC_API_KEY."
echo "  2. Start the agent:  cd ~/my-agent && elizaos start"
`,
  },
];
