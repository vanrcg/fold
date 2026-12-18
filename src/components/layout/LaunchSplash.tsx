import { useEffect, useState } from "react";
import {
  resolveTheme,
  subscribeSystemTheme,
  type ResolvedTheme,
} from "../../lib/theme";

const SPLASH_SEEN_KEY = "fold:splash:seen:v1";
const SPLASH_SKIP_KEY = "fold:splash:skip:v1";

export function getSkipSplashPreference(): boolean {
  try {
    return localStorage.getItem(SPLASH_SKIP_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSkipSplashPreference(skip: boolean): void {
  try {
    localStorage.setItem(SPLASH_SKIP_KEY, skip ? "1" : "0");
  } catch {
    // ignore storage quota/privacy mode errors
  }
}

interface LaunchSplashProps {
  onDone: () => void;
}

export function LaunchSplash({ onDone }: LaunchSplashProps) {
  const [exiting, setExiting] = useState(false);
  const [isFirstLaunch] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SPLASH_SEEN_KEY) !== "1";
    } catch {
      return true;
    }
  });
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(() =>
    resolveTheme("system"),
  );

  useEffect(() => {
    return subscribeSystemTheme(setSystemTheme);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(SPLASH_SEEN_KEY, "1");
    } catch {
      // ignore
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced || getSkipSplashPreference()) {
      onDone();
      return;
    }

    // Full 3.4s origami animation once on first launch; fast ~800ms on repeat launches
    const exitDelay = isFirstLaunch ? 3150 : 550;
    const doneDelay = isFirstLaunch ? 3650 : 820;

    const exitTimer = window.setTimeout(() => setExiting(true), exitDelay);
    const doneTimer = window.setTimeout(() => onDone(), doneDelay);

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === " ") {
        setExiting(true);
        window.setTimeout(onDone, 260);
      }
    };
    window.addEventListener("keydown", handleKey);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
      window.removeEventListener("keydown", handleKey);
    };
  }, [onDone, isFirstLaunch]);

  const handleSkip = () => {
    setExiting(true);
    window.setTimeout(onDone, 260);
  };

  return (
    <div
      role="presentation"
      data-splash-theme={systemTheme}
      onClick={handleSkip}
      style={{
        background: "var(--splash-bg)",
        color: "var(--splash-ink)",
      }}
      className={`fixed inset-0 z-50 overflow-hidden select-none transition-all duration-500 ease-smooth cursor-pointer ${
        exiting
          ? "opacity-0 scale-[1.015] pointer-events-none"
          : "opacity-100 scale-100"
      }`}
    >
      {/* ACT 1 (0.0s – 1.45s): Center-Stage Piece-by-Piece Origami Crest Unfold */}
      <div className="absolute inset-0 flex items-center justify-center pb-14">
        <svg
          width="116"
          height="116"
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-label="Fold"
          style={{ filter: "var(--splash-crest-shadow)" }}
        >
          {/* 2. Back origami flap rises after main body unfolds */}
          <path
            className="anim-fold-flap"
            d="M7.4 10.6L20.1 4.9C21.6 4.2 23.3 5.1 23.7 6.7L24.6 10.6H7.4Z"
            fill="currentColor"
          />

          {/* 1. Primary wallet body unfolds open */}
          <path
            className="anim-fold-body"
            d="M4.5 12.6C4.5 10.9 5.9 9.6 7.5 9.6H24.5C26.1 9.6 27.5 10.9 27.5 12.6V14.9H21C19 14.9 17.4 16.5 17.4 18.5C17.4 20.5 19 22.1 21 22.1H27.5V23.6C27.5 25.5 26 27 24.1 27H7.9C6 27 4.5 25.5 4.5 23.6V12.6Z"
            fill="currentColor"
          />

          {/* 3. Diagonal satin origami crease */}
          <path
            className="anim-fold-crease"
            d="M4.5 14.2L15.4 27H7.9C6 27 4.5 25.5 4.5 23.6V14.2Z"
            fill="var(--splash-cutout)"
          />

          {/* 4. Clasp tab slides in and locks */}
          <path
            className="anim-fold-clasp"
            d="M21 16.5H27.4C28 16.5 28.5 17 28.5 17.6V19.4C28.5 20 28 20.5 27.4 20.5H21C19.9 20.5 19 19.6 19 18.5C19 17.4 19.9 16.5 21 16.5Z"
            fill="currentColor"
          />

          {/* 5. Precision clasp rivet locks into place */}
          <circle
            className="anim-fold-rivet"
            cx="21.2"
            cy="18.5"
            r="1.15"
            fill="var(--splash-cutout)"
          />
        </svg>
      </div>

      {/* ACT 2 (1.50s – 2.70s): Bottom-Left Brand Wordmark + Double-Echo Vector Outlines */}
      <div className="absolute bottom-10 left-10 sm:bottom-14 sm:left-16 flex flex-col items-start">
        <svg
          viewBox="0 0 360 156"
          className="w-[260px] sm:w-[340px] md:w-[380px] h-auto overflow-visible"
          aria-label="Fold"
        >
          {/* Furthest hollow outline echo (fold layer 2) */}
          <text
            x="0"
            y="132"
            className="anim-fold-echo-2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeLinejoin="round"
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "124px",
              fontWeight: 600,
              letterSpacing: "-0.04em",
            }}
          >
            Fold
          </text>

          {/* Middle hollow outline echo (fold layer 1) */}
          <text
            x="0"
            y="132"
            className="anim-fold-echo-1"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "124px",
              fontWeight: 600,
              letterSpacing: "-0.04em",
            }}
          >
            Fold
          </text>

          {/* Solid foreground wordmark */}
          <text
            x="0"
            y="132"
            className="anim-fold-wordmark"
            fill="currentColor"
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: "124px",
              fontWeight: 600,
              letterSpacing: "-0.04em",
            }}
          >
            Fold
          </text>
        </svg>

        <p
          style={{ color: "var(--splash-tagline)" }}
          className="anim-fold-tagline mt-1 pl-1 text-sm sm:text-base font-normal"
        >
          Your money, neatly folded.
        </p>
      </div>
    </div>
  );
}
