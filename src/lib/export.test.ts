import { describe, expect, it } from "vitest";
import type {
  Account,
  BackupPayload,
  Category,
  Transaction,
} from "../types/domain";
import {
  advanceDueDate,
  buildTransactionsCsv,
  validateBackupPayload,
} from "./export";

function makeValidBackup(): BackupPayload {
  return {
    version: 1,
    exported_at: "2026-01-15T00:00:00.000Z",
    settings: { currency: "PHP", theme: "dark" },
    accounts: [
      {
        id: "acc-1",
        name: "BPI Card",
        type: "card",
        total_balance: 1000000,
        maintaining_balance: 200000,
        visual_color: "#1e293b",
        visual_icon: "credit-card",
        card_network: "visa",
        issuer: "BPI",
        is_archived: 0,
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "acc-2",
        name: "Cash Wallet",
        type: "wallet",
        total_balance: 50000,
        maintaining_balance: 0,
        visual_color: "#0f766e",
        visual_icon: "wallet",
        card_network: "none",
        issuer: "",
        is_archived: 0,
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
    ],
    categories: [
      {
        id: "cat-1",
        name: "Food",
        icon: "utensils",
        color: "#f97316",
        created_at: "2026-01-01T00:00:00.000Z",
      },
    ],
    allocations: [
      {
        id: "al-1",
        account_id: "acc-1",
        category_id: "cat-1",
        target_percent: 50,
        allocated_amount: 400000,
        updated_at: "2026-01-01T00:00:00.000Z",
      },
    ],
    transactions: [
      {
        id: "tx-1",
        type: "expense",
        account_id: "acc-1",
        to_account_id: null,
        category_id: "cat-1",
        to_category_id: null,
        amount: 25050,
        note: "Groceries",
        split_json: "{}",
        occurred_at: "2026-01-10",
        created_at: "2026-01-10T10:00:00.000Z",
      },
    ],
    recurring: [
      {
        id: "rec-1",
        name: "Internet",
        type: "expense",
        account_id: "acc-1",
        category_id: "cat-1",
        amount: 150000,
        cadence: "monthly",
        next_due_date: "2026-01-31",
        is_active: 1,
        created_at: "2026-01-01T00:00:00.000Z",
      },
    ],
  };
}

describe("advanceDueDate", () => {
  it("advances weekly and biweekly cadences accurately", () => {
    expect(advanceDueDate("2026-01-28", "weekly")).toBe("2026-02-04");
    expect(advanceDueDate("2026-01-20", "biweekly")).toBe("2026-02-03");
  });

  it("clamps monthly cadence to month-end instead of overflowing", () => {
    expect(advanceDueDate("2026-01-31", "monthly")).toBe("2026-02-28");
    expect(advanceDueDate("2024-01-31", "monthly")).toBe("2024-02-29");
    expect(advanceDueDate("2026-03-31", "monthly")).toBe("2026-04-30");
    expect(advanceDueDate("2026-12-31", "monthly")).toBe("2027-01-31");
  });
});

describe("buildTransactionsCsv", () => {
  it("escapes commas, quotes, and newlines and formats centavos", () => {
    const accounts: Account[] = makeValidBackup().accounts;
    const categories: Category[] = makeValidBackup().categories;
    const txs: Transaction[] = [
      {
        id: "tx-1",
        type: "expense",
        account_id: "acc-1",
        to_account_id: null,
        category_id: "cat-1",
        to_category_id: null,
        amount: 12345,
        note: 'Lunch, "special"\nwith team',
        split_json: "{}",
        occurred_at: "2026-01-12T08:00:00.000Z",
        created_at: "2026-01-12T08:00:00.000Z",
      },
      {
        id: "tx-2",
        type: "transfer",
        account_id: "acc-1",
        to_account_id: "acc-2",
        category_id: null,
        to_category_id: null,
        amount: 50000,
        note: "ATM",
        split_json: "{}",
        occurred_at: "2026-01-13",
        created_at: "2026-01-13T08:00:00.000Z",
      },
    ];

    const csv = buildTransactionsCsv(txs, accounts, categories);
    expect(csv).toBe(
      [
        "Date,Type,Account,To Account,Category,Amount,Note",
        '2026-01-12,expense,BPI Card,,Food,123.45,"Lunch, ""special""\nwith team"',
        "2026-01-13,transfer,BPI Card,Cash Wallet,Unallocated,500.00,ATM",
      ].join("\n"),
    );
  });
});

describe("validateBackupPayload", () => {
  it("accepts a valid backup and defaults omitted legacy v1 fields", () => {
    const payload = makeValidBackup();
    const legacy = {
      ...payload,
      accounts: payload.accounts.map(({ card_network: _, ...rest }) => rest),
      transactions: payload.transactions.map(({ split_json: _, ...rest }) => rest),
    };
    const validated = validateBackupPayload(legacy);
    expect(validated.accounts[0].card_network).toBe("none");
    expect(validated.transactions[0].split_json).toBe("{}");
  });

  it("rejects non-integer centavos, invalid enums, and negative maintaining balance", () => {
    const badFloat = makeValidBackup();
    badFloat.accounts[0].total_balance = 100.5;
    expect(() => validateBackupPayload(badFloat)).toThrow(/integer centavo/i);

    const badMaint = makeValidBackup();
    badMaint.accounts[0].maintaining_balance = -1;
    expect(() => validateBackupPayload(badMaint)).toThrow(/>= 0/);

    const badNetwork = makeValidBackup();
    (badNetwork.accounts[0] as unknown as Record<string, unknown>).card_network =
      "amex";
    expect(() => validateBackupPayload(badNetwork)).toThrow(/card_network/);

    const badCadence = makeValidBackup();
    (badCadence.recurring[0] as unknown as Record<string, unknown>).cadence =
      "yearly";
    expect(() => validateBackupPayload(badCadence)).toThrow(/cadence/);

    const zeroTx = makeValidBackup();
    zeroTx.transactions[0].amount = 0;
    expect(() => validateBackupPayload(zeroTx)).toThrow(/greater than zero/i);
  });

  it("rejects broken foreign keys across allocations, transactions, and recurring", () => {
    const badAlloc = makeValidBackup();
    badAlloc.allocations[0].category_id = "cat-missing";
    expect(() => validateBackupPayload(badAlloc)).toThrow(/Broken foreign key/);

    const badTxAcc = makeValidBackup();
    badTxAcc.transactions[0].account_id = "acc-missing";
    expect(() => validateBackupPayload(badTxAcc)).toThrow(/Broken foreign key/);

    const badTxToAcc = makeValidBackup();
    badTxToAcc.transactions[0].to_account_id = "acc-missing";
    expect(() => validateBackupPayload(badTxToAcc)).toThrow(/Broken foreign key/);

    const badRecCat = makeValidBackup();
    badRecCat.recurring[0].category_id = "cat-missing";
    expect(() => validateBackupPayload(badRecCat)).toThrow(/Broken foreign key/);
  });

  it("rejects duplicate IDs, duplicate category names, and malformed split_json", () => {
    const dupCat = makeValidBackup();
    dupCat.categories.push({ ...dupCat.categories[0], id: "cat-2" });
    expect(() => validateBackupPayload(dupCat)).toThrow(/Duplicate category name/);

    const badSplit = makeValidBackup();
    badSplit.transactions[0].split_json = "{not-json";
    expect(() => validateBackupPayload(badSplit)).toThrow(/malformed JSON/i);
  });
});
