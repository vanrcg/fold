import { useMemo, useState } from "react";
import { motion } from "motion/react";
import type {
  Account,
  AccountAllocation,
  Category,
  Centavos,
  Transaction,
} from "../types/domain";
import { formatIsoDate } from "../lib/export";
import { formatMoney, getSpendableBalance } from "../lib/finance";
import { SPRING_CRISP, SPRING_SOFT } from "../lib/motion";
import { AnimatedMoney } from "./ui/AnimatedMoney";
import { Card } from "./ui/Card";

type PeriodMode = "monthly" | "weekly";

interface AnalyticsViewProps {
  accounts: Account[];
  categories: Category[];
  allocations: AccountAllocation[];
  transactions: Transaction[];
  currency: string;
}

interface Bucket {
  key: string;
  label: string;
  income: Centavos;
  expense: Centavos;
}

function getMonthKey(dateStr: string): string {
  return dateStr.slice(0, 7); // YYYY-MM
}

function formatMonthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, 1);
  return dt.toLocaleDateString("en-US", { month: "short" });
}

function getStartOfWeek(dt: Date): Date {
  const copy = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  const day = copy.getDay();
  copy.setDate(copy.getDate() - day);
  return copy;
}

export function AnalyticsView({
  accounts,
  categories,
  allocations,
  transactions,
  currency,
}: AnalyticsViewProps) {
  const [period, setPeriod] = useState<PeriodMode>("monthly");
  const [hoveredBucket, setHoveredBucket] = useState<string | null>(null);
  const [selectedBucket, setSelectedBucket] = useState<string | null>(null);

  const buckets = useMemo<Bucket[]>(() => {
    const now = new Date();
    const list: Bucket[] = [];

    if (period === "monthly") {
      for (let i = 5; i >= 0; i--) {
        const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
        list.push({
          key,
          label: formatMonthLabel(key),
          income: 0,
          expense: 0,
        });
      }
      const map = new Map(list.map((b) => [b.key, b]));
      for (const tx of transactions) {
        const b = map.get(getMonthKey(tx.occurred_at));
        if (!b) continue;
        if (tx.type === "income") b.income += tx.amount;
        else if (tx.type === "expense") b.expense += tx.amount;
      }
      return list;
    }

    // Weekly (last 6 weeks)
    const thisWeekStart = getStartOfWeek(now);
    for (let i = 5; i >= 0; i--) {
      const start = new Date(thisWeekStart);
      start.setDate(start.getDate() - i * 7);
      const key = formatIsoDate(start);
      const label = start.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      });
      list.push({ key, label, income: 0, expense: 0 });
    }

    const map = new Map(list.map((b) => [b.key, b]));
    for (const tx of transactions) {
      const [y, m, d] = tx.occurred_at.slice(0, 10).split("-").map(Number);
      if (!y || !m || !d) continue;
      const ws = getStartOfWeek(new Date(y, m - 1, d));
      const b = map.get(formatIsoDate(ws));
      if (!b) continue;
      if (tx.type === "income") b.income += tx.amount;
      else if (tx.type === "expense") b.expense += tx.amount;
    }
    return list;
  }, [period, transactions]);

  const currentBucket = buckets[buckets.length - 1];
  const activeKey = hoveredBucket ?? selectedBucket;
  const activeBucket =
    buckets.find((b) => b.key === activeKey) ?? currentBucket;

  const totalIncome = buckets.reduce((s, b) => s + b.income, 0);
  const totalExpense = buckets.reduce((s, b) => s + b.expense, 0);
  const netFlow = totalIncome - totalExpense;
  const savingsRate =
    totalIncome > 0
      ? Math.round(((totalIncome - totalExpense) / totalIncome) * 100)
      : 0;

  const maxBarValue = Math.max(
    1,
    ...buckets.flatMap((b) => [b.income, b.expense]),
  );

  // Category spending breakdown across active window
  const categoryBreakdown = useMemo(() => {
    const validKeys = new Set(buckets.map((b) => b.key));
    const catMap = new Map(categories.map((c) => [c.id, c]));
    const sums = new Map<string, Centavos>();

    for (const tx of transactions) {
      if (tx.type !== "expense") continue;
      let key: string;
      if (period === "monthly") {
        key = getMonthKey(tx.occurred_at);
      } else {
        const [y, m, d] = tx.occurred_at.slice(0, 10).split("-").map(Number);
        if (!y || !m || !d) continue;
        key = formatIsoDate(getStartOfWeek(new Date(y, m - 1, d)));
      }
      if (!validKeys.has(key)) continue;
      const catKey = tx.category_id ?? "__unallocated__";
      sums.set(catKey, (sums.get(catKey) ?? 0) + tx.amount);
    }

    const items = Array.from(sums.entries())
      .map(([catId, amount]) => {
        const cat = catMap.get(catId);
        return {
          id: catId,
          name: cat?.name ?? "Unallocated",
          color: cat?.color ?? "#8c92a0",
          amount,
        };
      })
      .sort((a, b) => b.amount - a.amount);

    const total = items.reduce((s, i) => s + i.amount, 0);
    return { items, total };
  }, [buckets, categories, period, transactions]);

  // SVG Donut segments
  const donutSegments = useMemo(() => {
    const radius = 56;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;
    return categoryBreakdown.items.map((item) => {
      const pct =
        categoryBreakdown.total > 0 ? item.amount / categoryBreakdown.total : 0;
      const dash = pct * circumference;
      const seg = {
        ...item,
        pct: Math.round(pct * 100),
        dasharray: `${dash} ${circumference - dash}`,
        dashoffset: -offset,
      };
      offset += dash;
      return seg;
    });
  }, [categoryBreakdown]);

  return (
    <div className="mx-auto max-w-[1160px] space-y-6 pb-10">
      {/* Header + Period Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-[var(--fg-primary)]">
            Analytics
          </h2>
          <p className="text-xs text-[var(--fg-secondary)]">
            Rolling cashflow trends, spending by category, and account reserves.
          </p>
        </div>

        <div className="inline-flex rounded-full bg-[var(--bg-subtle)] p-1">
          {(["monthly", "weekly"] as PeriodMode[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                setPeriod(p);
                setSelectedBucket(null);
                setHoveredBucket(null);
              }}
              className={`relative rounded-full px-3.5 py-1 text-xs font-medium capitalize transition-colors cursor-pointer ${
                period === p
                  ? "text-[var(--fg-primary)]"
                  : "text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]"
              }`}
            >
              {period === p && (
                <motion.span
                  layoutId="analytics-period-pill"
                  transition={SPRING_CRISP}
                  className="absolute inset-0 rounded-full bg-[var(--bg-surface)] shadow-[var(--shadow-sm)]"
                />
              )}
              <span className="relative z-10">{p}</span>
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-5">
          <p className="text-xs text-[var(--fg-muted)]">
            Income ({period === "monthly" ? "6 mo" : "6 wk"})
          </p>
          <p className="mt-1 text-xl font-semibold text-[var(--fin-income)]">
            <AnimatedMoney value={totalIncome} currency={currency} prefix="+" />
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-[var(--fg-muted)]">
            Expenses ({period === "monthly" ? "6 mo" : "6 wk"})
          </p>
          <p className="mt-1 text-xl font-semibold text-[var(--fg-primary)]">
            <AnimatedMoney value={totalExpense} currency={currency} prefix="-" />
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-[var(--fg-muted)]">Net cashflow</p>
          <p
            className={`mt-1 text-xl font-semibold ${
              netFlow >= 0
                ? "text-[var(--fin-income)]"
                : "text-[var(--fin-expense)]"
            }`}
          >
            <AnimatedMoney
              value={netFlow}
              currency={currency}
              prefix={netFlow >= 0 ? "+" : ""}
            />
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-[var(--fg-muted)]">Savings rate</p>
          <p className="mt-1 font-money text-xl font-semibold text-[var(--accent)]">
            {savingsRate}%
          </p>
        </Card>
      </div>

      {/* Charts Row: Cashflow Bars + Category Spending Donut */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Cashflow Trend SVG Bar Chart */}
        <Card className="space-y-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[var(--fg-primary)]">
                Cashflow trend
              </h3>
              {activeBucket && (
                <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
                  {activeBucket.label}:{" "}
                  <span className="font-money text-[var(--fin-income)]">
                    +{formatMoney(activeBucket.income, currency)}
                  </span>{" "}
                  /{" "}
                  <span className="font-money text-[var(--fin-expense)]">
                    -{formatMoney(activeBucket.expense, currency)}
                  </span>
                </p>
              )}
            </div>

            <div className="flex items-center gap-4 text-[11px] text-[var(--fg-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[var(--fin-income)]" />
                Income
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[var(--fin-expense)]" />
                Expense
              </span>
            </div>
          </div>

          <div className="w-full">
            <svg viewBox="0 0 540 200" className="h-52 w-full overflow-visible">
              {/* Soft horizontal guide lines */}
              {[0, 0.5, 1].map((t) => (
                <line
                  key={t}
                  x1="0"
                  x2="540"
                  y1={20 + t * 145}
                  y2={20 + t * 145}
                  stroke="var(--border-subtle)"
                  strokeDasharray="4 4"
                />
              ))}

              {buckets.map((b, idx) => {
                const groupX = idx * 90 + 22;
                const incH = Math.max(
                  b.income > 0 ? 4 : 0,
                  (b.income / maxBarValue) * 145,
                );
                const expH = Math.max(
                  b.expense > 0 ? 4 : 0,
                  (b.expense / maxBarValue) * 145,
                );
                const isHighlighted =
                  hoveredBucket === b.key ||
                  (!hoveredBucket && selectedBucket === b.key);

                return (
                  <g
                    key={b.key}
                    onMouseEnter={() => setHoveredBucket(b.key)}
                    onMouseLeave={() => setHoveredBucket(null)}
                    onClick={() =>
                      setSelectedBucket((prev) => (prev === b.key ? null : b.key))
                    }
                    className="cursor-pointer"
                  >
                    <rect
                      x={groupX - 12}
                      y={12}
                      width={70}
                      height={165}
                      rx={10}
                      fill={isHighlighted ? "var(--bg-hover)" : "transparent"}
                    />
                    <motion.rect
                      x={groupX}
                      initial={{ y: 165, height: 0 }}
                      animate={{ y: 165 - incH, height: incH }}
                      transition={SPRING_SOFT}
                      width={20}
                      rx={6}
                      fill="var(--fin-income)"
                      opacity={isHighlighted ? 1 : 0.85}
                    />
                    <motion.rect
                      x={groupX + 26}
                      initial={{ y: 165, height: 0 }}
                      animate={{ y: 165 - expH, height: expH }}
                      transition={SPRING_SOFT}
                      width={20}
                      rx={6}
                      fill="var(--fin-expense)"
                      opacity={isHighlighted ? 1 : 0.85}
                    />
                    <text
                      x={groupX + 23}
                      y={188}
                      textAnchor="middle"
                      fill="var(--fg-muted)"
                      fontSize="11"
                    >
                      {b.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </Card>

        {/* Spending by Category Donut */}
        <Card className="space-y-5 lg:col-span-5">
          <h3 className="text-sm font-semibold text-[var(--fg-primary)]">
            Spending by category
          </h3>

          {categoryBreakdown.items.length === 0 ? (
            <div className="flex h-48 items-center justify-center text-xs text-[var(--fg-muted)]">
              Record expenses to see your category breakdown.
            </div>
          ) : (
            <div className="flex flex-col items-center gap-5 sm:flex-row">
              <div className="relative h-36 w-36 shrink-0">
                <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
                  <circle
                    cx="70"
                    cy="70"
                    r="56"
                    fill="none"
                    stroke="var(--bg-subtle)"
                    strokeWidth="14"
                  />
                  {donutSegments.map((seg) => (
                    <circle
                      key={seg.id}
                      cx="70"
                      cy="70"
                      r="56"
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="14"
                      strokeDasharray={seg.dasharray}
                      strokeDashoffset={seg.dashoffset}
                      strokeLinecap="butt"
                    />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-[10px] text-[var(--fg-muted)]">
                    Total
                  </span>
                  <span className="font-money text-xs font-semibold text-[var(--fg-primary)]">
                    {formatMoney(categoryBreakdown.total, currency)}
                  </span>
                </div>
              </div>

              <div className="w-full space-y-2.5">
                {donutSegments.slice(0, 6).map((seg) => (
                  <div
                    key={seg.id}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: seg.color }}
                      />
                      <span className="truncate text-[var(--fg-primary)]">
                        {seg.name}
                      </span>
                    </span>
                    <span className="shrink-0 font-money text-[var(--fg-secondary)]">
                      {seg.pct}% · {formatMoney(seg.amount, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Per-Account Utilization */}
      <Card className="space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-[var(--fg-primary)]">
            Account allocation utilization
          </h3>
          <p className="text-xs text-[var(--fg-muted)]">
            Share of each account&apos;s spendable balance currently assigned to
            envelopes.
          </p>
        </div>

        {accounts.length === 0 ? (
          <p className="py-4 text-center text-xs text-[var(--fg-muted)]">
            No active accounts yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {accounts.map((acc) => {
              const spendable = getSpendableBalance(
                acc.total_balance,
                acc.maintaining_balance,
              );
              const accAllocs = allocations.filter((a) => a.account_id === acc.id);
              const allocated = accAllocs.reduce(
                (s, a) => s + Math.max(0, a.allocated_amount),
                0,
              );
              const pct =
                spendable > 0
                  ? Math.min(100, Math.round((allocated / spendable) * 100))
                  : 0;

              return (
                <div
                  key={acc.id}
                  className="rounded-[var(--radius-md)] bg-[var(--bg-subtle)]/70 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--fg-primary)]">
                      {acc.name}
                    </span>
                    <span className="font-money text-[var(--fg-secondary)]">
                      {pct}% · {formatMoney(allocated, currency)} /{" "}
                      {formatMoney(spendable, currency)}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-all duration-500 ease-smooth"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
