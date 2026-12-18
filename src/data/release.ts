/**
 * The desktop app, as data.
 *
 * Built by desktop/mac/build.sh and served by Caddy from /srv/cubs-downloads on the
 * VPS (the zip is not in git). The download page reads this file: while `url` is
 * empty the native card is hidden; filled in, it shows the download with this name,
 * size and checksum. To ship a new build: run build.sh, copy the zip to the VPS, and
 * change the four values below to what build.sh printed.
 *
 * The build is signed ad hoc, not with an Apple Developer ID, so macOS asks once
 * before it opens it. The download page says how.
 */
export const release = {
  url: "/downloads/Cubs-1.0.0-mac-arm64.zip",
  version: "1.0.0",
  sizeMb: 115,
  sha256: "07e805f88c20547aaba8a3c112ed22288b094f0e64065d8336a09026b0b80f1c",
  platform: "macOS 13 or later, Apple Silicon",
};

export const isLive = release.url !== "" && release.version !== "";

/** The file name the browser saves, taken from the URL so the two cannot differ. */
export const releaseFile = release.url.split("/").pop() ?? "";
