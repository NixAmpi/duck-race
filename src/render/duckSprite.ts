import type { DuckLook } from '../types';
import { drawDuckFigure, isBlinking, type DuckPose } from './drawDuck';

// The area a duck can cover, in duck space.
const LEFT = -64;
const TOP = -128;
const WIDTH = 138;
const HEIGHT = 148;

/**
 * One duck's wing cycle, rendered once with the normal artwork. Copying an image
 * is far cheaper than filling two dozen paths per duck on every frame, which is
 * what keeps a 100-duck race smooth.
 */
export class DuckSprite {
  private readonly canvas = document.createElement('canvas');
  private readonly cellW: number;
  private readonly cellH: number;

  constructor(
    look: DuckLook,
    seed: number,
    /** Device pixels per duck-space unit. */
    readonly resolution: number,
    private readonly frames: number,
    /** Optional extras baked into every frame, in duck space: under and over the duck. */
    decorate?: { under?: (ctx: CanvasRenderingContext2D) => void; over?: (ctx: CanvasRenderingContext2D) => void },
  ) {
    this.cellW = Math.ceil(WIDTH * resolution);
    this.cellH = Math.ceil(HEIGHT * resolution);
    this.canvas.width = this.cellW * (frames + 1);
    this.canvas.height = this.cellH;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    for (let i = 0; i <= frames; i++) {
      const blink = i === frames; // the extra last frame
      const flap = blink ? 0 : (i / frames) * Math.PI * 2;
      ctx.setTransform(resolution, 0, 0, resolution, i * this.cellW - LEFT * resolution, -TOP * resolution);
      decorate?.under?.(ctx);
      drawDuckFigure(ctx, look, { time: 0, speed: 0.9, flap, celebrate: false, seed }, blink);
      decorate?.over?.(ctx);
    }
  }

  /** Draw in duck space, like `drawDuckFigure`. */
  draw(ctx: CanvasRenderingContext2D, pose: DuckPose): void {
    const turn = pose.flap / (Math.PI * 2);
    const i = isBlinking(pose) ? this.frames : Math.floor((turn - Math.floor(turn)) * this.frames) % this.frames;
    const { cellW, cellH, resolution } = this;
    ctx.drawImage(this.canvas, i * cellW, 0, cellW, cellH, LEFT, TOP, cellW / resolution, cellH / resolution);
  }
}
