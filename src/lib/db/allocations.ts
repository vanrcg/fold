import type { Account, AccountAllocation, Centavos } from "../../types/domain";
import { rebalanceEnvelopes } from "../finance";
import { isTauriRuntime } from "../platform";
import {
  createId,
  FALLBACK_ALLOCATIONS_KEY,
  getDb,
  nowIso,
  readFallback,
  writeFallback,
} from "./core";

export async function listAllAllocations(): Promise<AccountAllocation[]> {
  if (!isTauriRuntime()) {
    return readFallback<AccountAllocation>(FALLBACK_ALLOCATIONS_KEY).sort(
      (a, b) => b.target_percent - a.target_percent,
    );
  }
  const db = await getDb();
  return db.select<AccountAllocation[]>(
    "SELECT * FROM account_allocations ORDER BY target_percent DESC",
  );
}

export async function listAllocationsByAccount(
  accountId: string,
): Promise<AccountAllocation[]> {
  if (!isTauriRuntime()) {
    return readFallback<AccountAllocation>(FALLBACK_ALLOCATIONS_KEY)
      .filter((a) => a.account_id === accountId)
      .sort((a, b) => b.target_percent - a.target_percent);
  }
  const db = await getDb();
  return db.select<AccountAllocation[]>(
    "SELECT * FROM account_allocations WHERE account_id = $1 ORDER BY target_percent DESC",
    [accountId],
  );
}

export interface AllocationDraft {
  categoryId: string;
  targetPercent: number;
  /** Optional exact envelope balance in centavos (used when saving from Amount mode). */
  exactAmount?: Centavos;
}

/**
 * Replaces an account's target allocations.
 * - If `applyToBalances` is true, persists `exactAmount` when provided, otherwise
 *   recalculates `allocated_amount` from the account's current spendable balance.
 * - If `applyToBalances` is false, preserves existing `allocated_amount` for kept categories
 *   and initializes newly added categories to `0`.
 */
export async function saveAccountAllocations(
  account: Account,
  drafts: AllocationDraft[],
  applyToBalances: boolean,
): Promise<void> {
  const activeDrafts = drafts.filter(
    (d) => d.targetPercent > 0 || (d.exactAmount ?? 0) > 0,
  );
  const needsPercentSplit =
    applyToBalances && activeDrafts.some((d) => d.exactAmount === undefined);
  const split = needsPercentSplit
    ? rebalanceEnvelopes(
        account.total_balance,
        account.maintaining_balance,
        activeDrafts,
      )
    : null;
  const updatedAt = nowIso();

  if (!isTauriRuntime()) {
    const all = readFallback<AccountAllocation>(FALLBACK_ALLOCATIONS_KEY);
    const existingMap = new Map(
      all
        .filter((a) => a.account_id === account.id)
        .map((a) => [a.category_id, a]),
    );
    const others = all.filter((a) => a.account_id !== account.id);
    const nextRows: AccountAllocation[] = activeDrafts.map((d) => {
      const prev = existingMap.get(d.categoryId);
      const nextAmount = applyToBalances
        ? (d.exactAmount ?? split?.allocations[d.categoryId] ?? 0)
        : (prev?.allocated_amount ?? 0);
      return {
        id: prev?.id ?? createId(),
        account_id: account.id,
        category_id: d.categoryId,
        target_percent: d.targetPercent,
        allocated_amount: nextAmount,
        updated_at: updatedAt,
      };
    });
    writeFallback(FALLBACK_ALLOCATIONS_KEY, [...others, ...nextRows]);
    return;
  }

  const db = await getDb();
  const existing = await listAllocationsByAccount(account.id);
  const existingMap = new Map(existing.map((a) => [a.category_id, a]));
  const keptCategoryIds = new Set(activeDrafts.map((d) => d.categoryId));

  for (const prev of existing) {
    if (!keptCategoryIds.has(prev.category_id)) {
      await db.execute("DELETE FROM account_allocations WHERE id = $1", [prev.id]);
    }
  }

  for (const d of activeDrafts) {
    const prev = existingMap.get(d.categoryId);
    const nextAmount = applyToBalances
      ? (d.exactAmount ?? split?.allocations[d.categoryId] ?? 0)
      : (prev?.allocated_amount ?? 0);

    if (prev) {
      await db.execute(
        `UPDATE account_allocations
         SET target_percent = $1, allocated_amount = $2, updated_at = $3
         WHERE id = $4`,
        [d.targetPercent, nextAmount, updatedAt, prev.id],
      );
    } else {
      await db.execute(
        `INSERT INTO account_allocations (
          id, account_id, category_id, target_percent, allocated_amount, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [createId(), account.id, d.categoryId, d.targetPercent, nextAmount, updatedAt],
      );
    }
  }
}

export async function applyAccountRebalance(
  account: Account,
  allocations: AccountAllocation[],
): Promise<void> {
  const split = rebalanceEnvelopes(
    account.total_balance,
    account.maintaining_balance,
    allocations.map((a) => ({
      categoryId: a.category_id,
      targetPercent: a.target_percent,
    })),
  );
  const updatedAt = nowIso();

  if (!isTauriRuntime()) {
    const all = readFallback<AccountAllocation>(FALLBACK_ALLOCATIONS_KEY);
    writeFallback(
      FALLBACK_ALLOCATIONS_KEY,
      all.map((row) =>
        row.account_id === account.id
          ? {
              ...row,
              allocated_amount: split.allocations[row.category_id] ?? 0,
              updated_at: updatedAt,
            }
          : row,
      ),
    );
    return;
  }

  const db = await getDb();
  for (const row of allocations) {
    await db.execute(
      `UPDATE account_allocations
       SET allocated_amount = $1, updated_at = $2
       WHERE id = $3`,
      [split.allocations[row.category_id] ?? 0, updatedAt, row.id],
    );
  }
}
