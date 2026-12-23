/** How the pages about holders' trading fees write ETH and the time left. Runs in the browser. */

/** Wei as ETH: three digits that matter, so 0.0437 and 0.0000181 both read well. */
export function fmtEth(wei: string): string {
  const eth = Number(wei) / 1e18;
  if (!(eth > 0)) return "0 ETH";
  const decimals = Math.min(12, Math.max(3, 2 - Math.floor(Math.log10(eth))));
  return `${eth.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: decimals })} ETH`;
}

/** "05:12:00" until then, and "00:00:00" once it has passed. */
export function timeLeft(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(seconds / 3600))}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
}
