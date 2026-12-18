import Database from "@tauri-apps/plugin-sql";
import type {
  Account,
  AccountAllocation,
  AccountType,
  AppSettings,
  BackupPayload,
  CardNetwork,
  Category,
  Centavos,
  RecurringCadence,
  RecurringTransaction,
  Transaction,
} from "../types/domain";
import {
  getAllocatableInflow,
  rebalanceEnvelopes,
  splitAmountByTargets,
} from "./finance";
import {
  advanceDueDate,
  getTodayIsoDate,
  validateBackupPayload,
} from "./export";

const DB_URL = "sqlite:fold.db";
const FALLBACK_ACCOUNTS_KEY = "fold:accounts:v1";
const FALLBACK_CATEGORIES_KEY = "fold:categories:v1";
const FALLBACK_ALLOCATIONS_KEY = "fold:allocations:v1";
const FALLBACK_TRANSACTIONS_KEY = "fold:transactions:v1";
const FALLBACK_RECURRING_KEY = "fold:recurring:v1";
const FALLBACK_SETTINGS_KEY = "fold:settings:v1";

let dbPromise: Promise<Database> | null = null;

function isTauriRuntime(): boolean {
  return (
    typeof window !== "undefined" &&
    ("__TAURI_INTERNALS__" in window || "__TAURI__" in window)
  );
}

export async function getDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = Database.load(DB_URL).then(async (db) => {
      await db.execute("PRAGMA foreign_keys = ON;");
      await db.execute("PRAGMA journal_mode = WAL;");
      await db.execute("PRAGMA busy_timeout = 5000;");
      return db;
    });
  }
  return dbPromise;
}

let writeQueue: Promise<void> = Promise.resolve();

/**
 * Serializes multi-step SQLite writes in-process without issuing manual
 * BEGIN/COMMIT across tauri-plugin-sql's multi-connection SqlitePool
 * (which otherwise causes SQLITE_BUSY / database-locked errors).
 */
async function withWriteLock<T>(work: () => Promise<T>): Promise<T> {
  const previous = writeQueue;
  let release!: () => void;
  writeQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await work();
  } finally {
    release();
  }
}

export function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) return err.message;
  if (typeof err === "string" && err.trim()) return err;
  if (
    err &&
    typeof err === "object" &&
    "message" in err &&
    typeof (err as { message?: unknown }).message === "string" &&
    (err as { message: string }).message.trim()
  ) {
    return (err as { message: string }).message;
  }
  return fallback;
}

async function getAccountById(accountId: string): Promise<Account | null> {
  if (!isTauriRuntime()) {
    return (
      readFallback<Account>(FALLBACK_ACCOUNTS_KEY).find(
        (a) => a.id === accountId,
      ) ?? null
    );
  }
  const db = await getDb();
  const rows = await db.select<Account[]>(
    "SELECT * FROM accounts WHERE id = $1 LIMIT 1",
    [accountId],
  );
  return rows[0] ?? null;
}

export function createId(): string {
  return crypto.randomUUID();
}

function nowIso(): string {
  return new Date().toISOString();
}

// --- Browser localStorage fallback helpers (used only outside Tauri) ---
function readFallback<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

function writeFallback<T>(key: string, data: T[]): void {
  localStorage.setItem(key, JSON.stringify(data));
}

// ============================================================================
// Accounts
// ============================================================================

export interface CreateAccountInput {
  name: string;
  type: AccountType;
  total_balance: Centavos;
  maintaining_balance: Centavos;
  visual_color: string;
  visual_icon?: string;
  card_network?: CardNetwork;
  issuer?: string;
}

export interface UpdateAccountInput {
  name: string;
  type: AccountType;
  total_balance: Centavos;
  maintaining_balance: Centavos;
  visual_color: string;
  card_network: CardNetwork;
  issuer: string;
}

export async function listAccounts(includeArchived = false): Promise<Account[]> {
  if (!isTauriRuntime()) {
    const all = readFallback<Account>(FALLBACK_ACCOUNTS_KEY);
    const filtered = includeArchived ? all : all.filter((a) => a.is_archived === 0);
    return filtered.sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
  }
  const db = await getDb();
  const where = includeArchived ? "" : "WHERE is_archived = 0";
  return db.select<Account[]>(
    `SELECT * FROM accounts ${where} ORDER BY type ASC, name ASC`,
  );
}

export async function createAccount(input: CreateAccountInput): Promise<Account> {
  const id = createId();
  const timestamp = nowIso();
  const defaultIcon =
    input.type === "card"
      ? "credit-card"
      : input.type === "wallet"
        ? "wallet"
        : "smartphone";
  const account: Account = {
    id,
    name: input.name.trim(),
    type: input.type,
    total_balance: input.total_balance,
    maintaining_balance: Math.max(0, input.maintaining_balance),
    visual_color: input.visual_color,
    visual_icon: input.visual_icon ?? defaultIcon,
    card_network: input.type === "card" ? (input.card_network ?? "none") : "none",
    issuer: input.issuer?.trim() ?? "",
    is_archived: 0,
    created_at: timestamp,
    updated_at: timestamp,
  };

  if (!isTauriRuntime()) {
    const all = readFallback<Account>(FALLBACK_ACCOUNTS_KEY);
    writeFallback(FALLBACK_ACCOUNTS_KEY, [...all, account]);
    return account;
  }

  const db = await getDb();
  await db.execute(
    `INSERT INTO accounts (
      id, name, type, total_balance, maintaining_balance, visual_color, visual_icon, card_network, issuer, created_at, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      account.id,
      account.name,
      account.type,
      account.total_balance,
      account.maintaining_balance,
      account.visual_color,
      account.visual_icon,
      account.card_network,
      account.issuer,
      account.created_at,
      account.updated_at,
    ],
  );
  return account;
}

export async function updateAccount(
  id: string,
  input: UpdateAccountInput,
): Promise<void> {
  const updatedAt = nowIso();
  const network: CardNetwork = input.type === "card" ? input.card_network : "none";

  if (!isTauriRuntime()) {
    const all = readFallback<Account>(FALLBACK_ACCOUNTS_KEY);
    writeFallback(
      FALLBACK_ACCOUNTS_KEY,
      all.map((a) =>
        a.id === id
          ? {
              ...a,
              name: input.name.trim(),
              type: input.type,
              total_balance: input.total_balance,
              maintaining_balance: Math.max(0, input.maintaining_balance),
              visual_color: input.visual_color,
              card_network: network,
              issuer: input.issuer.trim(),
              updated_at: updatedAt,
            }
          : a,
      ),
    );
    return;
  }

  const db = await getDb();
  await db.execute(
    `UPDATE accounts
     SET name = $1,
         type = $2,
         total_balance = $3,
         maintaining_balance = $4,
         visual_color = $5,
         card_network = $6,
         issuer = $7,
         updated_at = $8
     WHERE id = $9`,
    [
      input.name.trim(),
      input.type,
      input.total_balance,
      Math.max(0, input.maintaining_balance),
      input.visual_color,
      network,
      input.issuer.trim(),
      updatedAt,
      id,
    ],
  );
}

export async function setAccountArchived(
  id: string,
  archived: boolean,
): Promise<void> {
  const updatedAt = nowIso();
  const flag = archived ? 1 : 0;

  if (!isTauriRuntime()) {
    const all = readFallback<Account>(FALLBACK_ACCOUNTS_KEY);
    writeFallback(
      FALLBACK_ACCOUNTS_KEY,
      all.map((a) =>
        a.id === id ? { ...a, is_archived: flag, updated_at: updatedAt } : a,
      ),
    );
    return;
  }

  const db = await getDb();
  await db.execute(
    "UPDATE accounts SET is_archived = $1, updated_at = $2 WHERE id = $3",
    [flag, updatedAt, id],
  );
}

export async function deleteAccountPermanently(id: string): Promise<void> {
  if (!isTauriRuntime()) {
    const accounts = readFallback<Account>(FALLBACK_ACCOUNTS_KEY);
    writeFallback(
      FALLBACK_ACCOUNTS_KEY,
      accounts.filter((a) => a.id !== id),
    );
    const allocs = readFallback<AccountAllocation>(FALLBACK_ALLOCATIONS_KEY);
    writeFallback(
      FALLBACK_ALLOCATIONS_KEY,
      allocs.filter((al) => al.account_id !== id),
    );
    return;
  }

  const db = await getDb();
  await db.execute("DELETE FROM accounts WHERE id = $1", [id]);
}

// ============================================================================
// Categories
// ============================================================================

export async function listCategories(): Promise<Category[]> {
  if (!isTauriRuntime()) {
    return readFallback<Category>(FALLBACK_CATEGORIES_KEY).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }
  const db = await getDb();
  return db.select<Category[]>("SELECT * FROM categories ORDER BY name ASC");
}

export async function createCategory(input: {
  name: string;
  icon?: string;
  color?: string;
}): Promise<Category> {
  const trimmed = input.name.trim();
  if (!trimmed) throw new Error("Category name is required");

  const category: Category = {
    id: createId(),
    name: trimmed,
    icon: input.icon ?? "tag",
    color: input.color ?? "#5b7cfa",
    created_at: nowIso(),
  };

  if (!isTauriRuntime()) {
    const existing = readFallback<Category>(FALLBACK_CATEGORIES_KEY);
    if (existing.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      throw new Error(`Category "${trimmed}" already exists.`);
    }
    writeFallback(FALLBACK_CATEGORIES_KEY, [...existing, category]);
    return category;
  }

  const db = await getDb();
  await db.execute(
    `INSERT INTO categories (id, name, icon, color, created_at) VALUES ($1, $2, $3, $4, $5)`,
    [category.id, category.name, category.icon, category.color, category.created_at],
  );
  return category;
}

export async function updateCategory(
  id: string,
  input: { name: string; color: string },
): Promise<void> {
  const trimmed = input.name.trim();
  if (!trimmed) throw new Error("Category name is required");

  if (!isTauriRuntime()) {
    const existing = readFallback<Category>(FALLBACK_CATEGORIES_KEY);
    writeFallback(
      FALLBACK_CATEGORIES_KEY,
      existing.map((c) =>
        c.id === id ? { ...c, name: trimmed, color: input.color } : c,
      ),
    );
    return;
  }

  const db = await getDb();
  await db.execute(
    "UPDATE categories SET name = $1, color = $2 WHERE id = $3",
    [trimmed, input.color, id],
  );
}

export async function deleteCategory(id: string): Promise<void> {
  if (!isTauriRuntime()) {
    const cats = readFallback<Category>(FALLBACK_CATEGORIES_KEY);
    writeFallback(
      FALLBACK_CATEGORIES_KEY,
      cats.filter((c) => c.id !== id),
    );
    const allocs = readFallback<AccountAllocation>(FALLBACK_ALLOCATIONS_KEY);
    writeFallback(
      FALLBACK_ALLOCATIONS_KEY,
      allocs.filter((al) => al.category_id !== id),
    );
    return;
  }

  const db = await getDb();
  await db.execute("DELETE FROM categories WHERE id = $1", [id]);
}

// ============================================================================
// Account Allocations (Dynamic Budget Envelopes)
// ============================================================================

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

  // Delete removed categories
  for (const prev of existing) {
    if (!keptCategoryIds.has(prev.category_id)) {
      await db.execute("DELETE FROM account_allocations WHERE id = $1", [prev.id]);
    }
  }

  // Upsert active categories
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

// ============================================================================
// Transactions & Transfers (with exact envelope split tracking & rollback)
// ============================================================================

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
    parsedSplit = tx.split_json ? (JSON.parse(tx.split_json) as Record<string, Centavos>) : {};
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

export async function getSettings(): Promise<AppSettings> {
  if (!isTauriRuntime()) {
    try {
      const raw = localStorage.getItem(FALLBACK_SETTINGS_KEY);
      if (raw) return JSON.parse(raw) as AppSettings;
    } catch {
      // ignore
    }
    return { currency: "PHP", theme: "system" };
  }
  const db = await getDb();
  const rows = await db.select<{ key: string; value: string }[]>(
    "SELECT key, value FROM settings",
  );
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const theme = map.get("theme");
  return {
    currency: map.get("currency") ?? "PHP",
    theme:
      theme === "light" || theme === "dark" || theme === "system"
        ? theme
        : "system",
  };
}

export async function updateSetting(
  key: keyof AppSettings,
  value: string,
): Promise<void> {
  if (!isTauriRuntime()) {
    const current = await getSettings();
    localStorage.setItem(
      FALLBACK_SETTINGS_KEY,
      JSON.stringify({ ...current, [key]: value }),
    );
    return;
  }
  const db = await getDb();
  await db.execute(
    "INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [key, value],
  );
}

// ============================================================================
// Recurring Transactions (Scheduled Bills & Income)
// ============================================================================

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

// ============================================================================
// Full JSON Backup & Restore
// ============================================================================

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
