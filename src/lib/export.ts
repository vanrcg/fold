import type {
  Account,
  BackupPayload,
  Category,
  RecurringCadence,
  Transaction,
} from "../types/domain";
import { fromCentavos } from "./finance";

export function advanceDueDate(dateStr: string, cadence: RecurringCadence): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  if (cadence === "weekly") {
    dt.setDate(dt.getDate() + 7);
  } else if (cadence === "biweekly") {
    dt.setDate(dt.getDate() + 14);
  } else {
    dt.setMonth(dt.getMonth() + 1);
  }
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, "0");
  const nd = String(dt.getDate()).padStart(2, "0");
  return `${ny}-${nm}-${nd}`;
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

export function validateBackupPayload(raw: unknown): BackupPayload {
  if (!raw || typeof raw !== "object") {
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
  return {
    version: typeof obj.version === "number" ? obj.version : 1,
    exported_at:
      typeof obj.exported_at === "string"
        ? obj.exported_at
        : new Date().toISOString(),
    settings: {
      currency: obj.settings?.currency ?? "PHP",
      theme:
        obj.settings?.theme === "light" ||
        obj.settings?.theme === "dark" ||
        obj.settings?.theme === "system"
          ? obj.settings.theme
          : "system",
    },
    accounts: obj.accounts,
    categories: obj.categories,
    allocations: obj.allocations,
    transactions: obj.transactions,
    recurring: Array.isArray(obj.recurring) ? obj.recurring : [],
  };
}
