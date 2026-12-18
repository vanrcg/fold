import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isAndroidRuntime,
  isDesktopRuntime,
  isMobileRuntime,
  isTauriRuntime,
  toggleDesktopFullscreen,
} from "./platform";

describe("platform detection & desktop guards", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("detects Tauri runtime from window internals", () => {
    vi.stubGlobal("window", {});
    expect(isTauriRuntime()).toBe(false);

    vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
    expect(isTauriRuntime()).toBe(true);
  });

  it("distinguishes Android/mobile from desktop user agents", () => {
    vi.stubGlobal("navigator", {
      userAgent:
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36",
    });
    expect(isAndroidRuntime()).toBe(true);
    expect(isMobileRuntime()).toBe(true);
    expect(isDesktopRuntime()).toBe(false);

    vi.stubGlobal("navigator", {
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36",
    });
    expect(isAndroidRuntime()).toBe(false);
    expect(isMobileRuntime()).toBe(false);
    expect(isDesktopRuntime()).toBe(true);
  });

  it("treats toggleDesktopFullscreen as a safe no-op on Android", async () => {
    vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
    vi.stubGlobal("navigator", {
      userAgent: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Mobile",
    });
    await expect(toggleDesktopFullscreen()).resolves.toBeUndefined();
  });
});
