import { useState, type FormEvent } from "react";
import {
  CalendarClock,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Pause,
  Pencil,
  Play,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  Account,
  BackupPayload,
  Category,
  RecurringCadence,
  RecurringTransaction,
  Transaction,
} from "../types/domain";
import type { ThemeMode } from "../lib/theme";
import { getErrorMessage, type CreateRecurringInput } from "../lib/db";
import {
  formatMoney,
  fromCentavos,
  getCurrencySymbol,
  toCentavos,
} from "../lib/finance";
import {
  buildTransactionsCsv,
  getTodayIsoDate,
  validateBackupPayload,
} from "../lib/export";
import { pickTextFile, saveTextFile } from "../lib/fileIo";
import {
  getSkipSplashPreference,
  setSkipSplashPreference,
} from "./layout/LaunchSplash";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { Input } from "./ui/Input";
import { Logo } from "./ui/Logo";
import { Modal } from "./ui/Modal";

const CURRENCY_OPTIONS = [
  { code: "PHP", label: "PHP (₱) — Philippine Peso" },
  { code: "USD", label: "USD ($) — US Dollar" },
  { code: "EUR", label: "EUR (€) — Euro" },
  { code: "GBP", label: "GBP (£) — British Pound" },
  { code: "JPY", label: "JPY (¥) — Japanese Yen" },
  { code: "SGD", label: "SGD (S$) — Singapore Dollar" },
  { code: "AUD", label: "AUD (A$) — Australian Dollar" },
];

interface SettingsViewProps {
  themeMode: ThemeMode;
  currency: string;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  recurring: RecurringTransaction[];
  onChangeTheme: (mode: ThemeMode) => void;
  onChangeCurrency: (currency: string) => void;
  onCreateRecurring: (input: CreateRecurringInput) => Promise<void>;
  onUpdateRecurring: (id: string, input: CreateRecurringInput) => Promise<void>;
  onToggleRecurringActive: (id: string, active: boolean) => Promise<void>;
  onDeleteRecurring: (id: string) => Promise<void>;
  onPostRecurring: (item: RecurringTransaction) => Promise<void>;
  onExportBackup: () => Promise<BackupPayload>;
  onRestoreBackup: (payload: BackupPayload) => Promise<void>;
}

export function SettingsView({
  themeMode,
  currency,
  accounts,
  categories,
  transactions,
  recurring,
  onChangeTheme,
  onChangeCurrency,
  onCreateRecurring,
  onUpdateRecurring,
  onToggleRecurringActive,
  onDeleteRecurring,
  onPostRecurring,
  onExportBackup,
  onRestoreBackup,
}: SettingsViewProps) {
  // Recurring form state
  const [editingRecId, setEditingRecId] = useState<string | null>(null);
  const [recName, setRecName] = useState("");
  const [recType, setRecType] = useState<"expense" | "income">("expense");
  const [recAccountId, setRecAccountId] = useState(accounts[0]?.id ?? "");
  const [recCategoryId, setRecCategoryId] = useState("");
  const [recAmount, setRecAmount] = useState("");
  const [recCadence, setRecCadence] = useState<RecurringCadence>("monthly");
  const [recDueDate, setRecDueDate] = useState(getTodayIsoDate());
  const [recError, setRecError] = useState<string | null>(null);
  const [recSaving, setRecSaving] = useState(false);

  // Backup / Restore state
  const [skipSplash, setSkipSplash] = useState<boolean>(() =>
    getSkipSplashPreference(),
  );
  const [pendingRestore, setPendingRestore] = useState<BackupPayload | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

  const today = getTodayIsoDate();

  const resetRecForm = () => {
    setEditingRecId(null);
    setRecName("");
    setRecAmount("");
    setRecType("expense");
    setRecAccountId(accounts[0]?.id ?? "");
    setRecCategoryId("");
    setRecCadence("monthly");
    setRecDueDate(getTodayIsoDate());
    setRecError(null);
  };

  const startEditRecurring = (item: RecurringTransaction) => {
    setEditingRecId(item.id);
    setRecName(item.name);
    setRecType(item.type);
    setRecAccountId(item.account_id);
    setRecCategoryId(item.category_id ?? "");
    setRecAmount(fromCentavos(item.amount).toFixed(2));
    setRecCadence(item.cadence);
    setRecDueDate(item.next_due_date);
    setRecError(null);
  };

  const handleAddRecurring = async (e: FormEvent) => {
    e.preventDefault();
    const accId = recAccountId || accounts[0]?.id;
    if (!accId) {
      setRecError("Add an account first before scheduling recurring items.");
      return;
    }
    const amtNum = Number(recAmount.replace(/,/g, "").trim());
    if (!recName.trim()) {
      setRecError("Enter a title (e.g. Internet Bill, Monthly Salary).");
      return;
    }
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      setRecError("Enter a valid amount greater than zero.");
      return;
    }

    setRecError(null);
    setRecSaving(true);
    try {
      const payload: CreateRecurringInput = {
        name: recName.trim(),
        type: recType,
        accountId: accId,
        categoryId: recCategoryId || null,
        amount: toCentavos(amtNum),
        cadence: recCadence,
        nextDueDate: recDueDate,
      };
      if (editingRecId) {
        await onUpdateRecurring(editingRecId, payload);
      } else {
        await onCreateRecurring(payload);
      }
      resetRecForm();
    } catch (err) {
      setRecError(getErrorMessage(err, "Could not save item."));
    } finally {
      setRecSaving(false);
    }
  };

  const handleDownloadBackup = async () => {
    try {
      const payload = await onExportBackup();
      await saveTextFile({
        filename: `fold-backup-${getTodayIsoDate()}.json`,
        content: JSON.stringify(payload, null, 2),
        mimeType: "application/json",
      });
      setBackupNotice("Backup exported as JSON.");
    } catch (err) {
      setBackupNotice(getErrorMessage(err, "Could not export backup."));
    }
  };

  const handleDownloadCsv = async () => {
    try {
      const csv = buildTransactionsCsv(transactions, accounts, categories);
      await saveTextFile({
        filename: `fold-transactions-${getTodayIsoDate()}.csv`,
        content: csv,
        mimeType: "text/csv;charset=utf-8",
      });
      setBackupNotice("Transactions exported as CSV.");
    } catch (err) {
      setBackupNotice(getErrorMessage(err, "Could not export CSV."));
    }
  };

  const handlePickRestoreFile = async () => {
    try {
      const picked = await pickTextFile({ accept: "application/json,.json" });
      if (!picked) return;
      const parsed = validateBackupPayload(JSON.parse(picked.text));
      setPendingRestore(parsed);
      setBackupNotice(null);
    } catch (err) {
      setBackupNotice(
        getErrorMessage(err, "Could not read backup file."),
      );
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setRestoring(true);
    try {
      await onRestoreBackup(pendingRestore);
      setPendingRestore(null);
      setBackupNotice("Backup restored successfully.");
    } finally {
      setRestoring(false);
    }
  };

  const selectClass =
    "h-10 w-full rounded-[var(--radius-md)] bg-[var(--input-bg)] border border-transparent px-3 text-sm text-[var(--fg-primary)] focus:outline-none focus:bg-[var(--bg-surface)] focus:border-[var(--input-focus)] focus:shadow-[var(--shadow-focus)]";

  return (
    <div className="mx-auto max-w-[960px] space-y-6 pb-12">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-[var(--fg-primary)]">
          Settings
        </h2>
        <p className="text-xs text-[var(--fg-secondary)]">
          Preferences, scheduled bills & income, and local data backups.
        </p>
      </div>

      {/* Appearance & Currency */}
      <Card className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="space-y-2.5">
          <h3 className="text-sm font-semibold text-[var(--fg-primary)]">
            Appearance
          </h3>
          <p className="text-xs text-[var(--fg-muted)]">
            Choose your preferred surface theme.
          </p>
          <div className="inline-flex rounded-full bg-[var(--bg-subtle)] p-1">
            {(["system", "light", "dark"] as ThemeMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onChangeTheme(m)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium capitalize transition-all duration-200 ease-smooth cursor-pointer ${
                  themeMode === m
                    ? "bg-[var(--bg-surface)] text-[var(--fg-primary)] shadow-[var(--shadow-sm)]"
                    : "text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]"
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-2.5 pt-2 text-xs text-[var(--fg-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={skipSplash}
              onChange={(e) => {
                const next = e.target.checked;
                setSkipSplash(next);
                setSkipSplashPreference(next);
              }}
              className="h-4 w-4 rounded accent-[var(--accent)] cursor-pointer"
            />
            <span>Skip launch splash animation</span>
          </label>
        </div>

        <div className="space-y-2.5">
          <h3 className="text-sm font-semibold text-[var(--fg-primary)]">
            Currency
          </h3>
          <p className="text-xs text-[var(--fg-muted)]">
            Updates display formatting across all accounts and charts.
          </p>
          <select
            value={currency}
            onChange={(e) => onChangeCurrency(e.target.value)}
            className={selectClass}
          >
            {CURRENCY_OPTIONS.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      </Card>

      {/* Recurring Bills & Income */}
      <Card className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--fg-primary)]">
              Recurring bills & income
            </h3>
            <p className="text-xs text-[var(--fg-muted)]">
              Due items appear on Overview for 1-click posting — nothing posts
              without your tap.
            </p>
          </div>
          <Badge tone="neutral">{recurring.length} scheduled</Badge>
        </div>

        <form
          onSubmit={handleAddRecurring}
          className="space-y-3 rounded-[var(--radius-md)] bg-[var(--bg-subtle)]/75 p-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              label="Title"
              placeholder="e.g. Internet Bill, Payday"
              value={recName}
              onChange={(e) => setRecName(e.target.value)}
            />
            <Input
              label="Amount"
              prefixText={getCurrencySymbol(currency)}
              mono
              inputMode="decimal"
              placeholder="0.00"
              value={recAmount}
              onChange={(e) => setRecAmount(e.target.value)}
            />
            <Input
              label="Next due date"
              type="date"
              value={recDueDate}
              onChange={(e) => setRecDueDate(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <select
              value={recType}
              onChange={(e) => setRecType(e.target.value as "expense" | "income")}
              className={selectClass}
            >
              <option value="expense">Expense / Bill</option>
              <option value="income">Income / Payday</option>
            </select>

            <select
              value={recAccountId || accounts[0]?.id || ""}
              onChange={(e) => setRecAccountId(e.target.value)}
              className={selectClass}
            >
              {accounts.length === 0 ? (
                <option value="">No accounts</option>
              ) : (
                accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))
              )}
            </select>

            <select
              value={recCategoryId}
              onChange={(e) => setRecCategoryId(e.target.value)}
              className={selectClass}
            >
              <option value="">
                {recType === "income" ? "Auto-split by %" : "Unallocated"}
              </option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>

            <select
              value={recCadence}
              onChange={(e) => setRecCadence(e.target.value as RecurringCadence)}
              className={selectClass}
            >
              <option value="weekly">Weekly</option>
              <option value="biweekly">Every 2 weeks</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            {recError ? (
              <p className="text-xs text-[var(--fin-expense)]">{recError}</p>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              {editingRecId && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={resetRecForm}
                >
                  Cancel
                </Button>
              )}
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={recSaving || accounts.length === 0}
                leftIcon={
                  editingRecId ? undefined : <Plus className="h-3.5 w-3.5" />
                }
              >
                {recSaving
                  ? "Saving..."
                  : editingRecId
                    ? "Save changes"
                    : "Add schedule"}
              </Button>
            </div>
          </div>
        </form>

        {recurring.length > 0 && (
          <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)]">
            {recurring.map((item) => {
              const acc = accounts.find((a) => a.id === item.account_id);
              const isPaused = item.is_active === 0;
              const isDue = !isPaused && item.next_due_date <= today;
              return (
                <div
                  key={item.id}
                  className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs ${
                    isPaused ? "opacity-65" : ""
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CalendarClock className="h-4 w-4 shrink-0 text-[var(--fg-muted)]" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium text-[var(--fg-primary)]">
                          {item.name}
                        </span>
                        {isPaused ? (
                          <Badge tone="neutral">Paused</Badge>
                        ) : (
                          <Badge tone={isDue ? "warning" : "neutral"}>
                            {isDue ? "Due" : `Next ${item.next_due_date}`}
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--fg-muted)]">
                        {acc?.name ?? "Account"} · {item.cadence}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`font-money font-semibold ${
                        item.type === "income"
                          ? "text-[var(--fin-income)]"
                          : "text-[var(--fg-primary)]"
                      }`}
                    >
                      {item.type === "income" ? "+" : "-"}
                      {formatMoney(item.amount, currency)}
                    </span>
                    {!isPaused && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => onPostRecurring(item)}
                      >
                        Post now
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() => onToggleRecurringActive(item.id, isPaused)}
                      title={isPaused ? `Resume ${item.name}` : `Pause ${item.name}`}
                      aria-label={isPaused ? `Resume ${item.name}` : `Pause ${item.name}`}
                      className="rounded-full p-1.5 text-[var(--fg-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)] cursor-pointer"
                    >
                      {isPaused ? (
                        <Play className="h-3.5 w-3.5" />
                      ) : (
                        <Pause className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditRecurring(item)}
                      title={`Edit ${item.name}`}
                      aria-label={`Edit ${item.name}`}
                      className="rounded-full p-1.5 text-[var(--fg-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)] cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRecurring(item.id)}
                      aria-label={`Delete ${item.name}`}
                      className="rounded-full p-1.5 text-[var(--fg-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--fin-expense)] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Local Backup & Export */}
      <Card className="space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-[var(--fg-primary)]">
            Backup & export
          </h3>
          <p className="text-xs text-[var(--fg-muted)]">
            Your data lives offline on this machine. Export a full JSON backup
            anytime or download transactions as CSV.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Download className="h-3.5 w-3.5" />}
            onClick={handleDownloadBackup}
          >
            Export JSON backup
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Upload className="h-3.5 w-3.5" />}
            onClick={handlePickRestoreFile}
          >
            Restore from JSON
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<FileSpreadsheet className="h-3.5 w-3.5" />}
            onClick={handleDownloadCsv}
          >
            Export CSV
          </Button>
        </div>

        {backupNotice && (
          <p className="inline-flex items-center gap-1.5 text-xs text-[var(--fin-income)]">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {backupNotice}
          </p>
        )}
      </Card>

      {/* About Fold — Privacy & Compliance Notice */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Logo size={26} className="text-[var(--fg-primary)]" />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold tracking-[-0.02em] text-[var(--fg-primary)]">
                  Fold
                </h3>
                <Badge tone="neutral">v1.0.4</Badge>
                <Badge tone="neutral">MIT License</Badge>
              </div>
              <p className="text-xs text-[var(--fg-muted)]">
                Your money, neatly folded.
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--fin-income-bg)] px-3 py-1 text-[11px] font-medium text-[var(--fin-income)]">
            <ShieldCheck className="h-3.5 w-3.5" />
            100% offline · zero telemetry
          </span>
        </div>

        <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3.5 text-xs leading-relaxed text-[var(--fg-muted)]">
          <p>
            All accounts, budgets, and transactions are stored exclusively in a
            local SQLite database on this device. Fold makes no external network
            requests and collects no analytics or personal data.
          </p>
          <p>
            Fold is a personal budgeting utility and does not provide financial,
            accounting, or tax advice. Card network emblems (Visa, Mastercard)
            and institution names are used solely for personal visual
            organization; Fold is not affiliated with or endorsed by Visa Inc.,
            Mastercard International Inc., or any bank or e-wallet provider.
          </p>
        </div>
      </Card>

      {/* Restore Confirmation Modal */}
      <Modal
        open={Boolean(pendingRestore)}
        onClose={() => setPendingRestore(null)}
        title="Restore backup?"
        subtitle="This replaces your current accounts, categories, allocations, and transactions."
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPendingRestore(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={restoring}
              onClick={handleConfirmRestore}
            >
              {restoring ? "Restoring..." : "Replace & restore"}
            </Button>
          </>
        }
      >
        {pendingRestore && (
          <p className="text-xs leading-relaxed text-[var(--fg-secondary)]">
            Backup contains{" "}
            <strong>{pendingRestore.accounts.length}</strong> accounts,{" "}
            <strong>{pendingRestore.categories.length}</strong> categories, and{" "}
            <strong>{pendingRestore.transactions.length}</strong> transactions
            (exported {pendingRestore.exported_at.slice(0, 10)}).
          </p>
        )}
      </Modal>
    </div>
  );
}
