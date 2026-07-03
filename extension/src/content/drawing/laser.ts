// Ported verbatim from whiteboard.tsx's laserLoop: ephemeral trail, never
// persisted, fixed to the viewport so it stays visible regardless of scroll.

const LASER_LIFE = 1400;

type LaserPoint = { x: number; y: number; t: number };

export class LaserPointer {
  private pts: LaserPoint[] = [];
  private rafId = 0;
  private color = "#ff3c3c";

  constructor(private canvas: HTMLCanvasElement) {}

  addPoint(x: number, y: number): void {
    this.pts.push({ x, y, t: Date.now() });
    if (this.pts.length > 300) this.pts.shift();
    if (!this.rafId) this.rafId = requestAnimationFrame(() => this.loop());
  }

  private loop(): void {
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    const now = Date.now();
    this.pts = this.pts.filter((p) => now - p.t < LASER_LIFE);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    if (this.pts.length > 1) {
      for (let i = 1; i < this.pts.length; i++) {
        const a = this.pts[i - 1]!;
        const b = this.pts[i]!;
        const life = 1 - (now - b.t) / LASER_LIFE;
        if (life <= 0) continue;
        ctx.save();
        ctx.globalAlpha = life * 0.75;
        ctx.strokeStyle = this.color;
        ctx.lineWidth = Math.max(1, 4 * life);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.shadowColor = this.color;
        ctx.shadowBlur = 10 * life;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.restore();
      }
      const head = this.pts[this.pts.length - 1]!;
      const headLife = 1 - (now - head.t) / LASER_LIFE;
      if (headLife > 0) {
        ctx.save();
        ctx.globalAlpha = headLife * 0.85;
        ctx.fillStyle = "#ffffff";
        ctx.shadowColor = this.color;
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.arc(head.x, head.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    this.rafId = this.pts.length > 0 ? requestAnimationFrame(() => this.loop()) : 0;
  }

  clear(): void {
    this.pts = [];
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    const ctx = this.canvas.getContext("2d");
    ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
