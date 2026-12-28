# Read by every login shell (/etc/profile runs /etc/profile.d/*.sh), so a terminal finds programs that install into the
# home folder without touching a shell profile.
#
# ~/.local/bin is where Claude Code, Codex and most agents land. Ubuntu's own ~/.profile adds it only when the folder is
# already there, so a terminal opened while a new computer was still installing them never found `claude`.
case ":$PATH:" in
  *":$HOME/.local/bin:"*) ;;
  *) PATH="$HOME/.local/bin:$PATH" ;;
esac
# Foundry's installer (curl -L https://foundry.paradigm.xyz | bash) puts foundryup, forge, cast, anvil and chisel in
# ~/.foundry/bin and only prints the line to add it to PATH. Read on a copy of this image, 19 Dec 2026.
case ":$PATH:" in
  *":$HOME/.foundry/bin:"*) ;;
  *) PATH="$PATH:$HOME/.foundry/bin" ;;
esac
