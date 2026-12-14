import { useEffect, useState } from "react";
import { useSpring } from "motion/react";
import type { Centavos } from "../../types/domain";
import { formatMoney } from "../../lib/finance";

interface AnimatedMoneyProps {
  value: Centavos;
  currency?: string;
  prefix?: string;
  className?: string;
}

/**
 * Smooth rolling currency counter powered by Framer Motion spring physics.
 * Preserves tabular-nums alignment and respects MotionConfig reducedMotion.
 */
export function AnimatedMoney({
  value,
  currency = "PHP",
  prefix = "",
  className = "",
}: AnimatedMoneyProps) {
  const spring = useSpring(value, {
    stiffness: 260,
    damping: 30,
    mass: 0.8,
  });
  const [display, setDisplay] = useState<Centavos>(value);

  useEffect(() => {
    spring.set(value);
  }, [spring, value]);

  useEffect(() => {
    return spring.on("change", (latest) => {
      setDisplay(Math.round(latest));
    });
  }, [spring]);

  return (
    <span className={`font-money ${className}`}>
      {prefix}
      {formatMoney(display, currency)}
    </span>
  );
}
