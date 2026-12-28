---
title: "GitHub is on Cubs"
description: "Sign in to GitHub once, then clone your repos, push, and open pull requests from the app, without setting up a key."
published: 2026-12-28
order: -31
summary: "Sign in to GitHub once. Then clone your repos, check what changed, and open a pull request from the app, without setting up a key."
---

Getting a repo onto a new computer, and your work back off it, used to start with making a key. On Cubs it now starts with a sign-in.

<video controls playsinline preload="metadata" poster="/news/github-sign-in.jpg" src="/news/github-sign-in.mp4" aria-label="Signing in to GitHub, cloning a repo, reading a change and opening a pull request in the Cubs app"></video>

## Sign in once

Open a computer in the [app](/app/) and choose **GitHub** in the sidebar. Press **Connect GitHub**, then **Choose repos on GitHub** and pick the ones Cubs may use. You can change that choice on GitHub at any time, or disconnect.

## Clone with one press

The repos you picked are listed there. Press **Clone** and the repo lands in the `repos` folder of your computer, ready to open in a terminal.

## Read, then send

**Changes** shows what is different since the last commit, line by line. Tick the files you want to keep and choose:

- **Commit** keeps them on the computer.
- **Commit and push** sends them to GitHub.
- **Open pull request** puts them on a branch of their own and opens the pull request for you.

## Agents push only if you say so

**Let agents on this computer push** is off until you turn it on. It keeps a GitHub key on that computer, for the repos you chose, and anything that runs there can use it. `git push` then works in every terminal, and an agent can open a pull request with `cubs-pr`.

Leave it off and only you can push, from Changes.

GitHub costs nothing extra on Cubs. You pay for the computer, as before. How it works is in the [docs](/docs/project/#github).

Questions: hi@usecubs.com.
