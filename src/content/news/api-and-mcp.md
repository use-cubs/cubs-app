---
title: "The Cubs API and MCP server"
description: "Make API keys in Settings, then drive Cubs computers from your own code over the REST API, or from Claude Code, Cursor and VS Code over MCP."
published: 2026-12-19
order: -6
summary: "Cubs now has a REST API and an MCP server. With an API key, a script or an AI agent can make computers, start and pause them, run commands and read and write files."
---

Everything you can do with a Cubs computer in the app, your code and your agents can now do too. Make an API key in the app under Settings, API keys, and you get two ways in:

- **The REST API** at `usecubs.com/api/v1`, for your own scripts and services.
- **The MCP server** at `usecubs.com/mcp`, for Claude Code, Cursor, VS Code and any other MCP client.

Both do the same things: list your computers, make one, start and pause it, run a shell command and get its output back, list a folder, read a file and write one.

**Adding it to Claude Code** is one command, which the app shows with your key filled in when you make it:

```
claude mcp add --transport http cubs https://usecubs.com/mcp --header "Authorization: Bearer cubs_YOUR_KEY"
```

Then ask in plain words: "start my build-box computer, clone my repo into ~/app, run the tests and tell me what fails, then pause it." The agent works on a real Linux computer that keeps running after it finishes, not on your laptop.

**Keys come in two kinds.** A full-access key can do everything. A read-only key can list computers and read files, but it cannot start, pause, delete, run commands or write. Give a read-only key to anything that only needs to look.

**What we built in to keep it safe:**

- A key is shown once. We store only a hash of it, and you can revoke it from Settings at any time; it stops working on the next request.
- A key cannot make another key. Keys are made and revoked only while signed in to the app.
- Deleting a computer through the API needs its name, so a confused agent cannot delete the wrong one by id.
- Each key is limited to 120 requests a minute, and an account to four commands running at once.
- MCP clients are told which tools change things, so the ones that ask before risky actions ask before running a command, writing a file or deleting a computer.

Commands and file writes need computers made from today on. On an older computer they answer with a clear message, and everything else works. Make a new computer, or write to hi@usecubs.com and we will update yours.

The full reference, with every endpoint, error and limit, is in the docs: [API and MCP](/docs/api/).
