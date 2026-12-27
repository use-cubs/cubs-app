/** What the plans are and what they cost, from brand.config.ts. No database, so the pages can use it too. */
import { brand } from "../../../brand.config.ts";

/** Prices are kept in micro-dollars: 1 USD is 1,000,000. */
const usdToMicro = (usd: number): number => Math.round(usd * 1_000_000);

export type PlanKind = "plus" | "pro" | "max" | "ultra";
export type PlanMonths = 1 | 3 | 6;

const P = brand.pricing.plans;

export const PLAN_MONTHS = P.months as readonly PlanMonths[];

export interface PlanOffer {
  kind: PlanKind;
  name: string;
  /** The computer it pays for; null for Plus, which pays for none. */
  vcpus: number | null;
  months: PlanMonths;
  monthUsd: number;
  totalMicro: number;
}

export const isPlanKind = (value: unknown): value is PlanKind => value === "plus" || P.sizes.some((s) => s.id === value);
export const isPlanMonths = (value: unknown): value is PlanMonths => (P.months as readonly unknown[]).includes(value);

/** Null for a combination that is not sold. Plus is monthly only. */
export function planOffer(kind: PlanKind, months: PlanMonths): PlanOffer | null {
  if (kind === "plus") return months === 1 ? { kind, name: P.plus.name, vcpus: null, months, monthUsd: P.plus.monthUsd, totalMicro: usdToMicro(P.plus.monthUsd) } : null;
  const size = P.sizes.find((s) => s.id === kind);
  if (!size) return null;
  const monthUsd = size.monthUsd[months];
  return { kind, name: size.name, vcpus: size.vcpus, months, monthUsd, totalMicro: usdToMicro(monthUsd * months) };
}

export const planName = (kind: PlanKind): string => (kind === "plus" ? P.plus.name : (P.sizes.find((s) => s.id === kind)?.name ?? kind));

export const monthsLabel = (months: number): string => (months === 1 ? "1 month" : `${months} months`);

/** The same day `months` later, in UTC. A day the month does not have becomes its last one: 31 January, then 28 February. */
export function addMonths(from: Date, months: number): Date {
  const at = new Date(from);
  const day = at.getUTCDate();
  at.setUTCDate(1);
  at.setUTCMonth(at.getUTCMonth() + months);
  at.setUTCDate(Math.min(day, new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 0)).getUTCDate()));
  return at;
}
