import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
import { SPRING_CRISP } from "../../lib/motion";

export interface ToastMessage {
  id: number;
  tone: "error" | "success";
  text: string;
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onDismiss, 4500);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  return (
    <AnimatePresence>
      {toast && (
        <motion.div
          key={toast.id}
          role="alert"
          aria-live="assertive"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={SPRING_CRISP}
          className="fixed inset-x-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:inset-x-auto md:right-6 md:bottom-6 z-50 md:max-w-sm"
        >
          <div
            className={`flex items-start gap-2.5 rounded-[var(--radius-md)] border px-3.5 py-3 text-xs shadow-[var(--shadow-md)] backdrop-blur-md ${
              toast.tone === "error"
                ? "border-[var(--fin-expense)]/30 bg-[var(--bg-surface)] text-[var(--fg-primary)]"
                : "border-[var(--fin-income)]/30 bg-[var(--bg-surface)] text-[var(--fg-primary)]"
            }`}
          >
            {toast.tone === "error" ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--fin-expense)]" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--fin-income)]" />
            )}
            <span className="flex-1 leading-relaxed">{toast.text}</span>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss notification"
              className="rounded-full p-1 text-[var(--fg-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)] transition-colors cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
