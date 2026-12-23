import { useReducedMotionConfig } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { sampleParticipants } from '../lib/ducks';
import { RaceEngine } from '../lib/race';
import { RaceScene } from '../render/scene';
import type { EnvironmentId, Participant } from '../types';

const MAX_PREVIEW_DUCKS = 6;
const FRAME_MS = 1000 / 30;

/** The chosen venue with the first ducks idling on the start line. */
export function ScenePreview({ participants, environment, className = '' }: {
  participants: Participant[];
  environment: EnvironmentId;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotionConfig();
  const racers = participants.slice(0, MAX_PREVIEW_DUCKS);
  const key = racers.map((p) => `${p.id}:${p.look.palette}:${p.look.accessory}`).join('|');
  const racersRef = useRef(racers);
  racersRef.current = racers;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const field = racersRef.current.length ? racersRef.current : sampleParticipants().slice(0, 4);
    const scene = new RaceScene(canvas, new RaceEngine(field, 15, 1), { environment, reducedMotion: Boolean(reduced), preview: true });
    let visible = true;
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    observer.observe(canvas);

    let frame = 0;
    let last = 0;
    let drawn = 0;
    const loop = (now: number) => {
      // Sprites build over the first frames, so even a still preview draws a few.
      const still = reduced && drawn > 12;
      if (!still) frame = requestAnimationFrame(loop);
      if (!visible || document.hidden || now - last < FRAME_MS) return;
      scene.render(last ? Math.min(0.1, (now - last) / 1000) : 0, 'countdown', false);
      last = now;
      drawn++;
    };
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      scene.destroy();
    };
    // `key` stands for the ducks shown: the list itself is a new array after every edit.
  }, [key, environment, reduced]);

  return <canvas ref={ref} aria-hidden className={`block h-full w-full ${className}`} />;
}
