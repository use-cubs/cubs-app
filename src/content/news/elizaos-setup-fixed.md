---
title: "ElizaOS from the Store now answers over HTTP"
description: "The ElizaOS setup in the Store now works with OpenRouter, OpenAI or Anthropic keys and answers messages sent through its HTTP API."
published: 2026-12-21
order: -11
summary: "The ElizaOS setup now works with an OpenRouter, OpenAI or Anthropic key, and the agent answers messages sent through its HTTP API with nothing turned off."
---

A user tested ElizaOS from [the Store](/store/) and wrote up what they found: to get the agent answering over HTTP, they had to turn off its bootstrap plugin. We reproduced it and fixed the setup. Thanks for the honest write-up.

## What was wrong

- **The model plugin didn't load.** The new project only came with the Ollama plugin. With an OpenRouter key, ElizaOS tried to fetch the OpenRouter plugin at start, put it where the agent couldn't load it, and started with no model.
- **HTTP messages often got no answer.** Messages sent through the sessions API reach the agent as a group chat, so it first asks the model whether to reply, and often decides not to.
- **A key added at the end of .env could be lost.** The generated file had no newline at the end, so a key added on the last line joined the line above it.

## What the setup does now

- Adds the OpenRouter, OpenAI and Anthropic plugins to the project, so whichever key you add is picked up.
- Makes the agent always answer messages sent through its HTTP API. Discord and Telegram groups keep ElizaOS's normal rules.
- Fixes the end of .env, and makes `elizaos start` use the project's own copy of ElizaOS.

The bootstrap plugin stays on, so memory and actions work as ElizaOS intends.

## If you already ran it

Run the ElizaOS setup from the Store again. It keeps your `~/my-agent` project and its `.env`, and adds the fixes. Then:

```
cd ~/my-agent && elizaos start
```
