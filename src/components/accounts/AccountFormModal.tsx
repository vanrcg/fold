import { useEffect, useState, type FormEvent } from "react";
import { motion } from "motion/react";
import type { Account, AccountType, CardNetwork } from "../../types/domain";
import { getErrorMessage } from "../../lib/db";
import { fromCentavos, getCurrencySymbol, toCentavos } from "../../lib/finance";
import { SPRING_CRISP } from "../../lib/motion";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";
import { CARD_COLOR_PRESETS, VisualCard } from "./VisualCard";
import { AccountTile } from "./AccountTile";

export interface AccountFormValues {
  name: string;
  type: AccountType;
  issuer: string;
  total_balance: number;
  maintaining_balance: number;
  visual_color: string;
  card_network: CardNetwork;
}

interface AccountFormModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (values: AccountFormValues) => Promise<void> | void;
  initialAccount?: Account | null;
  defaultType?: AccountType;
  currency?: string;
}

function parseAmount(raw: string): number {
  const cleaned = raw.replace(/,/g, "").trim();
  if (!cleaned) return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : Number.NaN;
}

export function AccountFormModal({
  open,
  onClose,
  onSubmit,
  initialAccount,
  defaultType = "card",
  currency = "PHP",
}: AccountFormModalProps) {
  const [type, setType] = useState<AccountType>(defaultType);
  const [name, setName] = useState("");
  const [issuer, setIssuer] = useState("");
  const [totalInput, setTotalInput] = useState("");
  const [maintainingInput, setMaintainingInput] = useState("");
  const [colorId, setColorId] = useState(CARD_COLOR_PRESETS[0].id);
  const [network, setNetwork] = useState<CardNetwork>("visa");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initialAccount) {
      setType(initialAccount.type);
      setName(initialAccount.name);
      setIssuer(initialAccount.issuer);
      setTotalInput(
        initialAccount.total_balance === 0
          ? ""
          : String(fromCentavos(initialAccount.total_balance)),
      );
      setMaintainingInput(
        initialAccount.maintaining_balance === 0
          ? ""
          : String(fromCentavos(initialAccount.maintaining_balance)),
      );
      setColorId(initialAccount.visual_color || CARD_COLOR_PRESETS[0].id);
      setNetwork(initialAccount.card_network || "none");
    } else {
      setType(defaultType);
      setName("");
      setIssuer("");
      setTotalInput("");
      setMaintainingInput("");
      setColorId(CARD_COLOR_PRESETS[0].id);
      setNetwork(defaultType === "card" ? "visa" : "none");
    }
    setError(null);
    setSubmitting(false);
  }, [open, initialAccount, defaultType]);

  const parsedTotal = parseAmount(totalInput);
  const parsedMaintaining = parseAmount(maintainingInput);
  const previewTotalCentavos = Number.isFinite(parsedTotal)
    ? toCentavos(Math.max(0, parsedTotal))
    : 0;
  const previewMaintainingCentavos = Number.isFinite(parsedMaintaining)
    ? toCentavos(Math.max(0, parsedMaintaining))
    : 0;

  const preset =
    CARD_COLOR_PRESETS.find((p) => p.id === colorId) ?? CARD_COLOR_PRESETS[0];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Please enter an account name.");
      return;
    }
    if (!Number.isFinite(parsedTotal) || parsedTotal < 0) {
      setError("Total balance must be a valid non-negative amount.");
      return;
    }
    if (!Number.isFinite(parsedMaintaining) || parsedMaintaining < 0) {
      setError("Maintaining balance must be a valid non-negative amount.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        name: name.trim(),
        type,
        issuer: issuer.trim(),
        total_balance: toCentavos(parsedTotal),
        maintaining_balance: toCentavos(parsedMaintaining),
        visual_color: colorId,
        card_network: type === "card" ? network : "none",
      });
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, "Could not save account."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initialAccount ? "Edit account" : "Add account"}
      subtitle="Set up a card, wallet, or e-wallet and its maintaining reserve."
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            type="submit"
            form="account-form"
            disabled={submitting}
          >
            {submitting
              ? "Saving..."
              : initialAccount
                ? "Save changes"
                : "Create account"}
          </Button>
        </>
      }
    >
      <form id="account-form" onSubmit={handleSubmit} className="space-y-4">
        {/* Account Type Segmented Pill */}
        <div className="grid grid-cols-3 rounded-full bg-[var(--bg-subtle)] p-1">
          {(
            [
              { id: "card", label: "Card" },
              { id: "wallet", label: "Wallet" },
              { id: "e_wallet", label: "E-Wallet" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setType(item.id)}
              className={`relative rounded-full py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                type === item.id
                  ? "text-[var(--fg-primary)]"
                  : "text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]"
              }`}
            >
              {type === item.id && (
                <motion.span
                  layoutId="account-type-pill"
                  transition={SPRING_CRISP}
                  className="absolute inset-0 rounded-full bg-[var(--bg-surface)] shadow-[var(--shadow-sm)]"
                />
              )}
              <span className="relative z-10">{item.label}</span>
            </button>
          ))}
        </div>

        {/* Live Visual Preview */}
        <div className="mx-auto max-w-[300px]">
          {type === "card" ? (
            <VisualCard
              name={name.trim() || "Card Name"}
              issuer={issuer.trim() || "Bank"}
              totalBalance={previewTotalCentavos}
              maintainingBalance={previewMaintainingCentavos}
              network={network}
              colorFrom={preset.from}
              colorTo={preset.to}
              ink={preset.ink}
              currency={currency}
            />
          ) : (
            <AccountTile
              kind={type}
              name={name.trim() || (type === "wallet" ? "Daily Cash" : "E-Wallet")}
              provider={issuer.trim() || (type === "wallet" ? "Physical Wallet" : "Provider")}
              totalBalance={previewTotalCentavos}
              maintainingBalance={previewMaintainingCentavos}
              currency={currency}
            />
          )}
        </div>

        {/* Name & Issuer */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Account name"
            placeholder={
              type === "card"
                ? "e.g. Payroll Debit"
                : type === "wallet"
                  ? "e.g. Daily Cash"
                  : "e.g. GCash Main"
            }
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
          <Input
            label={type === "wallet" ? "Label (optional)" : "Bank / Provider"}
            placeholder={
              type === "card"
                ? "e.g. BPI, UnionBank"
                : type === "wallet"
                  ? "e.g. Physical"
                  : "e.g. GCash, Maya"
            }
            value={issuer}
            onChange={(e) => setIssuer(e.target.value)}
          />
        </div>

        {/* Balances */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input
            label="Total balance"
            prefixText={getCurrencySymbol(currency)}
            mono
            inputMode="decimal"
            placeholder="0.00"
            value={totalInput}
            onChange={(e) => setTotalInput(e.target.value)}
          />
          <Input
            label="Maintaining balance"
            prefixText={getCurrencySymbol(currency)}
            mono
            inputMode="decimal"
            placeholder="0.00"
            hint="Reserved out of spendable"
            value={maintainingInput}
            onChange={(e) => setMaintainingInput(e.target.value)}
          />
        </div>

        {/* Card-only appearance controls */}
        {type === "card" && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="inline-flex items-center rounded-full bg-[var(--bg-subtle)] p-1">
              {(["visa", "mastercard", "none"] as CardNetwork[]).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setNetwork(n)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-all duration-200 ease-smooth cursor-pointer ${
                    network === n
                      ? "bg-[var(--bg-surface)] text-[var(--fg-primary)] shadow-[var(--shadow-sm)]"
                      : "text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]"
                  }`}
                >
                  {n === "none" ? "Plain" : n === "visa" ? "Visa" : "Mastercard"}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {CARD_COLOR_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  title={p.label}
                  onClick={() => setColorId(p.id)}
                  style={{
                    background: `linear-gradient(145deg, ${p.from}, ${p.to})`,
                  }}
                  className={`h-5 w-5 rounded-full transition-transform duration-200 ease-smooth hover:scale-110 cursor-pointer ${
                    colorId === p.id
                      ? "ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg-surface)]"
                      : "ring-1 ring-black/10 dark:ring-white/15"
                  }`}
                />
              ))}
            </div>
          </div>
        )}

        {error && <p className="text-xs text-[var(--fin-expense)]">{error}</p>}
      </form>
    </Modal>
  );
}
