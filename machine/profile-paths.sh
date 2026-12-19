# Read by every login shell (/etc/profile runs /etc/profile.d/*.sh), so a terminal finds programs that install into the
# home folder without touching a shell profile.
#
# Foundry's installer (curl -L https://foundry.paradigm.xyz | bash) puts foundryup, forge, cast, anvil and chisel in
# ~/.foundry/bin and only prints the line to add it to PATH. Read on a copy of this image, 19 Dec 2026.
case ":$PATH:" in
  *":$HOME/.foundry/bin:"*) ;;
  *) PATH="$PATH:$HOME/.foundry/bin" ;;
esac
