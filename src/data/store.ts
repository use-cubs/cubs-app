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

echo "==> 2/4  Freqtrade (a few minutes the first time, more while another app is being installed)"
# uv installs one app at a time and gives up after 5 minutes of waiting. Wait up to an hour.
export UV_LOCK_TIMEOUT=3600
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

echo "==> 2/3  OctoBot (a few minutes the first time, more while another app is being installed)"
# uv installs one app at a time and gives up after 5 minutes of waiting. Wait up to an hour.
export UV_LOCK_TIMEOUT=3600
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
    after: "Your agent project is in ~/my-agent. Put one model key (OPENROUTER_API_KEY, OPENAI_API_KEY or ANTHROPIC_API_KEY) in ~/my-agent/.env, then run: cd ~/my-agent && elizaos start. Its chat and HTTP API are on port 3000: open it from Previews.",
    script: String.raw`#!/usr/bin/env bash
# ElizaOS: an open-source framework for AI agents that chat, post and act on-chain (https://elizaos.ai).
# Installs Bun and the elizaos command in your home folder, then makes a new agent project in ~/my-agent
# that answers through its HTTP API and works with an OpenRouter, OpenAI or Anthropic key.
set -euo pipefail

echo "==> 1/4  Bun, the JavaScript runtime ElizaOS uses"
if ! command -v bun >/dev/null 2>&1 && [ ! -x "$HOME/.bun/bin/bun" ]; then
  # Bun's installer unpacks a zip. unzip is only needed for this step, so it is fine that it is gone after a pause.
  command -v unzip >/dev/null 2>&1 || { sudo apt-get update -qq && sudo apt-get install -y -qq unzip >/dev/null; }
  curl -fsSL https://bun.sh/install | bash
fi
export PATH="$HOME/.bun/bin:$PATH"

echo "==> 2/4  The elizaos command"
# A second run finds the elizaos made below in bun's folder, and bun will not install over it.
rm -f "$HOME/.bun/bin/elizaos"
bun install -g @elizaos/cli@1
# ~/.bun/bin is only on the PATH of interactive terminals. ~/.local/bin is on every shell's PATH, API calls included.
mkdir -p "$HOME/.local/bin"
ln -sf "$HOME/.bun/bin/bun" "$HOME/.local/bin/bun"
# Run from an agent project, the home folder's elizaos cannot load the project's plugins, so the agent starts
# with no model. This elizaos runs the project's own copy when there is one, and the home folder's copy elsewhere.
rm -f "$HOME/.local/bin/elizaos"
cat > "$HOME/.local/bin/elizaos" <<'WRAPPER'
#!/usr/bin/env bash
d="$PWD"
while [ "$d" != "/" ]; do
  if [ -x "$d/node_modules/.bin/elizaos" ]; then exec "$d/node_modules/.bin/elizaos" "$@"; fi
  d="$(dirname "$d")"
done
exec "$HOME/.bun/install/global/node_modules/@elizaos/cli/dist/index.js" "$@"
WRAPPER
chmod +x "$HOME/.local/bin/elizaos"
ln -sf "$HOME/.local/bin/elizaos" "$HOME/.bun/bin/elizaos"

echo "==> 3/4  A new agent project in ~/my-agent"
cd "$HOME"
[ -d my-agent ] || elizaos create my-agent --yes
cd "$HOME/my-agent"

echo "==> 4/4  Model plugins and HTTP replies"
# The project only ships the Ollama plugin. Adding these to the project lets the agent load the one that matches
# your key. When elizaos tries to fetch a missing plugin at start, it installs it where the agent cannot load it.
bun add @elizaos/plugin-openrouter@1 @elizaos/plugin-openai@1 @elizaos/plugin-anthropic@1
# The generated .env has no newline at the end, so a key added on the last line would join the line above it.
[ -f .env ] || touch .env
[ -z "$(tail -c 1 .env)" ] || echo >> .env
# Messages sent through the HTTP sessions API reach the agent as a group chat, and the agent then often decides
# not to answer. This makes it always answer them. Discord and Telegram groups keep the normal rules.
if ! grep -q "ALWAYS_RESPOND_SOURCES" src/character.ts; then
  if grep -q "^    secrets: {},$" src/character.ts; then
    sed -i "s|^    secrets: {},$|    secrets: {},\n    // Always answer messages sent through the HTTP API (sessions), not only DMs.\n    ALWAYS_RESPOND_SOURCES: 'user',|" src/character.ts
  else
    echo "Note: could not add ALWAYS_RESPOND_SOURCES to src/character.ts. Add it under settings if HTTP messages get no answer."
  fi
fi
bun run build

echo
echo "Done. Next:"
echo "  1. Add one model key: open ~/my-agent/.env and set OPENROUTER_API_KEY, OPENAI_API_KEY or ANTHROPIC_API_KEY."
echo "  2. Start the agent:  cd ~/my-agent && elizaos start"
echo "  3. Chat with it on port 3000 from Previews, or over HTTP: POST /api/messaging/sessions, then POST /api/messaging/sessions/<id>/messages."
`,
  },
  {
    slug: "n8n",
    name: "n8n",
    summary: "Workflow automation with a visual editor and AI agent nodes, on port 5678. Large: it installs in about 5 minutes on 2 vCPU, and in about 40 on 1.",
    category: "tools",
    logo: "n8n.png",
    homepage: "https://n8n.io",
    after: "n8n is running with its editor on port 5678: open it from Previews on this computer and make your owner account. Workflows are saved in ~/.n8n. It runs while the computer runs.",
    script: String.raw`#!/usr/bin/env bash
# n8n: workflow automation with a visual editor (https://n8n.io). n8n is fair-code under its Sustainable Use License.
# Installs it in your home folder and starts it. Its editor is on port 5678: open it from the Previews button
# on this computer and make your owner account. Workflows and settings are kept in ~/.n8n.
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"

echo "==> 1/2  n8n (a few minutes the first time)"
[ "$(nproc)" -gt 1 ] || echo "    This computer has 1 vCPU, and n8n is a large app: here it takes about 40 minutes. With 2 vCPU it takes about 5."
command -v n8n >/dev/null 2>&1 || npm install -g --prefix "$HOME/.local" --no-audit --no-fund n8n

echo "==> 2/2  Starting n8n. Its editor is on port 5678: open it from Previews."
echo "    It keeps running when you close this tab. Stop it with Ctrl+C. Start it again with:  n8n start"
export N8N_PORT=5678
exec n8n start
`,
  },
  {
    slug: "jupyterlab",
    name: "JupyterLab",
    summary: "Notebooks for data and market research, with pandas, matplotlib and ccxt for exchange data. Starts on port 8888.",
    category: "tools",
    logo: "jupyterlab.png",
    homepage: "https://jupyter.org",
    after: "JupyterLab is running on port 8888: open it from Previews on this computer and sign in with the token in ~/.cubs/jupyter-token. A starter notebook that reads the BTC price is in ~/notebooks. It runs while the computer runs.",
    script: String.raw`#!/usr/bin/env bash
# JupyterLab: notebooks for code, data and charts (https://jupyter.org).
# Installs it in your home folder with pandas, matplotlib and ccxt (prices and order books from most exchanges),
# adds a starter notebook in ~/notebooks and starts JupyterLab on port 8888: open it from the Previews button.
# It asks for a token: yours is saved in ~/.cubs/jupyter-token.
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"

echo "==> 1/4  uv, to install Python apps in your home folder"
command -v uv >/dev/null 2>&1 || curl -LsSf https://astral.sh/uv/install.sh | sh

echo "==> 2/4  JupyterLab, pandas, matplotlib and ccxt (a few minutes the first time, more while another app is being installed)"
# uv installs one app at a time and gives up after 5 minutes of waiting. Wait up to an hour.
export UV_LOCK_TIMEOUT=3600
uv tool install --python 3.12 jupyterlab --with ipykernel --with pandas --with matplotlib --with ccxt

echo "==> 3/4  A sign-in token and a starter notebook"
mkdir -p "$HOME/.cubs" "$HOME/notebooks"
TOKEN_FILE="$HOME/.cubs/jupyter-token"
[ -s "$TOKEN_FILE" ] || head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$TOKEN_FILE"
chmod 600 "$TOKEN_FILE"
TOKEN=$(cat "$TOKEN_FILE")
if [ ! -f "$HOME/notebooks/btc-price.ipynb" ]; then
cat > "$HOME/notebooks/btc-price.ipynb" <<'NOTEBOOK'
{
 "cells": [
  {"cell_type": "markdown", "metadata": {}, "source": ["# BTC price from Kraken\n", "ccxt reads public market data from most exchanges, no account needed."]},
  {"cell_type": "code", "execution_count": null, "metadata": {}, "outputs": [], "source": [
   "import ccxt\n",
   "import pandas as pd\n",
   "\n",
   "kraken = ccxt.kraken()\n",
   "candles = kraken.fetch_ohlcv(\"BTC/USD\", timeframe=\"1h\", limit=48)\n",
   "df = pd.DataFrame(candles, columns=[\"time\", \"open\", \"high\", \"low\", \"close\", \"volume\"])\n",
   "df[\"time\"] = pd.to_datetime(df[\"time\"], unit=\"ms\")\n",
   "df.plot(x=\"time\", y=\"close\", title=\"BTC/USD, last 48 hours\")"
  ]}
 ],
 "metadata": {"kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"}},
 "nbformat": 4,
 "nbformat_minor": 5
}
NOTEBOOK
fi

echo "==> 4/4  Starting JupyterLab on port 8888. Open it from Previews and sign in with this token:"
echo "    $TOKEN"
echo "    (also saved in ~/.cubs/jupyter-token). It keeps running when you close this tab. Stop it with Ctrl+C."
cd "$HOME/notebooks"
exec jupyter-lab --no-browser --ip 127.0.0.1 --port 8888 --ServerApp.allow_remote_access=True --IdentityProvider.token="$TOKEN"
`,
  },
  {
    slug: "uptime-kuma",
    name: "Uptime Kuma",
    summary: "Watches your websites, APIs and bots, and alerts you on Telegram, Discord or email when one goes down. Starts on port 3001.",
    category: "tools",
    logo: "uptime-kuma.png",
    homepage: "https://uptime.kuma.pet",
    after: "Uptime Kuma 2.5.13 is running on port 3001: open it from Previews on this computer, pick SQLite and make your account. Its data is in ~/uptime-kuma/data. It runs while the computer runs.",
    script: String.raw`#!/usr/bin/env bash
# Uptime Kuma: a self-hosted monitor for websites, APIs, ports and bots (https://github.com/louislam/uptime-kuma).
# Installs version 2.5.13, the newest stable release that runs on this computer's Node.js 22, in ~/uptime-kuma
# and starts it on port 3001: open it from the Previews button, pick SQLite and make your account.
set -euo pipefail

echo "==> 1/3  Uptime Kuma 2.5.13"
cd "$HOME"
[ -d uptime-kuma ] || git clone --quiet --depth 1 --branch 2.5.13 https://github.com/louislam/uptime-kuma.git
cd uptime-kuma

echo "==> 2/3  Its packages and web app (a few minutes the first time)"
[ -d node_modules ] || npm ci --omit dev --no-audit --no-fund
[ -f dist/index.html ] || npm run download-dist

echo "==> 3/3  Starting Uptime Kuma on port 3001. Open it from Previews."
echo "    It keeps running when you close this tab. Stop it with Ctrl+C. Start it again with:"
echo "    cd ~/uptime-kuma && node server/server.js"
export UPTIME_KUMA_PORT=3001
exec node server/server.js
`,
  },
];
