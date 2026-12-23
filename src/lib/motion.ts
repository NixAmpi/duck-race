import type { Transition } from 'framer-motion';

/**
 * Motion tokens shared by every animated part of the UI. Same curves as the
 * Tailwind `ease-out` / `ease-inout` tokens and durations fast / base / slow.
 */
export const EASE_OUT = [0.22, 1, 0.36, 1] as const;
export const EASE_INOUT = [0.65, 0, 0.35, 1] as const;

export const DURATION = { fast: 0.12, base: 0.2, slow: 0.32 } as const;

export const MOTION = {
  /** Panels, dialogs, sheets. */
  panel: { type: 'spring', stiffness: 380, damping: 34 } satisfies Transition,
  /** Small things that should feel snappy: chips, list rows. */
  snap: { type: 'tween', duration: DURATION.base, ease: EASE_OUT } satisfies Transition,
  /** Characters landing or celebrating. */
  bounce: { type: 'spring', stiffness: 240, damping: 16 } satisfies Transition,
} as const;
