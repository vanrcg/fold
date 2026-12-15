import { useState, type ReactNode } from "react";
import { motion } from "motion/react";
import {
  ArrowLeftRight,
  BarChart3,
  CreditCard,
  LayoutDashboard,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PieChart,
  Plus,
  Receipt,
  Settings,
  Sun,
} from "lucide-react";
import type { ResolvedTheme } from "../../lib/theme";
import { SPRING_CRISP } from "../../lib/motion";
import { Button } from "../ui/Button";
import { Logo } from "../ui/Logo";

export type NavSection =
  | "overview"
  | "accounts"
  | "budgets"
  | "transactions"
  | "analytics"
  | "settings";

interface AppShellProps {
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  resolvedTheme: ResolvedTheme;
  onToggleTheme: () => void;
  onQuickAction?: (action: "expense" | "income" | "transfer") => void;
  children: ReactNode;
}

const NAV_ITEMS: { id: NavSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "accounts", label: "Accounts", icon: CreditCard },
  { id: "budgets", label: "Budgets", icon: PieChart },
  { id: "transactions", label: "Transactions", icon: Receipt },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "settings", label: "Settings", icon: Settings },
];

export function AppShell({
  activeNav,
  onSelectNav,
  resolvedTheme,
  onToggleTheme,
  onQuickAction,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const sidebarWidth = collapsed
    ? "var(--sidebar-collapsed)"
    : "var(--sidebar-width)";

  return (
    <div className="min-h-screen w-full bg-[var(--bg-canvas)] text-[var(--fg-primary)]">
      {/* Gentle Left Sidebar */}
      <aside
        style={{ width: sidebarWidth }}
        className="fixed inset-y-0 left-0 z-30 flex flex-col border-r border-[var(--border-subtle)] bg-[var(--sidebar-bg)] backdrop-blur-md transition-[width] duration-300 ease-smooth"
      >
        <div className="flex h-[var(--topbar-height)] items-center justify-between px-4">
          {!collapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <Logo size={24} className="shrink-0 text-[var(--fg-primary)]" />
              <span className="truncate text-[16px] font-semibold tracking-[-0.025em]">
                Fold
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
            className={`rounded-full p-1.5 text-[var(--fg-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)] transition-colors cursor-pointer ${
              collapsed ? "mx-auto" : ""
            }`}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto space-y-1 px-3 py-2">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeNav === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectNav(id)}
                title={collapsed ? label : undefined}
                className={`relative flex w-full items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-[13px] font-medium transition-colors duration-200 cursor-pointer ${
                  active
                    ? "text-[var(--accent)]"
                    : "text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)]"
                } ${collapsed ? "justify-center px-0" : ""}`}
              >
                {active && (
                  <motion.span
                    layoutId="nav-active-pill"
                    transition={SPRING_CRISP}
                    className="absolute inset-0 rounded-[var(--radius-md)] bg-[var(--accent-soft)]"
                  />
                )}
                <Icon className="relative z-10 h-4 w-4 shrink-0" />
                {!collapsed && (
                  <span className="relative z-10 truncate">{label}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3">
          <button
            type="button"
            onClick={onToggleTheme}
            title={resolvedTheme === "dark" ? "Switch to light" : "Switch to dark"}
            className={`flex w-full items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-[13px] font-medium text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)] transition-colors cursor-pointer ${
              collapsed ? "justify-center px-0" : ""
            }`}
          >
            {resolvedTheme === "dark" ? (
              <Sun className="h-4 w-4 shrink-0" />
            ) : (
              <Moon className="h-4 w-4 shrink-0" />
            )}
            {!collapsed && (
              <span>{resolvedTheme === "dark" ? "Light mode" : "Dark mode"}</span>
            )}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div
        style={{ paddingLeft: sidebarWidth }}
        className="flex min-h-screen min-w-0 flex-col transition-[padding-left] duration-300 ease-smooth"
      >
        <header className="sticky top-0 z-20 flex h-[var(--topbar-height)] shrink-0 items-center justify-between bg-[var(--bg-canvas)] px-8">
          <h1 className="text-base font-semibold capitalize tracking-tight text-[var(--fg-primary)]">
            {activeNav}
          </h1>

          <div className="flex items-center gap-2.5">
            <Button
              variant="secondary"
              size="sm"
              title="Transfer funds (T)"
              leftIcon={<ArrowLeftRight className="h-3.5 w-3.5 text-[var(--fin-transfer)]" />}
              onClick={() => onQuickAction?.("transfer")}
            >
              Transfer
            </Button>
            <Button
              variant="secondary"
              size="sm"
              title="Record income (I)"
              leftIcon={<Plus className="h-3.5 w-3.5 text-[var(--fin-income)]" />}
              onClick={() => onQuickAction?.("income")}
            >
              Income
            </Button>
            <Button
              variant="primary"
              size="sm"
              title="Record expense (E)"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={() => onQuickAction?.("expense")}
            >
              Expense
            </Button>
          </div>
        </header>

        <main className="flex-1 px-8 pt-2 pb-10">{children}</main>
      </div>
    </div>
  );
}
