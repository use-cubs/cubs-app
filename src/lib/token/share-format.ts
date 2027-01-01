/** How the pages about holders' trading fees write ETH, $CUBS and the time left. Runs in the browser and on the server. */

/** Wei as ETH: three digits that matter, so 0.0437 and 0.0000181 both read well. */
export function fmtEth(wei: string | bigint): string {
  const eth = Number(wei) / 1e18;
  if (!(eth > 0)) return "0 ETH";
  const decimals = Math.min(12, Math.max(3, 2 - Math.floor(Math.log10(eth))));
  return `${eth.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: decimals })} ETH`;
}

/** A token amount from its smallest unit, rounded down: whole from 100 up, with two decimals below, where they still say something. */
export function fmtWhole(amount: string | bigint, decimals = 18): string {
  const tokens = Number(amount) / 10 ** decimals;
  const factor = tokens < 100 ? 100 : 1;
  return (Math.floor(tokens * factor) / factor).toLocaleString("en-US");
}

/** "05:12:00" until then, and "00:00:00" once it has passed. */
export function timeLeft(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(seconds / 3600))}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
}

/** Whether the payout of `due` is on its way: it starts two minutes after its time, and one that fails is tried again ten minutes later. */
export const onItsWay = (due: number, now: number, listed: boolean) => !listed && now >= due && now < due + 15 * 60_000;
