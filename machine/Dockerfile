# The image every Cubs machine boots: Debian, the tools an agent expects, key-only SSH, and the daemon that serves
# the browser's terminals.
FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      openssh-server git tmux curl ca-certificates sudo procps less nano util-linux nftables \
 && rm -rf /var/lib/apt/lists/*

# The libraries Chrome for Testing links against, so a headless browser runs (agent-browser in the Agents list installs
# Chrome itself into ~/.agent-browser). The list is what `ldd` reported missing from Chrome 159 on this base, plus a font
# so pages render text in screenshots. Installed here because the root disk is rebuilt from the image at every start:
# anything a customer adds with apt is gone after a pause. About 29 MB.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      libnss3 libnspr4 libatk1.0-0 libatk-bridge2.0-0 libatspi2.0-0 libcups2 libdbus-1-3 libgbm1 libglib2.0-0 \
      libpango-1.0-0 libcairo2 libx11-6 libxcb1 libxcomposite1 libxdamage1 libxext6 libxfixes3 libxrandr2 \
      libxkbcommon0 libasound2 fonts-liberation \
 && rm -rf /var/lib/apt/lists/*

# The package makes host keys while the image is built, and every machine from the image would share them.
# entrypoint.sh makes each machine its own on first boot.
RUN rm -f /etc/ssh/ssh_host_*

# The node base image ships a user with uid 1000; the customer's user is `ubuntu`, which is what the docs promise.
RUN userdel -r node \
 && useradd -m -u 1000 -s /bin/bash ubuntu \
 && echo 'ubuntu ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/ubuntu \
 && chmod 0440 /etc/sudoers.d/ubuntu \
 && mkdir -p /etc/cubs /run/sshd

WORKDIR /opt/cubs/daemon
COPY daemon/package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY daemon/protocol.mjs daemon/files.mjs daemon/files-worker.mjs daemon/exec.mjs daemon/agents.mjs daemon/backup.mjs daemon/sessions.mjs daemon/ssh.mjs daemon/tls.mjs daemon/tmux-control.mjs daemon/preview.mjs daemon/server.mjs ./

COPY tmux.conf /etc/tmux.conf
COPY sshd.conf /etc/ssh/sshd_config.d/cubs.conf
COPY entrypoint.sh /opt/cubs/entrypoint.sh
COPY outside.nft /opt/cubs/outside.nft
COPY profile-paths.sh /etc/profile.d/cubs-paths.sh
# A file checked out on Windows may carry carriage returns: they make the shebang fail at boot, and in tmux.conf they end
# up in every terminal's TERM ("xterm-256color\r"), which no program finds, so bash treats the terminal as dumb.
RUN for f in /opt/cubs/entrypoint.sh /etc/tmux.conf /etc/ssh/sshd_config.d/cubs.conf /etc/profile.d/cubs-paths.sh; do \
      tr -d '\015' < "$f" > "$f.tmp" && cat "$f.tmp" > "$f" && rm "$f.tmp"; \
    done \
 && chmod +x /opt/cubs/entrypoint.sh

EXPOSE 8080 22
ENTRYPOINT ["/opt/cubs/entrypoint.sh"]
