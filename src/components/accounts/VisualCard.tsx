import { AlertTriangle, Lock } from "lucide-react";
import type { Centavos } from "../../types/domain";
import { formatMoney, getSpendableBalance } from "../../lib/finance";

export type CardNetwork = "visa" | "mastercard" | "none";

export interface CardColorPreset {
  id: string;
  label: string;
  from: string;
  to: string;
  ink: "light" | "dark";
}

export const CARD_COLOR_PRESETS: CardColorPreset[] = [
  { id: "midnight", label: "Midnight", from: "#23262e", to: "#181a20", ink: "light" },
  { id: "eucalyptus", label: "Eucalyptus", from: "#21443a", to: "#18332b", ink: "light" },
  { id: "slateblue", label: "Slate Blue", from: "#243554", to: "#1a2740", ink: "light" },
  { id: "merlot", label: "Merlot", from: "#4a232b", to: "#36181f", ink: "light" },
  { id: "sand", label: "Warm Sand", from: "#ece9e1", to: "#dfdbd0", ink: "dark" },
];

interface VisualCardProps {
  name: string;
  issuer?: string;
  totalBalance: Centavos;
  maintainingBalance: Centavos;
  network?: CardNetwork;
  colorFrom?: string;
  colorTo?: string;
  ink?: "light" | "dark";
  selected?: boolean;
  currency?: string;
  onClick?: () => void;
}

function NetworkEmblem({
  network,
  darkInk,
}: {
  network: CardNetwork;
  darkInk: boolean;
}) {
  if (network === "visa") {
    return (
      <span
        aria-label="Visa"
        className={`text-sm font-bold italic tracking-tight select-none ${
          darkInk ? "text-[#1c1e21]/80" : "text-white/85"
        }`}
      >
        VISA
      </span>
    );
  }
  if (network === "mastercard") {
    return (
      <svg
        aria-label="Mastercard"
        viewBox="0 0 36 22"
        className="h-4 w-auto"
        fill="none"
      >
        <circle cx="13" cy="11" r="8.5" fill="#e05a4f" fillOpacity="0.9" />
        <circle cx="23" cy="11" r="8.5" fill="#eab354" fillOpacity="0.9" />
      </svg>
    );
  }
  return null;
}

export function VisualCard({
  name,
  issuer,
  totalBalance,
  maintainingBalance,
  network = "none",
  colorFrom = "#23262e",
  colorTo = "#181a20",
  ink = "light",
  selected = false,
  currency = "PHP",
  onClick,
}: VisualCardProps) {
  const spendable = getSpendableBalance(totalBalance, maintainingBalance);
  const belowMaintaining = totalBalance < maintainingBalance;
  const darkInk = ink === "dark";

  const fgPrimary = darkInk ? "text-[#1c1e21]" : "text-[#f4f4f1]";
  const fgMuted = darkInk ? "text-[#1c1e21]/60" : "text-white/60";
  const divider = darkInk ? "border-[#1c1e21]/10" : "border-white/10";

  return (
    <div
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      style={{
        aspectRatio: "1.586 / 1",
        background: `linear-gradient(145deg, ${colorFrom} 0%, ${colorTo} 100%)`,
      }}
      className={`relative flex flex-col justify-between overflow-hidden rounded-[var(--radius-card)] p-5 transition-all duration-300 ease-smooth ${fgPrimary} ${
        selected
          ? "shadow-[var(--shadow-md),var(--shadow-focus)] -translate-y-0.5"
          : "shadow-[var(--shadow-sm)] opacity-90 hover:opacity-100 hover:-translate-y-0.5"
      } ${onClick ? "cursor-pointer" : ""}`}
    >
      {/* Subtle satin top-edge highlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[var(--radius-card)] ring-1 ring-inset ring-white/12"
      />

      {/* Top Row: Name + Issuer + Network */}
      <div className="relative flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold tracking-tight">
            {name}
          </h3>
          {issuer && <p className={`text-xs ${fgMuted}`}>{issuer}</p>}
        </div>
        <NetworkEmblem network={network} darkInk={darkInk} />
      </div>

      {/* Middle: Spendable Primary Figure */}
      <div className="relative my-auto py-1">
        <div className={`flex items-center gap-2 text-xs ${fgMuted}`}>
          <span>Spendable</span>
          {belowMaintaining && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#eab354]/20 px-2 py-0.5 text-[11px] font-medium text-[#eab354]">
              <AlertTriangle className="h-3 w-3" />
              Low reserve
            </span>
          )}
        </div>
        <p className="mt-0.5 font-money text-2xl font-semibold leading-tight">
          {formatMoney(spendable, currency)}
        </p>
      </div>

      {/* Bottom Row: Total vs Maintaining */}
      <div
        className={`relative flex items-end justify-between gap-3 border-t ${divider} pt-3 text-xs`}
      >
        <div>
          <span className={`block text-[11px] ${fgMuted}`}>Total</span>
          <span className="font-money font-medium">
            {formatMoney(totalBalance, currency)}
          </span>
        </div>
        <div className="text-right">
          <span className={`inline-flex items-center gap-1 text-[11px] ${fgMuted}`}>
            <Lock className="h-2.5 w-2.5" />
            Maintaining
          </span>
          <span className="block font-money font-medium">
            {formatMoney(maintainingBalance, currency)}
          </span>
        </div>
      </div>
    </div>
  );
}
