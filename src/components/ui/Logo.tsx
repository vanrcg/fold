import type { SVGProps } from "react";

interface LogoProps extends SVGProps<SVGSVGElement> {
  size?: number;
}

/**
 * Fold — Minimalist Folded Wallet Crest
 * Adaptive monochrome mark using currentColor tonal planes.
 */
export function Logo({ size = 24, className = "", ...props }: LogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Fold logo"
      className={className}
      {...props}
    >
      {/* Back origami flap / tucked card plane */}
      <path
        d="M7.4 10.6L20.1 4.9C21.6 4.2 23.3 5.1 23.7 6.7L24.6 10.6H7.4Z"
        fill="currentColor"
        fillOpacity="0.34"
      />

      {/* Primary folded wallet silhouette with sculpted right clasp notch */}
      <path
        d="M4.5 12.6C4.5 10.9 5.9 9.6 7.5 9.6H24.5C26.1 9.6 27.5 10.9 27.5 12.6V14.9H21C19 14.9 17.4 16.5 17.4 18.5C17.4 20.5 19 22.1 21 22.1H27.5V23.6C27.5 25.5 26 27 24.1 27H7.9C6 27 4.5 25.5 4.5 23.6V12.6Z"
        fill="currentColor"
      />

      {/* Subtle satin diagonal origami crease on lower-left wing */}
      <path
        d="M4.5 14.2L15.4 27H7.9C6 27 4.5 25.5 4.5 23.6V14.2Z"
        fill="var(--bg-surface, #ffffff)"
        fillOpacity="0.14"
      />

      {/* Tucked front clasp tab */}
      <path
        d="M21 16.5H27.4C28 16.5 28.5 17 28.5 17.6V19.4C28.5 20 28 20.5 27.4 20.5H21C19.9 20.5 19 19.6 19 18.5C19 17.4 19.9 16.5 21 16.5Z"
        fill="currentColor"
        fillOpacity="0.58"
      />

      {/* Precision clasp rivet */}
      <circle cx="21.2" cy="18.5" r="1.15" fill="var(--bg-surface, #ffffff)" />
    </svg>
  );
}
