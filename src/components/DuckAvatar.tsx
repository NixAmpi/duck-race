import { useReducedMotionConfig } from 'framer-motion';
import { memo, useEffect, useRef } from 'react';
import { drawDuck } from '../render/drawDuck';
import type { DuckLook } from '../types';

interface Props {
  look: DuckLook;
  size?: number;
  /** Keep redrawing so the duck bobs, blinks and flaps. */
  animated?: boolean;
  celebrate?: boolean;
  className?: string;
}

/** The race artwork in a small canvas. Decorative: the name is always next to it. */
export const DuckAvatar = memo(
  function DuckAvatar({ look, size = 44, animated = false, celebrate = false, className = '' }: Props) {
    const ref = useRef<HTMLCanvasElement>(null);
    const { palette, accessory, pattern } = look;
    const reduced = useReducedMotionConfig();
    const moving = animated && !reduced;

    useEffect(() => {
      const canvas = ref.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
      const scale = (size * dpr) / 128;
      const seed = palette.length * 3 + accessory.length;

      const paint = (time: number) => {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(scale, 0, 0, scale, 60 * scale, 113 * scale);
        drawDuck(ctx, { palette, accessory, pattern }, { time, speed: moving ? 0.5 : 0, flap: time * (celebrate ? 13 : 5), celebrate, seed });
      };
      if (!moving) {
        paint(0);
        return;
      }
      let frame = 0;
      const loop = (now: number) => {
        paint(now / 1000);
        frame = requestAnimationFrame(loop);
      };
      frame = requestAnimationFrame(loop);
      return () => cancelAnimationFrame(frame);
    }, [palette, accessory, pattern, size, moving, celebrate]);

    return <canvas ref={ref} aria-hidden className={`shrink-0 ${className}`} style={{ width: size, height: size }} />;
  },
  (a, b) =>
    a.look.palette === b.look.palette &&
    a.look.accessory === b.look.accessory &&
    a.look.pattern === b.look.pattern &&
    a.size === b.size &&
    a.animated === b.animated &&
    a.celebrate === b.celebrate &&
    a.className === b.className,
);
