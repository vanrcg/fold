import type {
  Account,
  AccountAllocation,
  Centavos,
  Transaction,
} from "../../types/domain";
import { getAllocatableInflow, splitAmountByTargets } from "../finance";
import { isTauriRuntime } from "../platform";
import { getAccountById } from "./accounts";
import { listAllocationsByAccount } from "./allocations";
import {
  createId,
  FALLBACK_ACCOUNTS_KEY,
  FALLBACK_ALLOCATIONS_KEY,
  FALLBACK_TRANSACTIONS_KEY,
  getDb,
  nowIso,
  readFallback,
  withWriteLock,
  writeFallback,
} from "./core";

export type AllocationRouteMode = "auto" | "single" | "unallocated";

export interface RecordExpenseInput {
  accountId: string;
  categoryId: string | null; // null = Unallocated
  amount: Centavos;
  note: string;
  occurredAt: string;
}

export interface RecordIncomeInput {
  accountId: string;
  amount: Centavos;
  routeMode: AllocationRouteMode;
  targetCategoryId?: string | null;
  note: string;
  occurredAt: string;
}

export interface RecordTransferInput {
  fromAccountId: string;
  fromCategoryId: string | null; // null = Unallocated
  toAccountId: string;
  toRouteMode: AllocationRouteMode;
  toCategoryId?: string | null;
  amount: Centavos;
  note: string;
  occurredAt: string;
}

export async function listTransactions(
  limit: number | null = 500,
): Promise<Transaction[]> {
  if (!isTauriRuntime()) {
    const sorted = readFallback<Transaction>(FALLBACK_TRANSACTIONS_KEY).sort(
      (a, b) =>
        b.occurred_at.localeCompare(a.occurred_at) ||
        b.created_at.localeCompare(a.created_at),
    );
    return limit === null ? sorted : sorted.slice(0, limit);
  }
  const db = await getDb();
  if (limit === null) {
    return db.select<Transaction[]>(
      "SELECT * FROM transactions ORDER BY occurred_at DESC, created_at DESC",
    );
  }
  return db.select<Transaction[]>(
    "SELECT * FROM transactions ORDER BY occurred_at DESC, created_at DESC LIMIT $1",
    [limit],
  );
}

async function computeRouteSplit(
  accountId: string,
  amount: Centavos,
  routeMode: AllocationRouteMode,
  targetCategoryId?: string | null,
): Promise<{ split: Record<string, Centavos>; resolvedToCategoryId: string | null }> {
  if (routeMode === "unallocated") {
    return { split: {}, resolvedToCategoryId: null };
  }

  // Refill maintaining reserve first; only the new spendable cash splits into envelopes
  const account = await getAccountById(accountId);
  const allocatableAmount = account
    ? getAllocatableInflow(
        account.total_balance,
        account.maintaining_balance,
        amount,
      ).allocatable
    : amount;

  if (allocatableAmount <= 0) {
    return { split: {}, resolvedToCategoryId: null };
  }

  if (routeMode === "single" && targetCategoryId) {
    return {
      split: { [targetCategoryId]: allocatableAmount },
      resolvedToCategoryId: targetCategoryId,
    };
  }
  const allocs = await listAllocationsByAccount(accountId);
  if (allocs.length === 0) {
    return { split: {}, resolvedToCategoryId: null };
  }
  const res = splitAmountByTargets(
    allocatableAmount,
    allocs.map((a) => ({
      categoryId: a.category_id,
      targetPercent: a.target_percent,
    })),
  );
  return { split: res.allocations, resolvedToCategoryId: null };
}

export async function recordExpense(input: RecordExpenseInput): Promise<Transaction> {
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    throw new Error("Amount must be greater than zero.");
  }
  const tx: Transaction = {
    id: createId(),
    type: "expense",
    account_id: input.accountId,
    to_account_id: null,
    category_id: input.categoryId,
    to_category_id: null,
    amount: input.amount,
    note: input.note.trim(),
    split_json: "{}",
    occurred_at: input.occurredAt,
    created_at: nowIso(),
  };

  if (!isTauriRuntime()) {
    const accounts = readFallback<Account>(FALLBACK_ACCOUNTS_KEY);
    writeFallback(
      FALLBACK_ACCOUNTS_KEY,
      accounts.map((a) =>
        a.id === input.accountId
          ? { ...a, total_balance: a.total_balance - input.amount, updated_at: nowIso() }
          : a,
      ),
    );
    if (input.categoryId) {
      const allocs = readFallback<AccountAllocation>(FALLBACK_ALLOCATIONS_KEY);
      writeFallback(
        FALLBACK_ALLOCATIONS_KEY,
        allocs.map((al) =>
          al.account_id === input.accountId && al.category_id === input.categoryId
            ? {
                ...al,
                allocated_amount: al.allocated_amount - input.amount,
                updated_at: nowIso(),
              }
            : al,
        ),
      );
    }
    const txs = readFallback<Transaction>(FALLBACK_TRANSACTIONS_KEY);
    writeFallback(FALLBACK_TRANSACTIONS_KEY, [tx, ...txs]);
    return tx;
  }

  const db = await getDb();
  const ts = nowIso();
  await withWriteLock(async () => {
    await db.execute(
      "UPDATE accounts SET total_balance = total_balance - $1, updated_at = $2 WHERE id = $3",
      [input.amount, ts, input.accountId],
    );
    if (input.categoryId) {
      await db.execute(
        `UPDATE account_allocations
         SET allocated_amount = allocated_amount - $1, updated_at = $2
         WHERE account_id = $3 AND category_id = $4`,
        [input.amount, ts, input.accountId, input.categoryId],
      );
    }
    await db.execute(
      `INSERT INTO transactions (
        id, type, account_id, to_account_id, category_id, to_category_id, amount, note, split_json, occurred_at, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        tx.id,
        tx.type,
        tx.account_id,
        tx.to_account_id,
        tx.category_id,
        tx.to_category_id,
        tx.amount,
        tx.note,
        tx.split_json,
        tx.occurred_at,
        tx.created_at,
      ],
    );
  });
  return tx;
}

export async function recordIncome(input: RecordIncomeInput): Promise<Transaction> {
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    throw new Error("Amount must be greater than zero.");
  }
  const { split, resolvedToCategoryId } = await computeRouteSplit(
    input.accountId,
    input.amount,
    input.routeMode,
    input.targetCategoryId,
  );
  const tx: Transaction = {
    id: createId(),
    type: "income",
    account_id: input.accountId,
    to_account_id: null,
    category_id: resolvedToCategoryId,
    to_category_id: null,
    amount: input.amount,
    note: input.note.trim(),
    split_json: JSON.stringify(split),
    occurred_at: input.occurredAt,
    created_at: nowIso(),
  };

  if (!isTauriRuntime()) {
    const accounts = readFallback<Account>(FALLBACK_ACCOUNTS_KEY);
    writeFallback(
      FALLBACK_ACCOUNTS_KEY,
      accounts.map((a) =>
        a.id === input.accountId
          ? { ...a, total_balance: a.total_balance + input.amount, updated_at: nowIso() }
          : a,
      ),
    );
    const allocs = readFallback<AccountAllocation>(FALLBACK_ALLOCATIONS_KEY);
    writeFallback(
      FALLBACK_ALLOCATIONS_KEY,
      allocs.map((al) => {
        const delta = al.account_id === input.accountId ? (split[al.category_id] ?? 0) : 0;
        return delta !== 0
          ? { ...al, allocated_amount: al.allocated_amount + delta, updated_at: nowIso() }
          : al;
      }),
    );
    const txs = readFallback<Transaction>(FALLBACK_TRANSACTIONS_KEY);
    writeFallback(FALLBACK_TRANSACTIONS_KEY, [tx, ...txs]);
    return tx;
  }

  const db = await getDb();
  const ts = nowIso();
  await withWriteLock(async () => {
    await db.execute(
      "UPDATE accounts SET total_balance = total_balance + $1, updated_at = $2 WHERE id = $3",
      [input.amount, ts, input.accountId],
    );
    for (const [catId, delta] of Object.entries(split)) {
      if (delta === 0) continue;
      await db.execute(
        `UPDATE account_allocations
         SET allocated_amount = allocated_amount + $1, updated_at = $2
         WHERE account_id = $3 AND category_id = $4`,
        [delta, ts, input.accountId, catId],
      );
    }
    await db.execute(
      `INSERT INTO transactions (
        id, type, account_id, to_account_id, category_id, to_category_id, amount, note, split_json, occurred_at, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        tx.id,
        tx.type,
        tx.account_id,
        tx.to_account_id,
        tx.category_id,
        tx.to_category_id,
        tx.amount,
        tx.note,
        tx.split_json,
        tx.occurred_at,
        tx.created_at,
      ],
    );
  });
  return tx;
}

export async function recordTransfer(input: RecordTransferInput): Promise<Transaction> {
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    throw new Error("Amount must be greater than zero.");
  }
  if (input.fromAccountId === input.toAccountId) {
    throw new Error("Source and destination accounts must be different.");
  }

  const { split, resolvedToCategoryId } = await computeRouteSplit(
    input.toAccountId,
    input.amount,
    input.toRouteMode,
    input.toCategoryId,
  );

  const tx: Transaction = {
    id: createId(),
    type: "transfer",
    account_id: input.fromAccountId,
    to_account_id: input.toAccountId,
    category_id: input.fromCategoryId,
    to_category_id: resolvedToCategoryId,
    amount: input.amount,
    note: input.note.trim(),
    split_json: JSON.stringify(split),
    occurred_at: input.occurredAt,
    created_at: nowIso(),
  };

  if (!isTauriRuntime()) {
    const accounts = readFallback<Account>(FALLBACK_ACCOUNTS_KEY);
    writeFallback(
      FALLBACK_ACCOUNTS_KEY,
      accounts.map((a) => {
        if (a.id === input.fromAccountId) {
          return { ...a, total_balance: a.total_balance - input.amount, updated_at: nowIso() };
        }
        if (a.id === input.toAccountId) {
          return { ...a, total_balance: a.total_balance + input.amount, updated_at: nowIso() };
        }
        return a;
      }),
    );

    const allocs = readFallback<AccountAllocation>(FALLBACK_ALLOCATIONS_KEY);
    writeFallback(
      FALLBACK_ALLOCATIONS_KEY,
      allocs.map((al) => {
        if (
          input.fromCategoryId &&
          al.account_id === input.fromAccountId &&
          al.category_id === input.fromCategoryId
        ) {
          return {
            ...al,
            allocated_amount: al.allocated_amount - input.amount,
            updated_at: nowIso(),
          };
        }
        if (al.account_id === input.toAccountId && split[al.category_id]) {
          return {
            ...al,
            allocated_amount: al.allocated_amount + split[al.category_id],
            updated_at: nowIso(),
          };
        }
        return al;
      }),
    );

    const txs = readFallback<Transaction>(FALLBACK_TRANSACTIONS_KEY);
    writeFallback(FALLBACK_TRANSACTIONS_KEY, [tx, ...txs]);
    return tx;
  }

  const db = await getDb();
  const ts = nowIso();
  await withWriteLock(async () => {
    await db.execute(
      "UPDATE accounts SET total_balance = total_balance - $1, updated_at = $2 WHERE id = $3",
      [input.amount, ts, input.fromAccountId],
    );
    await db.execute(
      "UPDATE accounts SET total_balance = total_balance + $1, updated_at = $2 WHERE id = $3",
      [input.amount, ts, input.toAccountId],
    );
    if (input.fromCategoryId) {
      await db.execute(
        `UPDATE account_allocations
         SET allocated_amount = allocated_amount - $1, updated_at = $2
         WHERE account_id = $3 AND category_id = $4`,
        [input.amount, ts, input.fromAccountId, input.fromCategoryId],
      );
    }
    for (const [catId, delta] of Object.entries(split)) {
      if (delta === 0) continue;
      await db.execute(
        `UPDATE account_allocations
         SET allocated_amount = allocated_amount + $1, updated_at = $2
         WHERE account_id = $3 AND category_id = $4`,
        [delta, ts, input.toAccountId, catId],
      );
    }
    await db.execute(
      `INSERT INTO transactions (
        id, type, account_id, to_account_id, category_id, to_category_id, amount, note, split_json, occurred_at, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        tx.id,
        tx.type,
        tx.account_id,
        tx.to_account_id,
        tx.category_id,
        tx.to_category_id,
        tx.amount,
        tx.note,
        tx.split_json,
        tx.occurred_at,
        tx.created_at,
      ],
    );
  });
  return tx;
}

export interface UpdateTransactionInput {
  accountId: string;
  toAccountId?: string | null;
  categoryId: string | null;
  routeMode?: AllocationRouteMode;
  toCategoryId?: string | null;
  amount: Centavos;
  note: string;
  occurredAt: string;
}

export async function updateTransactionWithRollback(
  original: Transaction,
  input: UpdateTransactionInput,
): Promise<Transaction> {
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    throw new Error("Amount must be greater than zero.");
  }
  const resolvedToAccountId =
    original.type === "transfer"
      ? (input.toAccountId ?? original.to_account_id)
      : null;
  if (original.type === "transfer") {
    if (!resolvedToAccountId) {
      throw new Error("Destination account is required for transfers.");
    }
    if (input.accountId === resolvedToAccountId) {
      throw new Error("Source and destination accounts must be different.");
    }
  }

  let oldSplit: Record<string, Centavos> = {};
  try {
    oldSplit = original.split_json
      ? (JSON.parse(original.split_json) as Record<string, Centavos>)
      : {};
  } catch {
    oldSplit = {};
  }

  if (!isTauriRuntime()) {
    const ts = nowIso();
    // 1. Roll back original balance & envelope effects
    let accounts = readFallback<Account>(FALLBACK_ACCOUNTS_KEY).map((a) => {
      if (original.type === "expense" && a.id === original.account_id) {
        return { ...a, total_balance: a.total_balance + original.amount, updated_at: ts };
      }
      if (original.type === "income" && a.id === original.account_id) {
        return { ...a, total_balance: a.total_balance - original.amount, updated_at: ts };
      }
      if (original.type === "transfer") {
        if (a.id === original.account_id) {
          return { ...a, total_balance: a.total_balance + original.amount, updated_at: ts };
        }
        if (original.to_account_id && a.id === original.to_account_id) {
          return { ...a, total_balance: a.total_balance - original.amount, updated_at: ts };
        }
      }
      return a;
    });

    let allocs = readFallback<AccountAllocation>(FALLBACK_ALLOCATIONS_KEY).map((al) => {
      if (
        original.type === "expense" &&
        original.category_id &&
        al.account_id === original.account_id &&
        al.category_id === original.category_id
      ) {
        return { ...al, allocated_amount: al.allocated_amount + original.amount, updated_at: ts };
      }
      if (
        original.type === "income" &&
        al.account_id === original.account_id &&
        oldSplit[al.category_id]
      ) {
        return { ...al, allocated_amount: al.allocated_amount - oldSplit[al.category_id], updated_at: ts };
      }
      if (original.type === "transfer") {
        if (
          original.category_id &&
          al.account_id === original.account_id &&
          al.category_id === original.category_id
        ) {
          return { ...al, allocated_amount: al.allocated_amount + original.amount, updated_at: ts };
        }
        if (
          original.to_account_id &&
          al.account_id === original.to_account_id &&
          oldSplit[al.category_id]
        ) {
          return { ...al, allocated_amount: al.allocated_amount - oldSplit[al.category_id], updated_at: ts };
        }
      }
      return al;
    });

    // Persist rolled-back state briefly so computeRouteSplit sees post-rollback balances
    writeFallback(FALLBACK_ACCOUNTS_KEY, accounts);
    writeFallback(FALLBACK_ALLOCATIONS_KEY, allocs);

    // 2. Compute new split for income/transfer
    let newSplit: Record<string, Centavos> = {};
    let newCategoryId = input.categoryId;
    let newToCategoryId: string | null = null;
    if (original.type === "income") {
      const mode: AllocationRouteMode =
        input.routeMode ?? (input.categoryId ? "single" : "auto");
      const res = await computeRouteSplit(
        input.accountId,
        input.amount,
        mode,
        input.categoryId,
      );
      newSplit = res.split;
      newCategoryId = res.resolvedToCategoryId;
    } else if (original.type === "transfer" && resolvedToAccountId) {
      const mode: AllocationRouteMode =
        input.routeMode ?? (input.toCategoryId ? "single" : "auto");
      const res = await computeRouteSplit(
        resolvedToAccountId,
        input.amount,
        mode,
        input.toCategoryId,
      );
      newSplit = res.split;
      newToCategoryId = res.resolvedToCategoryId;
    }

    // 3. Apply new balance & envelope effects
    accounts = accounts.map((a) => {
      if (original.type === "expense" && a.id === input.accountId) {
        return { ...a, total_balance: a.total_balance - input.amount, updated_at: ts };
      }
      if (original.type === "income" && a.id === input.accountId) {
        return { ...a, total_balance: a.total_balance + input.amount, updated_at: ts };
      }
      if (original.type === "transfer") {
        if (a.id === input.accountId) {
          return { ...a, total_balance: a.total_balance - input.amount, updated_at: ts };
        }
        if (resolvedToAccountId && a.id === resolvedToAccountId) {
          return { ...a, total_balance: a.total_balance + input.amount, updated_at: ts };
        }
      }
      return a;
    });

    allocs = allocs.map((al) => {
      if (
        original.type === "expense" &&
        newCategoryId &&
        al.account_id === input.accountId &&
        al.category_id === newCategoryId
      ) {
        return { ...al, allocated_amount: al.allocated_amount - input.amount, updated_at: ts };
      }
      if (
        original.type === "income" &&
        al.account_id === input.accountId &&
        newSplit[al.category_id]
      ) {
        return { ...al, allocated_amount: al.allocated_amount + newSplit[al.category_id], updated_at: ts };
      }
      if (original.type === "transfer") {
        if (
          newCategoryId &&
          al.account_id === input.accountId &&
          al.category_id === newCategoryId
        ) {
          return { ...al, allocated_amount: al.allocated_amount - input.amount, updated_at: ts };
        }
        if (
          resolvedToAccountId &&
          al.account_id === resolvedToAccountId &&
          newSplit[al.category_id]
        ) {
          return { ...al, allocated_amount: al.allocated_amount + newSplit[al.category_id], updated_at: ts };
        }
      }
      return al;
    });

    const updatedTx: Transaction = {
      ...original,
      account_id: input.accountId,
      to_account_id: resolvedToAccountId,
      category_id: newCategoryId,
      to_category_id: newToCategoryId,
      amount: input.amount,
      note: input.note.trim(),
      split_json: JSON.stringify(newSplit),
      occurred_at: input.occurredAt,
    };

    writeFallback(FALLBACK_ACCOUNTS_KEY, accounts);
    writeFallback(FALLBACK_ALLOCATIONS_KEY, allocs);
    const txs = readFallback<Transaction>(FALLBACK_TRANSACTIONS_KEY);
    writeFallback(
      FALLBACK_TRANSACTIONS_KEY,
      txs.map((t) => (t.id === original.id ? updatedTx : t)),
    );
    return updatedTx;
  }

  const db = await getDb();
  const ts = nowIso();
  return withWriteLock(async () => {
    // 1. Reverse original balance & envelope effects
    if (original.type === "expense") {
      await db.execute(
        "UPDATE accounts SET total_balance = total_balance + $1, updated_at = $2 WHERE id = $3",
        [original.amount, ts, original.account_id],
      );
      if (original.category_id) {
        await db.execute(
          `UPDATE account_allocations
           SET allocated_amount = allocated_amount + $1, updated_at = $2
           WHERE account_id = $3 AND category_id = $4`,
          [original.amount, ts, original.account_id, original.category_id],
        );
      }
    } else if (original.type === "income") {
      await db.execute(
        "UPDATE accounts SET total_balance = total_balance - $1, updated_at = $2 WHERE id = $3",
        [original.amount, ts, original.account_id],
      );
      for (const [catId, delta] of Object.entries(oldSplit)) {
        if (delta === 0) continue;
        await db.execute(
          `UPDATE account_allocations
           SET allocated_amount = allocated_amount - $1, updated_at = $2
           WHERE account_id = $3 AND category_id = $4`,
          [delta, ts, original.account_id, catId],
        );
      }
    } else if (original.type === "transfer") {
      await db.execute(
        "UPDATE accounts SET total_balance = total_balance + $1, updated_at = $2 WHERE id = $3",
        [original.amount, ts, original.account_id],
      );
      if (original.to_account_id) {
        await db.execute(
          "UPDATE accounts SET total_balance = total_balance - $1, updated_at = $2 WHERE id = $3",
          [original.amount, ts, original.to_account_id],
        );
      }
      if (original.category_id) {
        await db.execute(
          `UPDATE account_allocations
           SET allocated_amount = allocated_amount + $1, updated_at = $2
           WHERE account_id = $3 AND category_id = $4`,
          [original.amount, ts, original.account_id, original.category_id],
        );
      }
      if (original.to_account_id) {
        for (const [catId, delta] of Object.entries(oldSplit)) {
          if (delta === 0) continue;
          await db.execute(
            `UPDATE account_allocations
             SET allocated_amount = allocated_amount - $1, updated_at = $2
             WHERE account_id = $3 AND category_id = $4`,
            [delta, ts, original.to_account_id, catId],
          );
        }
      }
    }

    // 2. Compute new split based on post-rollback balances
    let newSplit: Record<string, Centavos> = {};
    let newCategoryId = input.categoryId;
    let newToCategoryId: string | null = null;
    if (original.type === "income") {
      const mode: AllocationRouteMode =
        input.routeMode ?? (input.categoryId ? "single" : "auto");
      const res = await computeRouteSplit(
        input.accountId,
        input.amount,
        mode,
        input.categoryId,
      );
      newSplit = res.split;
      newCategoryId = res.resolvedToCategoryId;
    } else if (original.type === "transfer" && resolvedToAccountId) {
      const mode: AllocationRouteMode =
        input.routeMode ?? (input.toCategoryId ? "single" : "auto");
      const res = await computeRouteSplit(
        resolvedToAccountId,
        input.amount,
        mode,
        input.toCategoryId,
      );
      newSplit = res.split;
      newToCategoryId = res.resolvedToCategoryId;
    }

    // 3. Apply updated balance & envelope effects
    if (original.type === "expense") {
      await db.execute(
        "UPDATE accounts SET total_balance = total_balance - $1, updated_at = $2 WHERE id = $3",
        [input.amount, ts, input.accountId],
      );
      if (newCategoryId) {
        await db.execute(
          `UPDATE account_allocations
           SET allocated_amount = allocated_amount - $1, updated_at = $2
           WHERE account_id = $3 AND category_id = $4`,
          [input.amount, ts, input.accountId, newCategoryId],
        );
      }
    } else if (original.type === "income") {
      await db.execute(
        "UPDATE accounts SET total_balance = total_balance + $1, updated_at = $2 WHERE id = $3",
        [input.amount, ts, input.accountId],
      );
      for (const [catId, delta] of Object.entries(newSplit)) {
        if (delta === 0) continue;
        await db.execute(
          `UPDATE account_allocations
           SET allocated_amount = allocated_amount + $1, updated_at = $2
           WHERE account_id = $3 AND category_id = $4`,
          [delta, ts, input.accountId, catId],
        );
      }
    } else if (original.type === "transfer" && resolvedToAccountId) {
      await db.execute(
        "UPDATE accounts SET total_balance = total_balance - $1, updated_at = $2 WHERE id = $3",
        [input.amount, ts, input.accountId],
      );
      await db.execute(
        "UPDATE accounts SET total_balance = total_balance + $1, updated_at = $2 WHERE id = $3",
        [input.amount, ts, resolvedToAccountId],
      );
      if (newCategoryId) {
        await db.execute(
          `UPDATE account_allocations
           SET allocated_amount = allocated_amount - $1, updated_at = $2
           WHERE account_id = $3 AND category_id = $4`,
          [input.amount, ts, input.accountId, newCategoryId],
        );
      }
      for (const [catId, delta] of Object.entries(newSplit)) {
        if (delta === 0) continue;
        await db.execute(
          `UPDATE account_allocations
           SET allocated_amount = allocated_amount + $1, updated_at = $2
           WHERE account_id = $3 AND category_id = $4`,
          [delta, ts, resolvedToAccountId, catId],
        );
      }
    }

    const updatedTx: Transaction = {
      ...original,
      account_id: input.accountId,
      to_account_id: resolvedToAccountId,
      category_id: newCategoryId,
      to_category_id: newToCategoryId,
      amount: input.amount,
      note: input.note.trim(),
      split_json: JSON.stringify(newSplit),
      occurred_at: input.occurredAt,
    };

    await db.execute(
      `UPDATE transactions
       SET account_id = $1,
           to_account_id = $2,
           category_id = $3,
           to_category_id = $4,
           amount = $5,
           note = $6,
           split_json = $7,
           occurred_at = $8
       WHERE id = $9`,
      [
        updatedTx.account_id,
        updatedTx.to_account_id,
        updatedTx.category_id,
        updatedTx.to_category_id,
        updatedTx.amount,
        updatedTx.note,
        updatedTx.split_json,
        updatedTx.occurred_at,
        updatedTx.id,
      ],
    );

    return updatedTx;
  });
}

export async function updateTransactionMeta(
  id: string,
  input: { note: string; occurredAt: string },
): Promise<void> {
  if (!isTauriRuntime()) {
    const txs = readFallback<Transaction>(FALLBACK_TRANSACTIONS_KEY);
    writeFallback(
      FALLBACK_TRANSACTIONS_KEY,
      txs.map((t) =>
        t.id === id
          ? { ...t, note: input.note.trim(), occurred_at: input.occurredAt }
          : t,
      ),
    );
    return;
  }
  const db = await getDb();
  await db.execute(
    "UPDATE transactions SET note = $1, occurred_at = $2 WHERE id = $3",
    [input.note.trim(), input.occurredAt, id],
  );
}

export async function deleteTransactionWithRollback(
  tx: Transaction,
): Promise<void> {
  let parsedSplit: Record<string, Centavos> = {};
  try {
    parsedSplit = tx.split_json
      ? (JSON.parse(tx.split_json) as Record<string, Centavos>)
      : {};
  } catch {
    parsedSplit = {};
  }

  if (!isTauriRuntime()) {
    const accounts = readFallback<Account>(FALLBACK_ACCOUNTS_KEY);
    writeFallback(
      FALLBACK_ACCOUNTS_KEY,
      accounts.map((a) => {
        if (tx.type === "expense" && a.id === tx.account_id) {
          return { ...a, total_balance: a.total_balance + tx.amount, updated_at: nowIso() };
        }
        if (tx.type === "income" && a.id === tx.account_id) {
          return { ...a, total_balance: a.total_balance - tx.amount, updated_at: nowIso() };
        }
        if (tx.type === "transfer") {
          if (a.id === tx.account_id) {
            return { ...a, total_balance: a.total_balance + tx.amount, updated_at: nowIso() };
          }
          if (tx.to_account_id && a.id === tx.to_account_id) {
            return { ...a, total_balance: a.total_balance - tx.amount, updated_at: nowIso() };
          }
        }
        return a;
      }),
    );

    const allocs = readFallback<AccountAllocation>(FALLBACK_ALLOCATIONS_KEY);
    writeFallback(
      FALLBACK_ALLOCATIONS_KEY,
      allocs.map((al) => {
        if (
          tx.type === "expense" &&
          tx.category_id &&
          al.account_id === tx.account_id &&
          al.category_id === tx.category_id
        ) {
          return {
            ...al,
            allocated_amount: al.allocated_amount + tx.amount,
            updated_at: nowIso(),
          };
        }
        if (
          tx.type === "income" &&
          al.account_id === tx.account_id &&
          parsedSplit[al.category_id]
        ) {
          return {
            ...al,
            allocated_amount: al.allocated_amount - parsedSplit[al.category_id],
            updated_at: nowIso(),
          };
        }
        if (tx.type === "transfer") {
          if (
            tx.category_id &&
            al.account_id === tx.account_id &&
            al.category_id === tx.category_id
          ) {
            return {
              ...al,
              allocated_amount: al.allocated_amount + tx.amount,
              updated_at: nowIso(),
            };
          }
          if (
            tx.to_account_id &&
            al.account_id === tx.to_account_id &&
            parsedSplit[al.category_id]
          ) {
            return {
              ...al,
              allocated_amount: al.allocated_amount - parsedSplit[al.category_id],
              updated_at: nowIso(),
            };
          }
        }
        return al;
      }),
    );

    const txs = readFallback<Transaction>(FALLBACK_TRANSACTIONS_KEY);
    writeFallback(
      FALLBACK_TRANSACTIONS_KEY,
      txs.filter((t) => t.id !== tx.id),
    );
    return;
  }

  const db = await getDb();
  const ts = nowIso();
  await withWriteLock(async () => {
    if (tx.type === "expense") {
      await db.execute(
        "UPDATE accounts SET total_balance = total_balance + $1, updated_at = $2 WHERE id = $3",
        [tx.amount, ts, tx.account_id],
      );
      if (tx.category_id) {
        await db.execute(
          `UPDATE account_allocations
           SET allocated_amount = allocated_amount + $1, updated_at = $2
           WHERE account_id = $3 AND category_id = $4`,
          [tx.amount, ts, tx.account_id, tx.category_id],
        );
      }
    } else if (tx.type === "income") {
      await db.execute(
        "UPDATE accounts SET total_balance = total_balance - $1, updated_at = $2 WHERE id = $3",
        [tx.amount, ts, tx.account_id],
      );
      for (const [catId, delta] of Object.entries(parsedSplit)) {
        if (delta === 0) continue;
        await db.execute(
          `UPDATE account_allocations
           SET allocated_amount = allocated_amount - $1, updated_at = $2
           WHERE account_id = $3 AND category_id = $4`,
          [delta, ts, tx.account_id, catId],
        );
      }
    } else if (tx.type === "transfer") {
      await db.execute(
        "UPDATE accounts SET total_balance = total_balance + $1, updated_at = $2 WHERE id = $3",
        [tx.amount, ts, tx.account_id],
      );
      if (tx.to_account_id) {
        await db.execute(
          "UPDATE accounts SET total_balance = total_balance - $1, updated_at = $2 WHERE id = $3",
          [tx.amount, ts, tx.to_account_id],
        );
      }
      if (tx.category_id) {
        await db.execute(
          `UPDATE account_allocations
           SET allocated_amount = allocated_amount + $1, updated_at = $2
           WHERE account_id = $3 AND category_id = $4`,
          [tx.amount, ts, tx.account_id, tx.category_id],
        );
      }
      if (tx.to_account_id) {
        for (const [catId, delta] of Object.entries(parsedSplit)) {
          if (delta === 0) continue;
          await db.execute(
            `UPDATE account_allocations
             SET allocated_amount = allocated_amount - $1, updated_at = $2
             WHERE account_id = $3 AND category_id = $4`,
            [delta, ts, tx.to_account_id, catId],
          );
        }
      }
    }

    await db.execute("DELETE FROM transactions WHERE id = $1", [tx.id]);
  });
}
