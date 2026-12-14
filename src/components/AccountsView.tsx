import { useState } from "react";
import {
  Archive,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import type { Account, AccountType } from "../types/domain";
import { formatMoney, getSpendableBalance } from "../lib/finance";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { Modal } from "./ui/Modal";
import { CARD_COLOR_PRESETS, VisualCard } from "./accounts/VisualCard";
import { AccountTile } from "./accounts/AccountTile";

interface AccountsViewProps {
  accounts: Account[];
  archivedAccounts: Account[];
  currency: string;
  onAddAccount: (defaultType?: AccountType) => void;
  onEditAccount: (account: Account) => void;
  onArchiveAccount: (account: Account) => void;
  onRestoreAccount: (account: Account) => void;
  onDeleteAccount: (account: Account) => Promise<void> | void;
}

export function AccountsView({
  accounts,
  archivedAccounts,
  currency,
  onAddAccount,
  onEditAccount,
  onArchiveAccount,
  onRestoreAccount,
  onDeleteAccount,
}: AccountsViewProps) {
  const [confirmDelete, setConfirmDelete] = useState<Account | null>(null);
  const [deleting, setDeleting] = useState(false);

  const cards = accounts.filter((a) => a.type === "card");
  const wallets = accounts.filter((a) => a.type === "wallet");
  const eWallets = accounts.filter((a) => a.type === "e_wallet");

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await onDeleteAccount(confirmDelete);
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1120px] space-y-8 pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-[var(--fg-primary)]">
            Your accounts
          </h2>
          <p className="text-xs text-[var(--fg-secondary)]">
            Manage cards, cash wallets, e-wallets, and maintaining balances.
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          leftIcon={<Plus className="h-3.5 w-3.5" />}
          onClick={() => onAddAccount("card")}
        >
          Add account
        </Button>
      </div>

      {/* Cards Group */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[var(--fg-primary)]">
            Cards ({cards.length})
          </h3>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => onAddAccount("card")}
          >
            New card
          </Button>
        </div>

        {cards.length === 0 ? (
          <Card className="p-6 text-center text-xs text-[var(--fg-muted)]">
            No active cards.
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map((card) => {
              const preset =
                CARD_COLOR_PRESETS.find((p) => p.id === card.visual_color) ??
                CARD_COLOR_PRESETS[0];
              return (
                <div key={card.id} className="space-y-2.5">
                  <VisualCard
                    name={card.name}
                    issuer={card.issuer}
                    totalBalance={card.total_balance}
                    maintainingBalance={card.maintaining_balance}
                    network={card.card_network}
                    colorFrom={preset.from}
                    colorTo={preset.to}
                    ink={preset.ink}
                    currency={currency}
                  />
                  <div className="flex items-center justify-end gap-1.5 px-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<Pencil className="h-3.5 w-3.5" />}
                      onClick={() => onEditAccount(card)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<Archive className="h-3.5 w-3.5" />}
                      onClick={() => onArchiveAccount(card)}
                    >
                      Archive
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Wallets & E-Wallets Groups */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--fg-primary)]">
              Wallet ({wallets.length})
            </h3>
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={() => onAddAccount("wallet")}
            >
              New wallet
            </Button>
          </div>
          {wallets.length === 0 ? (
            <Card className="p-6 text-center text-xs text-[var(--fg-muted)]">
              No active cash wallets.
            </Card>
          ) : (
            <div className="space-y-3">
              {wallets.map((acc) => (
                <div key={acc.id} className="space-y-1.5">
                  <AccountTile
                    kind="wallet"
                    name={acc.name}
                    provider={acc.issuer}
                    totalBalance={acc.total_balance}
                    maintainingBalance={acc.maintaining_balance}
                    currency={currency}
                  />
                  <div className="flex justify-end gap-1.5 px-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<Pencil className="h-3.5 w-3.5" />}
                      onClick={() => onEditAccount(acc)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<Archive className="h-3.5 w-3.5" />}
                      onClick={() => onArchiveAccount(acc)}
                    >
                      Archive
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--fg-primary)]">
              E-Wallets ({eWallets.length})
            </h3>
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={() => onAddAccount("e_wallet")}
            >
              New e-wallet
            </Button>
          </div>
          {eWallets.length === 0 ? (
            <Card className="p-6 text-center text-xs text-[var(--fg-muted)]">
              No active e-wallets.
            </Card>
          ) : (
            <div className="space-y-3">
              {eWallets.map((acc) => (
                <div key={acc.id} className="space-y-1.5">
                  <AccountTile
                    kind="e_wallet"
                    name={acc.name}
                    provider={acc.issuer}
                    totalBalance={acc.total_balance}
                    maintainingBalance={acc.maintaining_balance}
                    currency={currency}
                  />
                  <div className="flex justify-end gap-1.5 px-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<Pencil className="h-3.5 w-3.5" />}
                      onClick={() => onEditAccount(acc)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<Archive className="h-3.5 w-3.5" />}
                      onClick={() => onArchiveAccount(acc)}
                    >
                      Archive
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Archived Accounts Section */}
      {archivedAccounts.length > 0 && (
        <section className="space-y-3.5 border-t border-[var(--border-subtle)] pt-6">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-[var(--fg-secondary)]">
              Archived accounts
            </h3>
            <Badge tone="neutral">{archivedAccounts.length}</Badge>
          </div>

          <Card padded={false} className="divide-y divide-[var(--border-subtle)]">
            {archivedAccounts.map((acc) => (
              <div
                key={acc.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[var(--fg-primary)]">
                    {acc.name}
                  </p>
                  <p className="text-xs text-[var(--fg-muted)]">
                    {acc.issuer ? `${acc.issuer} · ` : ""}
                    Spendable{" "}
                    <span className="font-money">
                      {formatMoney(
                        getSpendableBalance(acc.total_balance, acc.maintaining_balance),
                        currency,
                      )}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                    onClick={() => onRestoreAccount(acc)}
                  >
                    Restore
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<Trash2 className="h-3.5 w-3.5 text-[var(--fin-expense)]" />}
                    onClick={() => setConfirmDelete(acc)}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            ))}
          </Card>
        </section>
      )}

      {/* Permanent Delete Confirmation Modal */}
      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="Delete account permanently?"
        subtitle={
          confirmDelete
            ? `${confirmDelete.name} and its linked allocations will be permanently removed.`
            : undefined
        }
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmDelete(null)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={deleting}
              onClick={handleConfirmDelete}
            >
              {deleting ? "Deleting..." : "Delete permanently"}
            </Button>
          </>
        }
      >
        <p className="text-xs leading-relaxed text-[var(--fg-secondary)]">
          This cannot be undone. If you want to keep past records, cancel and
          leave the account archived instead.
        </p>
      </Modal>
    </div>
  );
}
