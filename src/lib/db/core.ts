import Database from "@tauri-apps/plugin-sql";
import type { AppSettings } from "../../types/domain";
import { isTauriRuntime } from "../platform";

const DB_URL = "sqlite:fold.db";

export const FALLBACK_ACCOUNTS_KEY = "fold:accounts:v1";
export const FALLBACK_CATEGORIES_KEY = "fold:categories:v1";
export const FALLBACK_ALLOCATIONS_KEY = "fold:allocations:v1";
export const FALLBACK_TRANSACTIONS_KEY = "fold:transactions:v1";
export const FALLBACK_RECURRING_KEY = "fold:recurring:v1";
export const FALLBACK_SETTINGS_KEY = "fold:settings:v1";

let dbPromise: Promise<Database> | null = null;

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
export async function withWriteLock<T>(work: () => Promise<T>): Promise<T> {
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

export function createId(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function readFallback<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

export function writeFallback<T>(key: string, data: T[]): void {
  localStorage.setItem(key, JSON.stringify(data));
}

// ============================================================================
// Settings
// ============================================================================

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
