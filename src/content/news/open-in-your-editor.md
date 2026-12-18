---
title: Open a computer in VS Code, Cursor or Claude
description: Open your Cubs computer from VS Code, Cursor or the Claude app. One command sets up your PC, then every button opens the machine directly.
published: 2026-12-14
order: 3
summary: One command sets up your PC. After that, VS Code, Cursor and Claude open your Cubs computer directly.
---

Each computer now has **VS Code**, **Cursor** and **Claude** buttons. They open the machine in that app over SSH, so you edit files on the computer itself.

## Set up once

The first time, Cubs shows one command for your PC: PowerShell on Windows, a shell line on Mac and Linux. It creates an SSH key for Cubs and adds your computer to your SSH config. Nothing else on your PC changes.

After that the buttons open the machine straight away. Cubs remembers which PC is set up, so the computer's page says where it is ready.

## Plain SSH too

You can also connect from any terminal. The [SSH docs](/docs/ssh/) show the command and how to add your own key.
