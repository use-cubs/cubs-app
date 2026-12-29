#!/bin/sh
# Close the computer to its neighbours, start key-only SSH, then the terminal daemon in the foreground.
set -eu

# First, before anything listens: outside.nft says who may connect. Not fatal, because a kernel that refused the rules
# would otherwise stop every computer from starting; scripts/smoke-neighbours.mjs checks on real ones that they hold.
nft -f /opt/cubs/outside.nft || echo "[entrypoint] outside.nft was not loaded: other computers can reach this one" >&2

# Host keys are made here, not in the image, so no two machines share one (a shared host key lets one customer
# impersonate another's machine). They are kept on the volume, because the root disk is rebuilt from the image on every
# start: a new host key after each Pause and Start would make every ssh client refuse the computer as an impostor.
HOSTKEYS=/home/ubuntu/.cubs/ssh
mkdir -p "$HOSTKEYS"
chown root:root "$HOSTKEYS"
chmod 700 "$HOSTKEYS"
# ~/.cubs itself is the customer's: the Agents page saves API keys to ~/.cubs/env as the customer's user.
chown ubuntu:ubuntu /home/ubuntu/.cubs
chmod 700 /home/ubuntu/.cubs
if ls "$HOSTKEYS"/ssh_host_*_key >/dev/null 2>&1; then
  cp -p "$HOSTKEYS"/ssh_host_* /etc/ssh/
else
  ssh-keygen -A
  cp -p /etc/ssh/ssh_host_* "$HOSTKEYS"/
fi

# A mounted volume arrives owned by root and empty (apart from lost+found), which hides the image's own home folder.
# Give a first boot the usual dotfiles; a later boot finds them and leaves the customer's files alone.
FIRST_BOOT=0
if [ ! -e /home/ubuntu/.bashrc ]; then
  cp -a /etc/skel/. /home/ubuntu/
  FIRST_BOOT=1
fi
chown ubuntu:ubuntu /home/ubuntu
# The copies above belong to root, and installers and the Agents page add lines to them as the customer's user. On every
# boot, because computers made before this line have them that way too. -h: never what a link points to.
for file in .bashrc .profile .bash_logout; do
  if [ -e "/home/ubuntu/$file" ]; then chown -h ubuntu:ubuntu "/home/ubuntu/$file"; fi
done

# On a first boot only, Claude Code and Codex are installed with each vendor's own installer, the same lines the Agents
# page shows. Both put their program in ~/.local/bin on the volume, so it survives Pause and updates itself, and both
# run as the customer's user, never as root. In the background and at low priority: the terminal is usable at once,
# and a failed download leaves the Install button on the Agents page, with what happened in the log.
if [ "$FIRST_BOOT" = 1 ]; then
  su - ubuntu -c 'mkdir -p ~/.local/state/cubs && setsid nohup nice sh -c "curl -fsSL https://claude.ai/install.sh | bash; curl -fsSL https://chatgpt.com/codex/install.sh | sh" > ~/.local/state/cubs/first-boot-agents.log 2>&1 < /dev/null &' || true
fi

# Backup agent (src/lib/workbench/backup-programs.ts): Codex takes hooks without asking from /etc alone, and /etc is new on
# every start. The copy is the customer's own file, there only while they have this switched on.
CODEX_HOOKS=/home/ubuntu/.cubs/backup/codex-hooks.json
if [ -f "$CODEX_HOOKS" ]; then
  install -D -m 0644 "$CODEX_HOOKS" /etc/codex/hooks.json || echo "[entrypoint] Codex's hooks were not put back" >&2
fi

/usr/sbin/sshd -D -e &

exec node /opt/cubs/daemon/server.mjs
