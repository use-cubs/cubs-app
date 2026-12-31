/**
 * Paying an exact amount of $CUBS from a wallet: a dialog (src/components/ExactPay.astro) for an idea in The Den and for feeding a cub.
 *
 * The digits after the point are how the server knows whose payment it is, so the amount is shown, copied and sent exactly as it came.
 */
import { addr, encodeCall, fmtTokens, Wallet, walletError, word, type Provider } from "../lib/token/evm-client.ts";
import { copyText } from "./clipboard.ts";

export interface Owed { id: string; payAmount: string; payAddress: string; expiresAt: string; worthMicro: number; status: string; txHash: string | null }

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const left = (ms: number): string => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

export class ExactPay<T extends Owed> {
  readonly dialog: HTMLDialogElement;
  private readonly look: (id: string) => Promise<T | null>;
  private readonly arrived: (order: T) => string | null;
  private readonly wallet: Wallet | null;
  private order: T | null = null;

  /** `look` asks the server about an order. `arrived` says what a payment did, or null while it has not arrived. */
  constructor(dialog: HTMLDialogElement, look: (id: string) => Promise<T | null>, arrived: (order: T) => string | null) {
    const ethereum = (window as unknown as { ethereum?: Provider }).ethereum;
    this.dialog = dialog;
    this.look = look;
    this.arrived = arrived;
    this.wallet = ethereum ? new Wallet(ethereum, dialog.dataset.rpc!, dialog.dataset.explorer!) : null;
    this.at<HTMLButtonElement>("wallet").addEventListener("click", () => void this.send());
    for (const button of dialog.querySelectorAll<HTMLButtonElement>("[data-pay-copy]")) button.addEventListener("click", async () => {
      const was = button.textContent;
      button.textContent = await copyText(this.at(button.dataset.payCopy!).textContent ?? "").then(() => "Copied", () => "Select it");
      setTimeout(() => { button.textContent = was; }, 1500);
    });
    dialog.addEventListener("close", () => { this.order = null; });
    dialog.addEventListener("click", (event) => { if (event.target === dialog || (event.target as HTMLElement).closest("[data-pay-close]")) dialog.close(); });
  }

  at<E extends HTMLElement>(name: string): E { return this.dialog.querySelector<E>(`[data-pay-${name}]`)!; }
  say(text: string): void { this.at("said").textContent = text; }

  /** Show a step, and the dialog with it. */
  step(name: "pick" | "pay" | "paid"): void {
    for (const part of this.dialog.querySelectorAll<HTMLElement>("[data-pay-step]")) part.hidden = part.dataset.payStep !== name;
    this.say("");
    if (!this.dialog.open) this.dialog.showModal();
  }

  /** Ask for this payment and wait for it. Answers the order once it has arrived, or null when its time is up or the dialog is closed. */
  async take(order: T): Promise<T | null> {
    this.order = order;
    this.at("exact").textContent = order.payAmount;
    this.at("address").textContent = order.payAddress;
    this.at("worth").textContent = `about $${(order.worthMicro / 1e6).toFixed(2)}`;
    const button = this.at<HTMLButtonElement>("wallet"), clock = this.at("left"), until = Date.parse(order.expiresAt);
    button.hidden = !this.wallet;
    button.disabled = false;
    this.step("pay");
    const ticking = setInterval(() => { clock.textContent = left(until - Date.now()); }, 500);
    try {
      /* Longer than it is open for: a payment sent in the last minute is still taken (GRACE_MS in src/lib/billing/turbo.ts). */
      while (Date.now() < until + 11 * 60_000) {
        await wait(4000);
        const now = await this.look(order.id).catch(() => null);
        if (this.order !== order) return null;
        const did = now ? this.arrived(now) : null;
        if (now && did !== null) {
          this.at("done").textContent = did;
          this.at<HTMLAnchorElement>("tx").href = `${this.dialog.dataset.explorer}/tx/${now.txHash}`;
          this.step("paid");
          return now;
        }
        if (now?.status === "expired") { this.say("The time for this amount is up. Close this and start again. Do not send it now."); return null; }
      }
      return null;
    } finally {
      clearInterval(ticking);
    }
  }

  private async send(): Promise<void> {
    const { wallet, order } = this, button = this.at<HTMLButtonElement>("wallet"), { token, decimals } = this.dialog.dataset;
    if (!wallet || !order) return;
    button.disabled = true;
    try {
      await wallet.connect();
      const places = Number(decimals), [whole, tail = ""] = order.payAmount.split("."), value = BigInt(whole! + tail.padEnd(places, "0"));
      const has = await wallet.call(token!, encodeCall("70a08231", [addr(wallet.account)]));
      if (has < value) throw new Error(`This wallet has ${fmtTokens(has, places)} $CUBS, which is not enough.`);
      await wallet.send(token!, encodeCall("a9059cbb", [addr(order.payAddress), word(value)]), "Payment", (text) => this.say(text));
      this.say("Sent. Looking for it on the chain…");
    } catch (error) {
      this.say(walletError(error));
      button.disabled = false;
    }
  }
}
