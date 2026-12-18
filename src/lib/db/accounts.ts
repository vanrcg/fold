import type {
  Account,
  AccountAllocation,
  AccountType,
  CardNetwork,
  Category,
  Centavos,
} from "../../types/domain";
import { isTauriRuntime } from "../platform";
import {
  createId,
  FALLBACK_ACCOUNTS_KEY,
  FALLBACK_ALLOCATIONS_KEY,
  FALLBACK_CATEGORIES_KEY,
  getDb,
  nowIso,
  readFallback,
  writeFallback,
} from "./core";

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

export async function getAccountById(accountId: string): Promise<Account | null> {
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

export async function listAccounts(includeArchived = false): Promise<Account[]> {
  if (!isTauriRuntime()) {
    const all = readFallback<Account>(FALLBACK_ACCOUNTS_KEY);
    const filtered = includeArchived ? all : all.filter((a) => a.is_archived === 0);
    return filtered.sort(
      (a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name),
    );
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
    if (
      existing.some(
        (c) => c.id !== id && c.name.toLowerCase() === trimmed.toLowerCase(),
      )
    ) {
      throw new Error(`Category "${trimmed}" already exists.`);
    }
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
