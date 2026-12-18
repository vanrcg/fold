import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type TouchEvent,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeftRight,
  BarChart3,
  LayoutDashboard,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PieChart,
  Plus,
  Receipt,
  Settings,
  Sun,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import type { ResolvedTheme } from "../../lib/theme";
import { registerBackHandler } from "../../lib/androidBack";
import { SPRING_CRISP } from "../../lib/motion";
import { Button } from "../ui/Button";
import { Logo } from "../ui/Logo";

export type NavSection =
  | "overview"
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
  { id: "budgets", label: "Budgets", icon: PieChart },
  { id: "transactions", label: "Transactions", icon: Receipt },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "settings", label: "Settings", icon: Settings },
];

const MOBILE_PRIMARY_NAV: {
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: "overview", label: "Home", icon: LayoutDashboard },
  { id: "budgets", label: "Budgets", icon: PieChart },
  { id: "transactions", label: "Activity", icon: Receipt },
  { id: "analytics", label: "Stats", icon: BarChart3 },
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
  const [fabOpen, setFabOpen] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const sidebarWidth = collapsed
    ? "var(--sidebar-collapsed)"
    : "var(--sidebar-width)";

  useEffect(() => {
    if (!fabOpen) return;
    return registerBackHandler(() => {
      setFabOpen(false);
      return true;
    });
  }, [fabOpen]);

  const handleMainTouchStart = (e: TouchEvent<HTMLElement>) => {
    if (window.innerWidth >= 768 || e.touches.length !== 1) return;
    const touch = e.touches[0];
    // Preserve Android / HyperOS system edge-back gesture zones (28px left/right)
    if (touch.clientX < 28 || touch.clientX > window.innerWidth - 28) {
      touchStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        "input, textarea, select, [data-swipe-ignore], .overflow-x-auto",
      )
    ) {
      touchStartRef.current = null;
      return;
    }
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleMainTouchEnd = (e: TouchEvent<HTMLElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || e.changedTouches.length !== 1) return;
    const end = e.changedTouches[0];
    const dx = end.clientX - start.x;
    const dy = end.clientY - start.y;
    if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.5) return;

    const currentIdx = MOBILE_PRIMARY_NAV.findIndex((t) => t.id === activeNav);
    if (currentIdx === -1) return;
    const nextIdx = dx < 0 ? currentIdx + 1 : currentIdx - 1;
    if (nextIdx >= 0 && nextIdx < MOBILE_PRIMARY_NAV.length) {
      setFabOpen(false);
      onSelectNav(MOBILE_PRIMARY_NAV[nextIdx].id);
    }
  };

  const triggerMobileAction = (action: "expense" | "income" | "transfer") => {
    setFabOpen(false);
    onQuickAction?.(action);
  };

  return (
    <div
      style={{ "--shell-sidebar-w": sidebarWidth } as CSSProperties}
      className="min-h-screen w-full bg-[var(--bg-canvas)] text-[var(--fg-primary)]"
    >
      {/* Desktop Left Sidebar */}
      <aside
        style={{ width: sidebarWidth }}
        className="fixed inset-y-0 left-0 z-30 hidden md:flex flex-col border-r border-[var(--border-subtle)] bg-[var(--sidebar-bg)] backdrop-blur-md transition-[width] duration-300 ease-smooth"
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
      <div className="flex min-h-screen min-w-0 flex-col transition-[padding-left] duration-300 ease-smooth md:pl-[var(--shell-sidebar-w)]">
        {/* Mobile Sticky Header (< md) */}
        <header className="safe-top sticky top-0 z-20 flex md:hidden items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 backdrop-blur-md px-4 min-h-[56px]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Logo size={22} className="shrink-0 text-[var(--fg-primary)]" />
            <h1 className="truncate text-[15px] font-semibold capitalize tracking-tight text-[var(--fg-primary)]">
              {activeNav}
            </h1>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={
                resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"
              }
              className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--fg-secondary)] active:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>
        </header>

        {/* Desktop Sticky Header (>= md) */}
        <header className="sticky top-0 z-20 hidden md:flex h-[var(--topbar-height)] shrink-0 items-center justify-between bg-[var(--bg-canvas)] px-8">
          <h1 className="text-base font-semibold capitalize tracking-tight text-[var(--fg-primary)]">
            {activeNav}
          </h1>

          <div className="flex items-center gap-2.5">
            <Button
              variant="secondary"
              size="sm"
              title="Transfer funds (T)"
              leftIcon={
                <ArrowLeftRight className="h-3.5 w-3.5 text-[var(--fin-transfer)]" />
              }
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

        <main
          onTouchStart={handleMainTouchStart}
          onTouchEnd={handleMainTouchEnd}
          className="flex-1 px-4 pt-3 pb-28 md:px-8 md:pt-2 md:pb-10"
        >
          {children}
        </main>
      </div>

      {/* Mobile Floating Quick-Action FAB (< md) */}
      {onQuickAction && (
        <button
          type="button"
          onClick={() => setFabOpen((o) => !o)}
          aria-label={fabOpen ? "Close quick actions" : "Quick add transaction"}
          aria-expanded={fabOpen}
          className="fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-40 flex h-[52px] w-[52px] md:hidden items-center justify-center rounded-full bg-[var(--accent)] text-white shadow-[var(--shadow-md)] active:scale-95 transition-transform cursor-pointer"
        >
          {fabOpen ? <X className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
        </button>
      )}

      {/* Mobile Quick-Action Sheet (< md) */}
      <AnimatePresence>
        {fabOpen && (
          <motion.div
            key="mobile-fab-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setFabOpen(false)}
            className="fixed inset-0 z-30 md:hidden bg-black/40 backdrop-blur-xs"
          >
            <motion.div
              key="mobile-fab-sheet"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={SPRING_CRISP}
              onClick={(e) => e.stopPropagation()}
              className="fixed inset-x-4 bottom-[calc(8.75rem+env(safe-area-inset-bottom,0px))] rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 shadow-[var(--shadow-md)]"
            >
              <button
                type="button"
                onClick={() => triggerMobileAction("expense")}
                className="flex w-full min-h-[48px] items-center gap-3 rounded-[var(--radius-md)] px-3.5 py-2.5 text-left text-sm font-medium text-[var(--fg-primary)] active:bg-[var(--bg-hover)] cursor-pointer"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--fin-expense-bg)] text-[var(--fin-expense)]">
                  <TrendingDown className="h-4 w-4" />
                </span>
                Record Expense
              </button>
              <button
                type="button"
                onClick={() => triggerMobileAction("income")}
                className="flex w-full min-h-[48px] items-center gap-3 rounded-[var(--radius-md)] px-3.5 py-2.5 text-left text-sm font-medium text-[var(--fg-primary)] active:bg-[var(--bg-hover)] cursor-pointer"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--fin-income-bg)] text-[var(--fin-income)]">
                  <TrendingUp className="h-4 w-4" />
                </span>
                Record Income
              </button>
              <button
                type="button"
                onClick={() => triggerMobileAction("transfer")}
                className="flex w-full min-h-[48px] items-center gap-3 rounded-[var(--radius-md)] px-3.5 py-2.5 text-left text-sm font-medium text-[var(--fg-primary)] active:bg-[var(--bg-hover)] cursor-pointer"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--fin-transfer)]">
                  <ArrowLeftRight className="h-4 w-4" />
                </span>
                Transfer Funds
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Fixed Bottom Tab Bar (< md) */}
      <nav
        aria-label="Primary navigation"
        className="safe-bottom fixed inset-x-0 bottom-0 z-30 flex md:hidden items-stretch border-t border-[var(--border-subtle)] bg-[var(--sidebar-bg)]/95 backdrop-blur-md px-1.5 pt-1"
      >
        {MOBILE_PRIMARY_NAV.map(({ id, label, icon: Icon }) => {
          const active = activeNav === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setFabOpen(false);
                onSelectNav(id);
              }}
              className={`relative flex flex-1 min-h-[54px] flex-col items-center justify-center gap-1 rounded-[var(--radius-md)] px-1 py-1.5 text-[11px] font-medium transition-all active:scale-95 cursor-pointer ${
                active ? "text-[var(--accent)]" : "text-[var(--fg-muted)]"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mobile-nav-pill"
                  transition={SPRING_CRISP}
                  className="absolute inset-x-1.5 inset-y-1 rounded-[var(--radius-md)] bg-[var(--accent-soft)]"
                />
              )}
              <Icon className="relative z-10 h-[18px] w-[18px] shrink-0" />
              <span className="relative z-10 truncate leading-none">{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
