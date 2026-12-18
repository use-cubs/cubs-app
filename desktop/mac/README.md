# Cubs for Mac

The Cubs web app in its own window for Apple Silicon Macs (Electron). It loads https://usecubs.com/app/; nothing of the
product runs locally.

## Build

On Linux (no Mac or Xcode needed), with curl, unzip, zip, python3 and sha256sum:

```sh
sh desktop/mac/build.sh /tmp/cubs-mac
```

It prints the zip's name, size and SHA-256 and writes `signature.txt` beside it. Electron and rcodesign are pinned and
checked against their published checksums. Build on a throwaway machine, not on the shared VPS.

## Publish

1. `scp` the zip to the VPS at `/srv/cubs-downloads/`. Caddy serves it at `/downloads/<name>` (`deploy/Caddyfile.cubs`).
   It is never committed.
2. Set `url`, `version`, `sizeMb` and `sha256` in `src/data/release.ts`. `/getcubs/` shows the card from those;
   `test:pages` and `test:links` check the page against them.
3. For a new version, bump `version` in `app/package.json` first.

## What the app does differently from a browser tab

- Only usecubs.com and preview hosts (`*.preview.usecubs.com`) open inside it. Anything else, and `vscode:`, `cursor:`,
  `claude:` and `mailto:` links, open in the default app.
- Sign-in: a link asked for from the app carries `app=mac`. Opened in a browser, it shows an Open Cubs page that hands
  the link to the app (`cubs://signin?link=`), which signs in there. The app accepts only
  `https://usecubs.com/api/auth/callback` links from that scheme.
- Downloads go to `~/Downloads`. Closing the window keeps the app running, as Mac apps do.

## Limits

Signed ad hoc, not notarized: that needs an Apple Developer ID. The first open is stopped by macOS; System Settings >
Privacy & Security > Open Anyway lets it through once. `/getcubs/` says so.
