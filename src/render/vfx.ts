import type { GridPos } from '../core/types';
import { worldToScreen, type IsoCamera } from './isoRenderer';

export interface FloatingTextEffect {
  id: string;
  pos: GridPos;
  text: string;
  color: string;
  createdAtMs: number;
  durationMs: number;
}

export interface ProjectileEffect {
  id: string;
  from: GridPos;
  to: GridPos;
  color: string;
  createdAtMs: number;
  durationMs: number;
}

/**
 * Lightweight VFX & combat juice manager (T2.4):
 * floating damage/heal/status text, projectile arcs, hit-flash, and screen shake.
 */
export class VfxManager {
  private floatingTexts: FloatingTextEffect[] = [];
  private projectiles: ProjectileEffect[] = [];
  private unitFlashes = new Map<string, number>();
  private shakeUntilMs = 0;
  private shakeIntensity = 0;
  private nextId = 1;

  spawnFloatingText(
    pos: GridPos,
    text: string,
    color: string,
    nowMs: number,
    durationMs = 900,
  ): void {
    this.floatingTexts.push({
      id: `ft-${this.nextId++}`,
      pos: { ...pos },
      text,
      color,
      createdAtMs: nowMs,
      durationMs,
    });
  }

  spawnProjectile(
    from: GridPos,
    to: GridPos,
    color: string,
    nowMs: number,
    durationMs = 260,
  ): void {
    this.projectiles.push({
      id: `proj-${this.nextId++}`,
      from: { ...from },
      to: { ...to },
      color,
      createdAtMs: nowMs,
      durationMs,
    });
  }

  triggerHitFlash(unitId: string, nowMs: number, durationMs = 140): void {
    this.unitFlashes.set(unitId, nowMs + durationMs);
  }

  triggerScreenShake(nowMs: number, intensity = 5, durationMs = 180): void {
    this.shakeIntensity = intensity;
    this.shakeUntilMs = Math.max(this.shakeUntilMs, nowMs + durationMs);
  }

  isUnitFlashing(unitId: string, nowMs: number): boolean {
    const until = this.unitFlashes.get(unitId);
    if (until === undefined) return false;
    if (nowMs >= until) {
      this.unitFlashes.delete(unitId);
      return false;
    }
    return true;
  }

  getShakeOffset(nowMs: number): { x: number; y: number } {
    if (nowMs >= this.shakeUntilMs) return { x: 0, y: 0 };
    const phase = nowMs * 0.09;
    return {
      x: Math.round(Math.sin(phase) * this.shakeIntensity),
      y: Math.round(Math.cos(phase * 1.3) * this.shakeIntensity),
    };
  }

  prune(nowMs: number): void {
    this.floatingTexts = this.floatingTexts.filter((e) => nowMs - e.createdAtMs < e.durationMs);
    this.projectiles = this.projectiles.filter((e) => nowMs - e.createdAtMs < e.durationMs);
  }

  get activeCount(): number {
    return this.floatingTexts.length + this.projectiles.length;
  }

  render(
    ctx: CanvasRenderingContext2D,
    camera: IsoCamera,
    viewportWidth: number,
    viewportHeight: number,
    nowMs: number,
  ): void {
    this.prune(nowMs);

    // Projectiles with slight parabolic arc
    for (const proj of this.projectiles) {
      const t = Math.max(0, Math.min(1, (nowMs - proj.createdAtMs) / proj.durationMs));
      const a = worldToScreen(proj.from.x, proj.from.y, camera, viewportWidth, viewportHeight);
      const b = worldToScreen(proj.to.x, proj.to.y, camera, viewportWidth, viewportHeight);
      const x = a.x + (b.x - a.x) * t;
      const arc = Math.sin(t * Math.PI) * 26 * camera.zoom;
      const y = a.y + (b.y - a.y) * t - 12 * camera.zoom - arc;

      const size = Math.max(3, Math.round(5 * camera.zoom));
      ctx.fillStyle = proj.color;
      ctx.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size);
    }

    // Floating combat numbers
    ctx.save();
    ctx.font = `bold ${Math.max(12, Math.round(14 * camera.zoom))}px monospace`;
    ctx.textAlign = 'center';
    for (const ft of this.floatingTexts) {
      const t = Math.max(0, Math.min(1, (nowMs - ft.createdAtMs) / ft.durationMs));
      const pt = worldToScreen(ft.pos.x, ft.pos.y, camera, viewportWidth, viewportHeight);
      const y = pt.y - (34 + t * 26) * camera.zoom;
      ctx.globalAlpha = 1 - t * t;
      ctx.fillStyle = '#0b1018';
      ctx.fillText(ft.text, Math.round(pt.x) + 1, Math.round(y) + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, Math.round(pt.x), Math.round(y));
    }
    ctx.restore();
  }
}
