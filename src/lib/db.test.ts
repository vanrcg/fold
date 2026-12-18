import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  Account,
  AccountAllocation,
  BackupPayload,
  Category,
  RecurringTransaction,
  Transaction,
} from "../types/domain";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe("db.ts fallback storage flows", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal("localStorage", createMemoryStorage());
    vi.stubGlobal("window", {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("handles expense, income (with maintaining refill), transfer, rebalance, and rollback", async () => {
    const db = await import("./db");

    const card = await db.createAccount({
      name: "BPI",
      type: "card",
      total_balance: 150000, // 500 deficit below 2,000 maintaining
      maintaining_balance: 200000,
      visual_color: "#1e293b",
      card_network: "visa",
    });
    const wallet = await db.createAccount({
      name: "Wallet",
      type: "wallet",
      total_balance: 100000,
      maintaining_balance: 0,
      visual_color: "#0f766e",
    });
    const food = await db.createCategory({ name: "Food" });
    const bills = await db.createCategory({ name: "Bills" });

    await db.saveAccountAllocations(
      card,
      [
        { categoryId: food.id, targetPercent: 50 },
        { categoryId: bills.id, targetPercent: 50 },
      ],
      false,
    );

    // Income 1,000 -> 500 tops up maintaining reserve, 500 splits 250/250
    const inc = await db.recordIncome({
      accountId: card.id,
      amount: 100000,
      routeMode: "auto",
      note: "Salary",
      occurredAt: "2026-01-10",
    });
    let accounts = await db.listAccounts();
    expect(accounts.find((a) => a.id === card.id)?.total_balance).toBe(250000);
    let cardAllocs = await db.listAllocationsByAccount(card.id);
    expect(cardAllocs.find((a) => a.category_id === food.id)?.allocated_amount).toBe(25000);
    expect(cardAllocs.find((a) => a.category_id === bills.id)?.allocated_amount).toBe(25000);

    // Expense 100 from Food envelope
    const exp = await db.recordExpense({
      accountId: card.id,
      categoryId: food.id,
      amount: 10000,
      note: "Lunch",
      occurredAt: "2026-01-11",
    });
    accounts = await db.listAccounts();
    expect(accounts.find((a) => a.id === card.id)?.total_balance).toBe(240000);
    cardAllocs = await db.listAllocationsByAccount(card.id);
    expect(cardAllocs.find((a) => a.category_id === food.id)?.allocated_amount).toBe(15000);

    // Transfer 50 from Wallet (unallocated) -> Card (single Bills envelope)
    const xfer = await db.recordTransfer({
      fromAccountId: wallet.id,
      fromCategoryId: null,
      toAccountId: card.id,
      toRouteMode: "single",
      toCategoryId: bills.id,
      amount: 5000,
      note: "Top up",
      occurredAt: "2026-01-12",
    });
    accounts = await db.listAccounts();
    expect(accounts.find((a) => a.id === wallet.id)?.total_balance).toBe(95000);
    expect(accounts.find((a) => a.id === card.id)?.total_balance).toBe(245000);
    cardAllocs = await db.listAllocationsByAccount(card.id);
    expect(cardAllocs.find((a) => a.category_id === bills.id)?.allocated_amount).toBe(30000);

    // Roll back transfer, expense, and income -> returns to initial balances & 0 envelopes
    await db.deleteTransactionWithRollback(xfer);
    await db.deleteTransactionWithRollback(exp);
    await db.deleteTransactionWithRollback(inc);
    accounts = await db.listAccounts();
    expect(accounts.find((a) => a.id === card.id)?.total_balance).toBe(150000);
    expect(accounts.find((a) => a.id === wallet.id)?.total_balance).toBe(100000);
    cardAllocs = await db.listAllocationsByAccount(card.id);
    expect(cardAllocs.find((a) => a.category_id === food.id)?.allocated_amount).toBe(0);
    expect(cardAllocs.find((a) => a.category_id === bills.id)?.allocated_amount).toBe(0);

    // Rebalance with 1,000,000 total / 200,000 maintaining -> 400,000 each
    await db.updateAccount(card.id, {
      name: card.name,
      type: card.type,
      total_balance: 1000000,
      maintaining_balance: 200000,
      visual_color: card.visual_color,
      card_network: card.card_network,
      issuer: card.issuer,
    });
    const updatedCard = (await db.listAccounts()).find((a) => a.id === card.id)!;
    await db.applyAccountRebalance(updatedCard, cardAllocs);
    const rebalanced = await db.listAllocationsByAccount(card.id);
    expect(rebalanced.find((a) => a.category_id === food.id)?.allocated_amount).toBe(400000);
    expect(rebalanced.find((a) => a.category_id === bills.id)?.allocated_amount).toBe(400000);
  });

  it("exports all transactions without 500/10k cap and round-trips restoreFullBackup", async () => {
    const db = await import("./db");
    const acc = await db.createAccount({
      name: "Main",
      type: "wallet",
      total_balance: 1000000,
      maintaining_balance: 0,
      visual_color: "#1e293b",
    });

    // Seed 520 transactions directly via restoreFullBackup to verify uncapped export
    const txs: Transaction[] = Array.from({ length: 520 }, (_, i) => ({
      id: `tx-${i}`,
      type: "expense",
      account_id: acc.id,
      to_account_id: null,
      category_id: null,
      to_category_id: null,
      amount: 100,
      note: `Item ${i}`,
      split_json: "{}",
      occurred_at: "2026-01-01",
      created_at: `2026-01-01T00:00:${String(i % 60).padStart(2, "0")}.000Z`,
    }));

    const initial: BackupPayload = {
      version: 1,
      exported_at: "2026-01-01T00:00:00.000Z",
      settings: { currency: "USD", theme: "dark" },
      accounts: [acc],
      categories: [],
      allocations: [],
      transactions: txs,
      recurring: [],
    };
    await db.restoreFullBackup(initial);

    const exported = await db.exportFullBackup();
    expect(exported.transactions).toHaveLength(520);
    expect(exported.settings).toEqual({ currency: "USD", theme: "dark" });

    // Reject FK-broken backup without clearing existing data
    const broken: BackupPayload = {
      ...exported,
      transactions: [
        {
          ...txs[0],
          account_id: "non-existent-account",
        },
      ],
    };
    await expect(db.restoreFullBackup(broken)).rejects.toThrow(/Broken foreign key/);
    expect((await db.exportFullBackup()).transactions).toHaveLength(520);
  });

  it("updates transactions atomically with rollback/re-apply and edits/pauses recurring items", async () => {
    const db = await import("./db");

    const card = await db.createAccount({
      name: "Card",
      type: "card",
      total_balance: 100000,
      maintaining_balance: 0,
      visual_color: "#1e293b",
    });
    const wallet = await db.createAccount({
      name: "Wallet",
      type: "wallet",
      total_balance: 50000,
      maintaining_balance: 0,
      visual_color: "#0f766e",
    });
    const food = await db.createCategory({ name: "Food" });
    const bills = await db.createCategory({ name: "Bills" });

    await db.saveAccountAllocations(
      card,
      [
        { categoryId: food.id, targetPercent: 50, exactAmount: 50000 },
        { categoryId: bills.id, targetPercent: 50, exactAmount: 50000 },
      ],
      true,
    );

    // Record 100 expense on Card/Food -> Card 900, Food 400
    const exp = await db.recordExpense({
      accountId: card.id,
      categoryId: food.id,
      amount: 10000,
      note: "Lunch",
      occurredAt: "2026-01-10",
    });

    // Edit to 250 expense on Card/Bills -> Card 750, Food restored to 500, Bills 250
    const edited = await db.updateTransactionWithRollback(exp, {
      accountId: card.id,
      categoryId: bills.id,
      amount: 25000,
      note: "Electric bill",
      occurredAt: "2026-01-11",
    });
    expect(edited.id).toBe(exp.id);
    expect(edited.amount).toBe(25000);
    expect(edited.category_id).toBe(bills.id);

    const accounts = await db.listAccounts();
    expect(accounts.find((a) => a.id === card.id)?.total_balance).toBe(75000);
    const allocs = await db.listAllocationsByAccount(card.id);
    expect(allocs.find((a) => a.category_id === food.id)?.allocated_amount).toBe(50000);
    expect(allocs.find((a) => a.category_id === bills.id)?.allocated_amount).toBe(25000);

    // Recurring create, edit, pause/resume
    const rec = await db.createRecurringTransaction({
      name: "Internet",
      type: "expense",
      accountId: card.id,
      categoryId: bills.id,
      amount: 150000,
      cadence: "monthly",
      nextDueDate: "2026-01-31",
    });
    await db.updateRecurringTransaction(rec.id, {
      name: "Fiber Internet",
      type: "expense",
      accountId: wallet.id,
      categoryId: null,
      amount: 180000,
      cadence: "monthly",
      nextDueDate: "2026-02-15",
    });
    await db.setRecurringActive(rec.id, false);
    let recs = await db.listRecurringTransactions();
    expect(recs[0].name).toBe("Fiber Internet");
    expect(recs[0].amount).toBe(180000);
    expect(recs[0].is_active).toBe(0);

    await db.setRecurringActive(rec.id, true);
    recs = await db.listRecurringTransactions();
    expect(recs[0].is_active).toBe(1);
  });
});

describe("db.ts SQLite atomic restoreFullBackup", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock("@tauri-apps/plugin-sql");
  });

  it("rolls back to exact prior snapshot on mid-restore SQLite failure and rejects corrupt backups before DELETE", async () => {
    vi.resetModules();

    const state = {
      settings: new Map<string, string>([
        ["currency", "PHP"],
        ["theme", "light"],
      ]),
      accounts: [
        {
          id: "old-acc",
          name: "Old Bank",
          type: "card",
          total_balance: 500000,
          maintaining_balance: 100000,
          visual_color: "#111827",
          visual_icon: "credit-card",
          card_network: "visa",
          issuer: "BDO",
          is_archived: 0,
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-01T00:00:00.000Z",
        },
      ] as Account[],
      categories: [
        {
          id: "old-cat",
          name: "Old Food",
          icon: "utensils",
          color: "#f97316",
          created_at: "2026-01-01T00:00:00.000Z",
        },
      ] as Category[],
      allocations: [
        {
          id: "old-al",
          account_id: "old-acc",
          category_id: "old-cat",
          target_percent: 40,
          allocated_amount: 160000,
          updated_at: "2026-01-01T00:00:00.000Z",
        },
      ] as AccountAllocation[],
      transactions: [
        {
          id: "old-tx",
          type: "expense",
          account_id: "old-acc",
          to_account_id: null,
          category_id: "old-cat",
          to_category_id: null,
          amount: 15000,
          note: "Old meal",
          split_json: "{}",
          occurred_at: "2026-01-05",
          created_at: "2026-01-05T00:00:00.000Z",
        },
      ] as Transaction[],
      recurring: [
        {
          id: "old-rec",
          name: "Old Rent",
          type: "expense",
          account_id: "old-acc",
          category_id: "old-cat",
          amount: 100000,
          cadence: "monthly",
          next_due_date: "2026-02-01",
          is_active: 1,
          created_at: "2026-01-01T00:00:00.000Z",
        },
      ] as RecurringTransaction[],
    };

    let failOnTxInsertOnce = false;
    let deleteCallCount = 0;

    const mockDb = {
      async select<T>(sql: string): Promise<T> {
        if (sql.includes("FROM settings")) {
          return Array.from(state.settings.entries()).map(([key, value]) => ({
            key,
            value,
          })) as T;
        }
        if (sql.includes("FROM accounts")) return [...state.accounts] as T;
        if (sql.includes("FROM categories")) return [...state.categories] as T;
        if (sql.includes("FROM account_allocations"))
          return [...state.allocations] as T;
        if (sql.includes("FROM transactions")) return [...state.transactions] as T;
        if (sql.includes("FROM recurring_transactions"))
          return [...state.recurring] as T;
        return [] as T;
      },
      async execute(sql: string, params: unknown[] = []): Promise<void> {
        const trimmed = sql.trim();
        if (trimmed.startsWith("PRAGMA")) return;
        if (trimmed === "DELETE FROM transactions") {
          deleteCallCount++;
          state.transactions = [];
          return;
        }
        if (trimmed === "DELETE FROM recurring_transactions") {
          state.recurring = [];
          return;
        }
        if (trimmed === "DELETE FROM account_allocations") {
          state.allocations = [];
          return;
        }
        if (trimmed === "DELETE FROM categories") {
          state.categories = [];
          return;
        }
        if (trimmed === "DELETE FROM accounts") {
          state.accounts = [];
          return;
        }
        if (trimmed.startsWith("INSERT INTO settings")) {
          state.settings.set(String(params[0]), String(params[1]));
          return;
        }
        if (trimmed.startsWith("INSERT INTO accounts")) {
          state.accounts.push({
            id: params[0] as string,
            name: params[1] as string,
            type: params[2] as Account["type"],
            total_balance: params[3] as number,
            maintaining_balance: params[4] as number,
            visual_color: params[5] as string,
            visual_icon: params[6] as string,
            card_network: params[7] as Account["card_network"],
            issuer: params[8] as string,
            is_archived: params[9] as number,
            created_at: params[10] as string,
            updated_at: params[11] as string,
          });
          return;
        }
        if (trimmed.startsWith("INSERT INTO categories")) {
          state.categories.push({
            id: params[0] as string,
            name: params[1] as string,
            icon: params[2] as string,
            color: params[3] as string,
            created_at: params[4] as string,
          });
          return;
        }
        if (trimmed.startsWith("INSERT INTO account_allocations")) {
          state.allocations.push({
            id: params[0] as string,
            account_id: params[1] as string,
            category_id: params[2] as string,
            target_percent: params[3] as number,
            allocated_amount: params[4] as number,
            updated_at: params[5] as string,
          });
          return;
        }
        if (trimmed.startsWith("INSERT INTO transactions")) {
          if (failOnTxInsertOnce) {
            failOnTxInsertOnce = false;
            throw new Error("Simulated SQLite disk-full failure");
          }
          state.transactions.push({
            id: params[0] as string,
            type: params[1] as Transaction["type"],
            account_id: params[2] as string,
            to_account_id: params[3] as string | null,
            category_id: params[4] as string | null,
            to_category_id: params[5] as string | null,
            amount: params[6] as number,
            note: params[7] as string,
            split_json: params[8] as string,
            occurred_at: params[9] as string,
            created_at: params[10] as string,
          });
          return;
        }
        if (trimmed.startsWith("INSERT INTO recurring_transactions")) {
          state.recurring.push({
            id: params[0] as string,
            name: params[1] as string,
            type: params[2] as RecurringTransaction["type"],
            account_id: params[3] as string,
            category_id: params[4] as string | null,
            amount: params[5] as number,
            cadence: params[6] as RecurringTransaction["cadence"],
            next_due_date: params[7] as string,
            is_active: params[8] as number,
            created_at: params[9] as string,
          });
        }
      },
    };

    vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
    vi.doMock("@tauri-apps/plugin-sql", () => ({
      default: {
        load: vi.fn(async () => mockDb),
      },
    }));

    const db = await import("./db");

    // 1. Corrupt FK backup rejected BEFORE any DELETE runs
    const corruptPayload: BackupPayload = {
      version: 1,
      exported_at: "2026-01-15T00:00:00.000Z",
      settings: { currency: "USD", theme: "dark" },
      accounts: [],
      categories: [],
      allocations: [],
      transactions: [
        {
          id: "bad-tx",
          type: "expense",
          account_id: "missing-acc",
          to_account_id: null,
          category_id: null,
          to_category_id: null,
          amount: 500,
          note: "Broken",
          split_json: "{}",
          occurred_at: "2026-01-15",
          created_at: "2026-01-15T00:00:00.000Z",
        },
      ],
      recurring: [],
    };
    await expect(db.restoreFullBackup(corruptPayload)).rejects.toThrow(
      /Broken foreign key/,
    );
    expect(deleteCallCount).toBe(0);
    expect(state.accounts[0].id).toBe("old-acc");

    // 2. Simulated mid-restore failure rolls back to exact prior snapshot
    failOnTxInsertOnce = true;
    const incomingPayload: BackupPayload = {
      version: 1,
      exported_at: "2026-01-15T00:00:00.000Z",
      settings: { currency: "USD", theme: "dark" },
      accounts: [
        {
          id: "new-acc",
          name: "New Bank",
          type: "wallet",
          total_balance: 99900,
          maintaining_balance: 0,
          visual_color: "#000000",
          visual_icon: "wallet",
          card_network: "none",
          issuer: "",
          is_archived: 0,
          created_at: "2026-01-15T00:00:00.000Z",
          updated_at: "2026-01-15T00:00:00.000Z",
        },
      ],
      categories: [],
      allocations: [],
      transactions: [
        {
          id: "new-tx",
          type: "expense",
          account_id: "new-acc",
          to_account_id: null,
          category_id: null,
          to_category_id: null,
          amount: 1000,
          note: "Should trigger failure",
          split_json: "{}",
          occurred_at: "2026-01-15",
          created_at: "2026-01-15T00:00:00.000Z",
        },
      ],
      recurring: [],
    };

    await expect(db.restoreFullBackup(incomingPayload)).rejects.toThrow(
      "Simulated SQLite disk-full failure",
    );

    // Prior state must be completely intact
    expect(state.settings.get("currency")).toBe("PHP");
    expect(state.settings.get("theme")).toBe("light");
    expect(state.accounts).toHaveLength(1);
    expect(state.accounts[0].id).toBe("old-acc");
    expect(state.categories[0].id).toBe("old-cat");
    expect(state.allocations[0].id).toBe("old-al");
    expect(state.transactions[0].id).toBe("old-tx");
    expect(state.recurring[0].id).toBe("old-rec");
  });
});
