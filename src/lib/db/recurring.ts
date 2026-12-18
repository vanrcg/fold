import type {
  Centavos,
  RecurringCadence,
  RecurringTransaction,
} from "../../types/domain";
import { advanceDueDate, getTodayIsoDate } from "../export";
import { isTauriRuntime } from "../platform";
import {
  createId,
  FALLBACK_RECURRING_KEY,
  getDb,
  nowIso,
  readFallback,
  writeFallback,
} from "./core";
import { recordExpense, recordIncome } from "./transactions";

export interface CreateRecurringInput {
  name: string;
  type: "income" | "expense";
  accountId: string;
  categoryId: string | null;
  amount: Centavos;
  cadence: RecurringCadence;
  nextDueDate: string;
}

export async function listRecurringTransactions(): Promise<RecurringTransaction[]> {
  if (!isTauriRuntime()) {
    return readFallback<RecurringTransaction>(FALLBACK_RECURRING_KEY).sort((a, b) =>
      a.next_due_date.localeCompare(b.next_due_date),
    );
  }
  const db = await getDb();
  return db.select<RecurringTransaction[]>(
    "SELECT * FROM recurring_transactions ORDER BY next_due_date ASC",
  );
}

export async function createRecurringTransaction(
  input: CreateRecurringInput,
): Promise<RecurringTransaction> {
  if (!input.name.trim()) throw new Error("Title is required.");
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    throw new Error("Amount must be greater than zero.");
  }

  const item: RecurringTransaction = {
    id: createId(),
    name: input.name.trim(),
    type: input.type,
    account_id: input.accountId,
    category_id: input.categoryId,
    amount: input.amount,
    cadence: input.cadence,
    next_due_date: input.nextDueDate,
    is_active: 1,
    created_at: nowIso(),
  };

  if (!isTauriRuntime()) {
    const existing = readFallback<RecurringTransaction>(FALLBACK_RECURRING_KEY);
    writeFallback(FALLBACK_RECURRING_KEY, [...existing, item]);
    return item;
  }

  const db = await getDb();
  await db.execute(
    `INSERT INTO recurring_transactions (
      id, name, type, account_id, category_id, amount, cadence, next_due_date, is_active, created_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      item.id,
      item.name,
      item.type,
      item.account_id,
      item.category_id,
      item.amount,
      item.cadence,
      item.next_due_date,
      item.is_active,
      item.created_at,
    ],
  );
  return item;
}

export async function updateRecurringTransaction(
  id: string,
  input: CreateRecurringInput,
): Promise<void> {
  if (!input.name.trim()) throw new Error("Title is required.");
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    throw new Error("Amount must be greater than zero.");
  }

  if (!isTauriRuntime()) {
    const existing = readFallback<RecurringTransaction>(FALLBACK_RECURRING_KEY);
    writeFallback(
      FALLBACK_RECURRING_KEY,
      existing.map((r) =>
        r.id === id
          ? {
              ...r,
              name: input.name.trim(),
              type: input.type,
              account_id: input.accountId,
              category_id: input.categoryId,
              amount: input.amount,
              cadence: input.cadence,
              next_due_date: input.nextDueDate,
            }
          : r,
      ),
    );
    return;
  }

  const db = await getDb();
  await db.execute(
    `UPDATE recurring_transactions
     SET name = $1, type = $2, account_id = $3, category_id = $4, amount = $5, cadence = $6, next_due_date = $7
     WHERE id = $8`,
    [
      input.name.trim(),
      input.type,
      input.accountId,
      input.categoryId,
      input.amount,
      input.cadence,
      input.nextDueDate,
      id,
    ],
  );
}

export async function setRecurringActive(
  id: string,
  active: boolean,
): Promise<void> {
  const flag = active ? 1 : 0;
  if (!isTauriRuntime()) {
    const existing = readFallback<RecurringTransaction>(FALLBACK_RECURRING_KEY);
    writeFallback(
      FALLBACK_RECURRING_KEY,
      existing.map((r) => (r.id === id ? { ...r, is_active: flag } : r)),
    );
    return;
  }
  const db = await getDb();
  await db.execute(
    "UPDATE recurring_transactions SET is_active = $1 WHERE id = $2",
    [flag, id],
  );
}

export async function deleteRecurringTransaction(id: string): Promise<void> {
  if (!isTauriRuntime()) {
    const existing = readFallback<RecurringTransaction>(FALLBACK_RECURRING_KEY);
    writeFallback(
      FALLBACK_RECURRING_KEY,
      existing.filter((r) => r.id !== id),
    );
    return;
  }
  const db = await getDb();
  await db.execute("DELETE FROM recurring_transactions WHERE id = $1", [id]);
}

export async function postRecurringTransaction(
  item: RecurringTransaction,
): Promise<void> {
  const today = getTodayIsoDate();
  if (item.type === "expense") {
    await recordExpense({
      accountId: item.account_id,
      categoryId: item.category_id,
      amount: item.amount,
      note: item.name,
      occurredAt: today,
    });
  } else {
    await recordIncome({
      accountId: item.account_id,
      amount: item.amount,
      routeMode: item.category_id ? "single" : "auto",
      targetCategoryId: item.category_id,
      note: item.name,
      occurredAt: today,
    });
  }

  const nextDue = advanceDueDate(item.next_due_date, item.cadence);
  if (!isTauriRuntime()) {
    const existing = readFallback<RecurringTransaction>(FALLBACK_RECURRING_KEY);
    writeFallback(
      FALLBACK_RECURRING_KEY,
      existing.map((r) =>
        r.id === item.id ? { ...r, next_due_date: nextDue } : r,
      ),
    );
    return;
  }

  const db = await getDb();
  await db.execute(
    "UPDATE recurring_transactions SET next_due_date = $1 WHERE id = $2",
    [nextDue, item.id],
  );
}
