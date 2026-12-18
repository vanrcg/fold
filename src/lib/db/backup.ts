import type Database from "@tauri-apps/plugin-sql";
import type {
  Account,
  AccountAllocation,
  BackupPayload,
  Category,
  RecurringTransaction,
  Transaction,
} from "../../types/domain";
import { validateBackupPayload } from "../export";
import { isTauriRuntime } from "../platform";
import { listAccounts, listCategories } from "./accounts";
import { listAllAllocations } from "./allocations";
import {
  FALLBACK_ACCOUNTS_KEY,
  FALLBACK_ALLOCATIONS_KEY,
  FALLBACK_CATEGORIES_KEY,
  FALLBACK_RECURRING_KEY,
  FALLBACK_SETTINGS_KEY,
  FALLBACK_TRANSACTIONS_KEY,
  getDb,
  getSettings,
  nowIso,
  withWriteLock,
  writeFallback,
} from "./core";
import { listRecurringTransactions } from "./recurring";
import { listTransactions } from "./transactions";

export async function exportFullBackup(): Promise<BackupPayload> {
  const [settings, accounts, categories, allocations, transactions, recurring] =
    await Promise.all([
      getSettings(),
      listAccounts(true),
      listCategories(),
      listAllAllocations(),
      listTransactions(null),
      listRecurringTransactions(),
    ]);

  return {
    version: 1,
    exported_at: nowIso(),
    settings,
    accounts,
    categories,
    allocations,
    transactions,
    recurring,
  };
}

async function readSnapshotFromDb(db: Database): Promise<BackupPayload> {
  const [
    settingRows,
    accounts,
    categories,
    allocations,
    transactions,
    recurring,
  ] = await Promise.all([
    db.select<{ key: string; value: string }[]>("SELECT key, value FROM settings"),
    db.select<Account[]>("SELECT * FROM accounts ORDER BY type ASC, name ASC"),
    db.select<Category[]>("SELECT * FROM categories ORDER BY name ASC"),
    db.select<AccountAllocation[]>(
      "SELECT * FROM account_allocations ORDER BY target_percent DESC",
    ),
    db.select<Transaction[]>(
      "SELECT * FROM transactions ORDER BY occurred_at DESC, created_at DESC",
    ),
    db.select<RecurringTransaction[]>(
      "SELECT * FROM recurring_transactions ORDER BY next_due_date ASC",
    ),
  ]);

  const map = new Map(settingRows.map((r) => [r.key, r.value]));
  const theme = map.get("theme");
  return {
    version: 1,
    exported_at: nowIso(),
    settings: {
      currency: map.get("currency") ?? "PHP",
      theme:
        theme === "light" || theme === "dark" || theme === "system"
          ? theme
          : "system",
    },
    accounts,
    categories,
    allocations,
    transactions,
    recurring,
  };
}

async function writeSnapshotToDb(
  db: Database,
  payload: BackupPayload,
): Promise<void> {
  await db.execute("DELETE FROM transactions");
  await db.execute("DELETE FROM recurring_transactions");
  await db.execute("DELETE FROM account_allocations");
  await db.execute("DELETE FROM categories");
  await db.execute("DELETE FROM accounts");

  await db.execute(
    "INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ["currency", payload.settings.currency],
  );
  await db.execute(
    "INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ["theme", payload.settings.theme],
  );

  for (const acc of payload.accounts) {
    await db.execute(
      `INSERT INTO accounts (
        id, name, type, total_balance, maintaining_balance, visual_color, visual_icon, card_network, issuer, is_archived, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        acc.id,
        acc.name,
        acc.type,
        acc.total_balance,
        acc.maintaining_balance,
        acc.visual_color,
        acc.visual_icon,
        acc.card_network ?? "none",
        acc.issuer,
        acc.is_archived,
        acc.created_at,
        acc.updated_at,
      ],
    );
  }

  for (const cat of payload.categories) {
    await db.execute(
      `INSERT INTO categories (id, name, icon, color, created_at) VALUES ($1, $2, $3, $4, $5)`,
      [cat.id, cat.name, cat.icon, cat.color, cat.created_at],
    );
  }

  for (const al of payload.allocations) {
    await db.execute(
      `INSERT INTO account_allocations (
        id, account_id, category_id, target_percent, allocated_amount, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        al.id,
        al.account_id,
        al.category_id,
        al.target_percent,
        al.allocated_amount,
        al.updated_at,
      ],
    );
  }

  for (const tx of payload.transactions) {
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
        tx.split_json ?? "{}",
        tx.occurred_at,
        tx.created_at,
      ],
    );
  }

  for (const rec of payload.recurring) {
    await db.execute(
      `INSERT INTO recurring_transactions (
        id, name, type, account_id, category_id, amount, cadence, next_due_date, is_active, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        rec.id,
        rec.name,
        rec.type,
        rec.account_id,
        rec.category_id,
        rec.amount,
        rec.cadence,
        rec.next_due_date,
        rec.is_active,
        rec.created_at,
      ],
    );
  }
}

export async function restoreFullBackup(payload: BackupPayload): Promise<void> {
  const validated = validateBackupPayload(payload);

  if (!isTauriRuntime()) {
    const previous = await exportFullBackup();
    try {
      localStorage.setItem(
        FALLBACK_SETTINGS_KEY,
        JSON.stringify(validated.settings),
      );
      writeFallback(FALLBACK_ACCOUNTS_KEY, validated.accounts);
      writeFallback(FALLBACK_CATEGORIES_KEY, validated.categories);
      writeFallback(FALLBACK_ALLOCATIONS_KEY, validated.allocations);
      writeFallback(FALLBACK_TRANSACTIONS_KEY, validated.transactions);
      writeFallback(FALLBACK_RECURRING_KEY, validated.recurring);
    } catch (err) {
      localStorage.setItem(
        FALLBACK_SETTINGS_KEY,
        JSON.stringify(previous.settings),
      );
      writeFallback(FALLBACK_ACCOUNTS_KEY, previous.accounts);
      writeFallback(FALLBACK_CATEGORIES_KEY, previous.categories);
      writeFallback(FALLBACK_ALLOCATIONS_KEY, previous.allocations);
      writeFallback(FALLBACK_TRANSACTIONS_KEY, previous.transactions);
      writeFallback(FALLBACK_RECURRING_KEY, previous.recurring);
      throw err;
    }
    return;
  }

  const db = await getDb();
  await withWriteLock(async () => {
    const previous = await readSnapshotFromDb(db);
    try {
      await writeSnapshotToDb(db, validated);
    } catch (err) {
      await writeSnapshotToDb(db, previous);
      throw err;
    }
  });
}
