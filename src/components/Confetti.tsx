import { useReducedMotionConfig } from 'framer-motion';
import { useEffect, useRef } from 'react';

const COLORS = ['#ffd23f', '#ff5a36', '#34b9c2', '#6cc5f7', '#ffffff', '#ff9acb'];

/** One confetti burst from both sides. Renders nothing under reduced motion. */
export function Confetti() {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotionConfig();

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (reduced || !canvas || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);

    let pieces = Array.from({ length: w < 640 ? 130 : 220 }, (_, i) => {
      const side = i % 2 ? 1 : -1;
      const power = 0.55 + Math.random() * 0.75;
      return {
        x: side > 0 ? -10 : w + 10,
        y: h * 0.55,
        vx: side * power * Math.min(820, w * 0.85) * (0.35 + Math.random() * 0.65),
        vy: -power * h * 0.95,
        size: 6 + Math.random() * 7,
        color: COLORS[i % COLORS.length],
        round: Math.random() < 0.3,
        spin: Math.random() * 6,
        spinSpeed: (Math.random() - 0.5) * 12,
        delay: Math.random() * 0.35,
      };
    });

    let last = performance.now();
    let frame = requestAnimationFrame(function loop(now) {
      const dt = Math.min(0.04, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, w, h);
      for (const p of pieces) {
        if ((p.delay -= dt) > 0) continue;
        p.vx *= Math.exp(-dt * 1.1);
        p.vy = Math.min(150 + p.size * 8, p.vy + h * 0.95 * dt);
        p.x += (p.vx + Math.sin(p.spin) * 30) * dt;
        p.y += p.vy * dt;
        p.spin += p.spinSpeed * dt;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.spin);
        ctx.scale(1, Math.cos(p.spin * 1.7));
        ctx.fillStyle = p.color;
        if (p.round) {
          ctx.beginPath();
          ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size / 1.5);
        }
        ctx.restore();
      }
      pieces = pieces.filter((p) => p.y < h + 20);
      if (pieces.length) frame = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(frame);
  }, [reduced]);

  if (reduced) return null;
  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-30 h-full w-full" />;
}
