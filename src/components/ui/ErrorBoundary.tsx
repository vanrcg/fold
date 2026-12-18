import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Fold uncaught render error:", error, info.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-[var(--bg-canvas)] p-6 text-[var(--fg-primary)]">
        <div className="w-full max-w-md rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-md)] space-y-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--fin-expense-bg)] text-[var(--fin-expense)]">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-base font-semibold tracking-tight">
                Something went wrong
              </h1>
              <p className="text-xs text-[var(--fg-secondary)]">
                Your local database is safe. Reload Fold to recover.
              </p>
            </div>
          </div>

          <pre className="max-h-32 overflow-auto rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-3 text-[11px] text-[var(--fg-secondary)] whitespace-pre-wrap break-words">
            {this.state.error.message || "Unexpected rendering error."}
          </pre>

          <button
            type="button"
            onClick={this.handleReload}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[var(--radius-md)] bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-hover)] transition-colors cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            Reload Fold
          </button>
        </div>
      </div>
    );
  }
}
