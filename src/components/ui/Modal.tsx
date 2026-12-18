import { useEffect, type ReactNode } from "react";
import {
  AnimatePresence,
  motion,
  useDragControls,
  type PanInfo,
} from "motion/react";
import { X } from "lucide-react";
import { registerBackHandler } from "../../lib/androidBack";
import { SPRING_CRISP } from "../../lib/motion";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
}: ModalProps) {
  const dragControls = useDragControls();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const unregisterBack = registerBackHandler(() => {
      onClose();
      return true;
    });
    return () => {
      window.removeEventListener("keydown", onKey);
      unregisterBack();
    };
  }, [open, onClose]);

  const handleDragEnd = (
    _: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo,
  ) => {
    if (info.offset.y > 80 || info.velocity.y > 450) {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/45 backdrop-blur-md p-0 md:p-4"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            key="modal-sheet"
            drag="y"
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0 }}
            dragElastic={{ top: 0.05, bottom: 0.45 }}
            onDragEnd={handleDragEnd}
            initial={{ opacity: 0, scale: 0.98, y: 28 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 24 }}
            transition={SPRING_CRISP}
            className="safe-bottom flex w-full md:max-w-md max-h-[90dvh] md:max-h-[85dvh] flex-col rounded-t-[var(--radius-lg)] md:rounded-[var(--radius-lg)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-md)] overflow-hidden md:pb-0"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Swipe-down drag handle zone on mobile (< md) */}
            <div
              onPointerDown={(e) => {
                if (window.innerWidth < 768) {
                  dragControls.start(e);
                }
              }}
              className="touch-none shrink-0"
            >
              <div className="flex justify-center pt-2.5 pb-0.5 md:hidden">
                <span className="h-1 w-10 rounded-full bg-[var(--border-strong)]" />
              </div>

              <div className="flex items-start justify-between gap-4 px-5 pt-3.5 pb-3 md:px-6 md:pt-6">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold tracking-tight text-[var(--fg-primary)]">
                    {title}
                  </h2>
                  {subtitle && (
                    <p className="mt-1 text-xs text-[var(--fg-secondary)]">
                      {subtitle}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close modal"
                  className="flex h-11 w-11 md:h-8 md:w-8 shrink-0 items-center justify-center rounded-full text-[var(--fg-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)] transition-colors cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-3 md:px-6">
              {children}
            </div>

            {footer && (
              <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-[var(--border-subtle)] md:border-t-0 px-5 pt-3 pb-4 md:px-6 md:pb-6">
                {footer}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
