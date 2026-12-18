type BackHandler = () => boolean;

const handlers: BackHandler[] = [];

declare global {
  interface Window {
    __foldHandleAndroidBack?: () => boolean;
  }
}

function ensureBridgeInstalled(): void {
  if (typeof window === "undefined") return;
  if (!window.__foldHandleAndroidBack) {
    window.__foldHandleAndroidBack = () => {
      for (let i = handlers.length - 1; i >= 0; i--) {
        if (handlers[i]()) {
          return true;
        }
      }
      return false;
    };
  }
}

/**
 * Registers a LIFO Android back-gesture handler.
 * Returning `true` consumes the back press; returning `false` lets it fall through.
 */
export function registerBackHandler(handler: BackHandler): () => void {
  ensureBridgeInstalled();
  handlers.push(handler);
  return () => {
    const idx = handlers.lastIndexOf(handler);
    if (idx !== -1) {
      handlers.splice(idx, 1);
    }
  };
}
