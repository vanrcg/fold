import type { Transition, Variants } from "motion/react";

/** Crisp Apple-calm spring (stiffness 420, damping 34, zero wobble). */
export const SPRING_CRISP: Transition = {
  type: "spring",
  stiffness: 420,
  damping: 34,
  mass: 0.9,
};

export const SPRING_SOFT: Transition = {
  type: "spring",
  stiffness: 320,
  damping: 32,
  mass: 1,
};

export const EASE_SMOOTH: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const PAGE_VARIANTS: Variants = {
  initial: { opacity: 0, y: 8 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.24, ease: EASE_SMOOTH },
  },
  exit: {
    opacity: 0,
    y: -6,
    transition: { duration: 0.16, ease: EASE_SMOOTH },
  },
};

export const STAGGER_CONTAINER: Variants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.045,
      delayChildren: 0.02,
    },
  },
};

export const STAGGER_ITEM: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.3, ease: EASE_SMOOTH },
  },
};
