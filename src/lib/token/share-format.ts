/** How the pages about holders' trading fees write ETH and the time left. Runs in the browser. */

/** Wei as ETH: three digits that matter, so 0.0437 and 0.0000181 both read well. */
export function fmtEth(wei: string): string {
  const eth = Number(wei) / 1e18;
  if (!(eth > 0)) return "0 ETH";
  const decimals = Math.min(12, Math.max(3, 2 - Math.floor(Math.log10(eth))));
  return `${eth.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: decimals })} ETH`;
}

/** "5h 12m" until then, and "0m" once it has passed. */
export function timeLeft(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.ceil((Date.parse(iso) - now) / 60_000));
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
}
