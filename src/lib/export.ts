import type {
  Account,
  AccountAllocation,
  AccountType,
  BackupPayload,
  CardNetwork,
  Category,
  RecurringCadence,
  RecurringTransaction,
  Transaction,
  TransactionType,
} from "../types/domain";
import { fromCentavos } from "./finance";

export function advanceDueDate(dateStr: string, cadence: RecurringCadence): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const year = y || 1970;
  const month = m || 1;
  const day = d || 1;

  if (cadence === "weekly" || cadence === "biweekly") {
    const dt = new Date(year, month - 1, day);
    dt.setDate(dt.getDate() + (cadence === "weekly" ? 7 : 14));
    const ny = dt.getFullYear();
    const nm = String(dt.getMonth() + 1).padStart(2, "0");
    const nd = String(dt.getDate()).padStart(2, "0");
    return `${ny}-${nm}-${nd}`;
  }

  const targetMonthIndex = month; // 0-indexed next month = (month - 1) + 1
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDayOfMonth = new Date(targetYear, normalizedMonth + 1, 0).getDate();
  const clampedDay = Math.min(day, lastDayOfMonth);
  const nm = String(normalizedMonth + 1).padStart(2, "0");
  const nd = String(clampedDay).padStart(2, "0");
  return `${targetYear}-${nm}-${nd}`;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function escapeCsv(val: string): string {
  if (/[",\n\r]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function buildTransactionsCsv(
  transactions: Transaction[],
  accounts: Account[],
  categories: Category[],
): string {
  const accMap = new Map(accounts.map((a) => [a.id, a.name]));
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  const header = [
    "Date",
    "Type",
    "Account",
    "To Account",
    "Category",
    "Amount",
    "Note",
  ].join(",");

  const rows = transactions.map((tx) =>
    [
      tx.occurred_at.slice(0, 10),
      tx.type,
      accMap.get(tx.account_id) ?? "",
      tx.to_account_id ? (accMap.get(tx.to_account_id) ?? "") : "",
      tx.category_id ? (catMap.get(tx.category_id) ?? "") : "Unallocated",
      fromCentavos(tx.amount).toFixed(2),
      tx.note,
    ]
      .map(escapeCsv)
      .join(","),
  );

  return [header, ...rows].join("\n");
}

export function triggerFileDownload(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const ACCOUNT_TYPES = new Set<AccountType>(["card", "wallet", "e_wallet"]);
const CARD_NETWORKS = new Set<CardNetwork>(["visa", "mastercard", "none"]);
const TRANSACTION_TYPES = new Set<TransactionType>([
  "income",
  "expense",
  "transfer",
]);
const RECURRING_TYPES = new Set<"income" | "expense">(["income", "expense"]);
const RECURRING_CADENCES = new Set<RecurringCadence>([
  "weekly",
  "biweekly",
  "monthly",
]);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function assertRecord(val: unknown, label: string): Record<string, unknown> {
  if (!val || typeof val !== "object" || Array.isArray(val)) {
    throw new Error(`Invalid ${label}: expected an object.`);
  }
  return val as Record<string, unknown>;
}

function assertNonEmptyString(val: unknown, label: string): string {
  if (typeof val !== "string" || val.trim().length === 0) {
    throw new Error(`Invalid ${label}: expected a non-empty string.`);
  }
  return val;
}

function assertString(val: unknown, label: string): string {
  if (typeof val !== "string") {
    throw new Error(`Invalid ${label}: expected a string.`);
  }
  return val;
}

function assertNullableString(val: unknown, label: string): string | null {
  if (val === null || val === undefined) return null;
  return assertNonEmptyString(val, label);
}

function assertSafeInt(
  val: unknown,
  label: string,
  opts?: { min?: number; positive?: boolean },
): number {
  if (typeof val !== "number" || !Number.isSafeInteger(val)) {
    throw new Error(`Invalid ${label}: expected an integer centavo amount.`);
  }
  if (opts?.positive && val <= 0) {
    throw new Error(`Invalid ${label}: must be greater than zero.`);
  }
  if (opts?.min !== undefined && val < opts.min) {
    throw new Error(`Invalid ${label}: must be >= ${opts.min}.`);
  }
  return val;
}

function assertBinaryFlag(val: unknown, label: string): number {
  if (val !== 0 && val !== 1) {
    throw new Error(`Invalid ${label}: expected 0 or 1.`);
  }
  return val;
}

function validateSplitJson(val: unknown, label: string): string {
  if (val === undefined || val === null || val === "") return "{}";
  if (typeof val !== "string") {
    throw new Error(`Invalid ${label}: expected a JSON string.`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(val);
  } catch {
    throw new Error(`Invalid ${label}: malformed JSON.`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Invalid ${label}: expected a JSON object.`);
  }
  for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof v !== "number" || !Number.isSafeInteger(v)) {
      throw new Error(`Invalid ${label}.${k}: expected integer centavos.`);
    }
  }
  return val;
}

export function validateBackupPayload(raw: unknown): BackupPayload {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Invalid backup file format.");
  }
  const obj = raw as Partial<BackupPayload>;
  if (
    !Array.isArray(obj.accounts) ||
    !Array.isArray(obj.categories) ||
    !Array.isArray(obj.allocations) ||
    !Array.isArray(obj.transactions)
  ) {
    throw new Error("Backup is missing required tables.");
  }
  if (obj.recurring !== undefined && !Array.isArray(obj.recurring)) {
    throw new Error("Invalid backup: recurring must be an array.");
  }

  const accountIds = new Set<string>();
  const accounts: Account[] = obj.accounts.map((item, i) => {
    const r = assertRecord(item, `accounts[${i}]`);
    const id = assertNonEmptyString(r.id, `accounts[${i}].id`);
    if (accountIds.has(id)) {
      throw new Error(`Duplicate account id "${id}" in backup.`);
    }
    accountIds.add(id);

    const type = assertNonEmptyString(r.type, `accounts[${i}].type`) as AccountType;
    if (!ACCOUNT_TYPES.has(type)) {
      throw new Error(`Invalid accounts[${i}].type: "${type}".`);
    }

    const rawNetwork = r.card_network === undefined ? "none" : r.card_network;
    const card_network = assertNonEmptyString(
      rawNetwork,
      `accounts[${i}].card_network`,
    ) as CardNetwork;
    if (!CARD_NETWORKS.has(card_network)) {
      throw new Error(`Invalid accounts[${i}].card_network: "${card_network}".`);
    }

    return {
      id,
      name: assertNonEmptyString(r.name, `accounts[${i}].name`),
      type,
      total_balance: assertSafeInt(r.total_balance, `accounts[${i}].total_balance`),
      maintaining_balance: assertSafeInt(
        r.maintaining_balance,
        `accounts[${i}].maintaining_balance`,
        { min: 0 },
      ),
      visual_color: assertString(r.visual_color, `accounts[${i}].visual_color`),
      visual_icon: assertString(r.visual_icon, `accounts[${i}].visual_icon`),
      card_network,
      issuer: assertString(r.issuer, `accounts[${i}].issuer`),
      is_archived: assertBinaryFlag(r.is_archived, `accounts[${i}].is_archived`),
      created_at: assertNonEmptyString(r.created_at, `accounts[${i}].created_at`),
      updated_at: assertNonEmptyString(r.updated_at, `accounts[${i}].updated_at`),
    };
  });

  const categoryIds = new Set<string>();
  const categoryNames = new Set<string>();
  const categories: Category[] = obj.categories.map((item, i) => {
    const r = assertRecord(item, `categories[${i}]`);
    const id = assertNonEmptyString(r.id, `categories[${i}].id`);
    if (categoryIds.has(id)) {
      throw new Error(`Duplicate category id "${id}" in backup.`);
    }
    categoryIds.add(id);

    const name = assertNonEmptyString(r.name, `categories[${i}].name`);
    if (categoryNames.has(name)) {
      throw new Error(`Duplicate category name "${name}" in backup.`);
    }
    categoryNames.add(name);

    return {
      id,
      name,
      icon: assertString(r.icon, `categories[${i}].icon`),
      color: assertString(r.color, `categories[${i}].color`),
      created_at: assertNonEmptyString(r.created_at, `categories[${i}].created_at`),
    };
  });

  const allocationIds = new Set<string>();
  const allocationPairs = new Set<string>();
  const allocations: AccountAllocation[] = obj.allocations.map((item, i) => {
    const r = assertRecord(item, `allocations[${i}]`);
    const id = assertNonEmptyString(r.id, `allocations[${i}].id`);
    if (allocationIds.has(id)) {
      throw new Error(`Duplicate allocation id "${id}" in backup.`);
    }
    allocationIds.add(id);

    const account_id = assertNonEmptyString(
      r.account_id,
      `allocations[${i}].account_id`,
    );
    const category_id = assertNonEmptyString(
      r.category_id,
      `allocations[${i}].category_id`,
    );
    if (!accountIds.has(account_id)) {
      throw new Error(
        `Broken foreign key: allocations[${i}].account_id "${account_id}" does not exist.`,
      );
    }
    if (!categoryIds.has(category_id)) {
      throw new Error(
        `Broken foreign key: allocations[${i}].category_id "${category_id}" does not exist.`,
      );
    }
    const pairKey = `${account_id}::${category_id}`;
    if (allocationPairs.has(pairKey)) {
      throw new Error(
        `Duplicate allocation for account "${account_id}" and category "${category_id}".`,
      );
    }
    allocationPairs.add(pairKey);

    if (
      typeof r.target_percent !== "number" ||
      !Number.isFinite(r.target_percent) ||
      r.target_percent < 0 ||
      r.target_percent > 100
    ) {
      throw new Error(
        `Invalid allocations[${i}].target_percent: expected a number between 0 and 100.`,
      );
    }

    return {
      id,
      account_id,
      category_id,
      target_percent: r.target_percent,
      allocated_amount: assertSafeInt(
        r.allocated_amount,
        `allocations[${i}].allocated_amount`,
      ),
      updated_at: assertNonEmptyString(r.updated_at, `allocations[${i}].updated_at`),
    };
  });

  const transactionIds = new Set<string>();
  const transactions: Transaction[] = obj.transactions.map((item, i) => {
    const r = assertRecord(item, `transactions[${i}]`);
    const id = assertNonEmptyString(r.id, `transactions[${i}].id`);
    if (transactionIds.has(id)) {
      throw new Error(`Duplicate transaction id "${id}" in backup.`);
    }
    transactionIds.add(id);

    const type = assertNonEmptyString(
      r.type,
      `transactions[${i}].type`,
    ) as TransactionType;
    if (!TRANSACTION_TYPES.has(type)) {
      throw new Error(`Invalid transactions[${i}].type: "${type}".`);
    }

    const account_id = assertNonEmptyString(
      r.account_id,
      `transactions[${i}].account_id`,
    );
    if (!accountIds.has(account_id)) {
      throw new Error(
        `Broken foreign key: transactions[${i}].account_id "${account_id}" does not exist.`,
      );
    }

    const to_account_id = assertNullableString(
      r.to_account_id,
      `transactions[${i}].to_account_id`,
    );
    if (to_account_id !== null && !accountIds.has(to_account_id)) {
      throw new Error(
        `Broken foreign key: transactions[${i}].to_account_id "${to_account_id}" does not exist.`,
      );
    }

    const category_id = assertNullableString(
      r.category_id,
      `transactions[${i}].category_id`,
    );
    if (category_id !== null && !categoryIds.has(category_id)) {
      throw new Error(
        `Broken foreign key: transactions[${i}].category_id "${category_id}" does not exist.`,
      );
    }

    const to_category_id = assertNullableString(
      r.to_category_id,
      `transactions[${i}].to_category_id`,
    );
    if (to_category_id !== null && !categoryIds.has(to_category_id)) {
      throw new Error(
        `Broken foreign key: transactions[${i}].to_category_id "${to_category_id}" does not exist.`,
      );
    }

    return {
      id,
      type,
      account_id,
      to_account_id,
      category_id,
      to_category_id,
      amount: assertSafeInt(r.amount, `transactions[${i}].amount`, { positive: true }),
      note: assertString(r.note, `transactions[${i}].note`),
      split_json: validateSplitJson(r.split_json, `transactions[${i}].split_json`),
      occurred_at: assertNonEmptyString(
        r.occurred_at,
        `transactions[${i}].occurred_at`,
      ),
      created_at: assertNonEmptyString(r.created_at, `transactions[${i}].created_at`),
    };
  });

  const recurringIds = new Set<string>();
  const recurring: RecurringTransaction[] = (obj.recurring ?? []).map((item, i) => {
    const r = assertRecord(item, `recurring[${i}]`);
    const id = assertNonEmptyString(r.id, `recurring[${i}].id`);
    if (recurringIds.has(id)) {
      throw new Error(`Duplicate recurring id "${id}" in backup.`);
    }
    recurringIds.add(id);

    const type = assertNonEmptyString(r.type, `recurring[${i}].type`) as
      | "income"
      | "expense";
    if (!RECURRING_TYPES.has(type)) {
      throw new Error(`Invalid recurring[${i}].type: "${type}".`);
    }

    const account_id = assertNonEmptyString(
      r.account_id,
      `recurring[${i}].account_id`,
    );
    if (!accountIds.has(account_id)) {
      throw new Error(
        `Broken foreign key: recurring[${i}].account_id "${account_id}" does not exist.`,
      );
    }

    const category_id = assertNullableString(
      r.category_id,
      `recurring[${i}].category_id`,
    );
    if (category_id !== null && !categoryIds.has(category_id)) {
      throw new Error(
        `Broken foreign key: recurring[${i}].category_id "${category_id}" does not exist.`,
      );
    }

    const cadence = assertNonEmptyString(
      r.cadence,
      `recurring[${i}].cadence`,
    ) as RecurringCadence;
    if (!RECURRING_CADENCES.has(cadence)) {
      throw new Error(`Invalid recurring[${i}].cadence: "${cadence}".`);
    }

    const next_due_date = assertNonEmptyString(
      r.next_due_date,
      `recurring[${i}].next_due_date`,
    );
    if (!ISO_DATE_RE.test(next_due_date)) {
      throw new Error(
        `Invalid recurring[${i}].next_due_date: expected YYYY-MM-DD.`,
      );
    }

    return {
      id,
      name: assertNonEmptyString(r.name, `recurring[${i}].name`),
      type,
      account_id,
      category_id,
      amount: assertSafeInt(r.amount, `recurring[${i}].amount`, { positive: true }),
      cadence,
      next_due_date,
      is_active: assertBinaryFlag(r.is_active, `recurring[${i}].is_active`),
      created_at: assertNonEmptyString(r.created_at, `recurring[${i}].created_at`),
    };
  });

  return {
    version: typeof obj.version === "number" ? obj.version : 1,
    exported_at:
      typeof obj.exported_at === "string"
        ? obj.exported_at
        : new Date().toISOString(),
    settings: {
      currency:
        typeof obj.settings?.currency === "string" && obj.settings.currency.trim()
          ? obj.settings.currency
          : "PHP",
      theme:
        obj.settings?.theme === "light" ||
        obj.settings?.theme === "dark" ||
        obj.settings?.theme === "system"
          ? obj.settings.theme
          : "system",
    },
    accounts,
    categories,
    allocations,
    transactions,
    recurring,
  };
}
