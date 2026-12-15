import type { Centavos } from "../types/domain";

export interface AllocationTarget {
  categoryId: string;
  targetPercent: number;
}

export interface SplitResult {
  allocations: Record<string, Centavos>;
  unallocated: Centavos;
}

export interface MaintainingCheckResult {
  dipsIntoMaintaining: boolean;
  newTotal: Centavos;
  deficit: Centavos;
}

export interface PercentValidationResult {
  valid: boolean;
  totalPercent: number;
  unallocatedPercent: number;
  error?: string;
}

const EPSILON = 1e-9;

export function toCentavos(majorAmount: number): Centavos {
  if (!Number.isFinite(majorAmount)) {
    throw new Error("Amount must be a finite number");
  }
  return Math.round(majorAmount * 100);
}

export function fromCentavos(centavos: Centavos): number {
  return centavos / 100;
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  PHP: "₱",
  USD: "$",
  EUR: "€",
  GBP: "£",
  JPY: "¥",
  SGD: "S$",
  AUD: "A$",
};

export function getCurrencySymbol(currency = "PHP"): string {
  return CURRENCY_SYMBOLS[currency] ?? currency;
}

export function formatMoney(centavos: Centavos, currency = "PHP"): string {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(fromCentavos(centavos));
}

/** Spendable balance excludes the reserved maintaining balance (never negative). */
export function getSpendableBalance(
  totalBalance: Centavos,
  maintainingBalance: Centavos,
): Centavos {
  return Math.max(0, totalBalance - Math.max(0, maintainingBalance));
}

/**
 * Splits an incoming deposit/transfer into maintaining-reserve refill vs allocatable spendable cash.
 * Ensures envelopes never over-allocate when a card is below its maintaining balance.
 */
export function getAllocatableInflow(
  currentTotal: Centavos,
  maintainingBalance: Centavos,
  inflowAmount: Centavos,
): { reserveTopUp: Centavos; allocatable: Centavos } {
  if (!Number.isInteger(inflowAmount) || inflowAmount < 0) {
    throw new Error("Inflow amount must be a non-negative integer in centavos");
  }
  const beforeSpendable = getSpendableBalance(currentTotal, maintainingBalance);
  const afterSpendable = getSpendableBalance(
    currentTotal + inflowAmount,
    maintainingBalance,
  );
  const allocatable = Math.max(0, afterSpendable - beforeSpendable);
  const reserveTopUp = inflowAmount - allocatable;
  return { reserveTopUp, allocatable };
}

export function checkMaintainingBalance(
  totalBalance: Centavos,
  maintainingBalance: Centavos,
  expenseAmount: Centavos,
): MaintainingCheckResult {
  if (expenseAmount < 0) {
    throw new Error("Expense amount must be non-negative");
  }
  const newTotal = totalBalance - expenseAmount;
  const deficit = Math.max(0, maintainingBalance - newTotal);
  return {
    dipsIntoMaintaining: deficit > 0,
    newTotal,
    deficit,
  };
}

export function validateAllocationPercents(
  targets: AllocationTarget[],
): PercentValidationResult {
  let totalPercent = 0;
  for (const t of targets) {
    if (!Number.isFinite(t.targetPercent) || t.targetPercent < 0) {
      return {
        valid: false,
        totalPercent,
        unallocatedPercent: Math.max(0, 100 - totalPercent),
        error: `Invalid targetPercent for category ${t.categoryId}`,
      };
    }
    totalPercent += t.targetPercent;
  }

  if (totalPercent > 100 + EPSILON) {
    return {
      valid: false,
      totalPercent,
      unallocatedPercent: 0,
      error: `Total allocation (${totalPercent}%) exceeds 100%`,
    };
  }

  const clampedTotal = Math.min(100, totalPercent);
  return {
    valid: true,
    totalPercent: clampedTotal,
    unallocatedPercent: Math.max(0, Number((100 - clampedTotal).toFixed(6))),
  };
}

/**
 * Splits an integer centavo amount across category targets.
 * - If sum(targetPercent) < 100: floor each share; rounding remainder goes to `unallocated`.
 * - If sum(targetPercent) === 100: distribute rounding remainder centavos to largest-remainder
 *   targets (tie-broken by highest targetPercent) so `unallocated === 0`.
 */
export function splitAmountByTargets(
  amount: Centavos,
  targets: AllocationTarget[],
): SplitResult {
  if (!Number.isInteger(amount) || amount < 0) {
    throw new Error("Amount to split must be a non-negative integer in centavos");
  }

  const validation = validateAllocationPercents(targets);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const allocations: Record<string, Centavos> = {};
  if (amount === 0 || targets.length === 0) {
    for (const t of targets) allocations[t.categoryId] = 0;
    return { allocations, unallocated: amount };
  }

  const items = targets.map((t) => {
    const exact = (amount * t.targetPercent) / 100;
    const floored = Math.floor(exact);
    return {
      categoryId: t.categoryId,
      targetPercent: t.targetPercent,
      floored,
      fraction: exact - floored,
    };
  });

  let allocatedSum = 0;
  for (const item of items) {
    allocations[item.categoryId] = item.floored;
    allocatedSum += item.floored;
  }

  const remainder = amount - allocatedSum;
  const isFullAllocation = Math.abs(validation.totalPercent - 100) <= EPSILON;

  if (isFullAllocation && remainder > 0) {
    const ranked = [...items].sort((a, b) => {
      if (Math.abs(b.fraction - a.fraction) > EPSILON) {
        return b.fraction - a.fraction;
      }
      return b.targetPercent - a.targetPercent;
    });

    for (let i = 0; i < remainder; i++) {
      const winner = ranked[i % ranked.length];
      allocations[winner.categoryId] += 1;
    }
    return { allocations, unallocated: 0 };
  }

  return {
    allocations,
    unallocated: remainder,
  };
}

/** Rebalances an account's current spendable balance to match target percentages. */
export function rebalanceEnvelopes(
  totalBalance: Centavos,
  maintainingBalance: Centavos,
  targets: AllocationTarget[],
): SplitResult {
  const spendable = getSpendableBalance(totalBalance, maintainingBalance);
  return splitAmountByTargets(spendable, targets);
}

/** Adds an incoming deposit to existing envelopes using target percentages. */
export function applyDepositToEnvelopes(
  currentEnvelopes: Record<string, Centavos>,
  depositAmount: Centavos,
  targets: AllocationTarget[],
): { updatedEnvelopes: Record<string, Centavos>; addedUnallocated: Centavos } {
  const split = splitAmountByTargets(depositAmount, targets);
  const updatedEnvelopes: Record<string, Centavos> = { ...currentEnvelopes };

  for (const [categoryId, delta] of Object.entries(split.allocations)) {
    updatedEnvelopes[categoryId] = (updatedEnvelopes[categoryId] ?? 0) + delta;
  }

  return {
    updatedEnvelopes,
    addedUnallocated: split.unallocated,
  };
}

/** Deducts an expense strictly from its target category envelope. */
export function applyExpenseToEnvelope(
  currentAllocated: Centavos,
  expenseAmount: Centavos,
): { newAllocated: Centavos; overspentBy: Centavos } {
  if (!Number.isInteger(expenseAmount) || expenseAmount < 0) {
    throw new Error("Expense amount must be a non-negative integer in centavos");
  }
  const newAllocated = currentAllocated - expenseAmount;
  return {
    newAllocated,
    overspentBy: Math.max(0, -newAllocated),
  };
}

/**
 * Derives a 2-decimal target percentage from an exact amount, capped to the
 * remaining % headroom (100% - otherPercentsSum) so saving exact amounts is
 * never blocked by unedited rows keeping higher target percentages.
 */
export function deriveCappedTargetPercent(
  amountCentavos: Centavos,
  spendableCentavos: Centavos,
  otherPercentsSum: number,
): number {
  if (spendableCentavos <= 0 || amountCentavos <= 0) return 0;
  const headroom = Math.max(0, Number((100 - Math.max(0, otherPercentsSum)).toFixed(2)));
  const raw = Number(((amountCentavos / spendableCentavos) * 100).toFixed(2));
  return Math.max(0, Math.min(headroom, raw));
}
