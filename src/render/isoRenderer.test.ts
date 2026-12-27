import { describe, expect, it } from 'vitest';
import { fitCameraToMap, screenToWorld, worldToScreen } from './isoRenderer';
import { VfxManager } from './vfx';

describe('isometric 2.5D projection and VFX manager', () => {
  it('round-trips worldToScreen and screenToWorld accurately across zoom levels', () => {
    const cam = fitCameraToMap(16, 12, 1024, 768);
    const coords = [
      { x: 0, y: 0 },
      { x: 7, y: 5 },
      { x: 15, y: 11 },
    ];

    for (const pos of coords) {
      const screen = worldToScreen(pos.x, pos.y, cam, 1024, 768);
      const back = screenToWorld(screen.x, screen.y, cam, 1024, 768);
      expect(back).toEqual(pos);
    }
  });

  it('prunes expired floating texts and projectiles cleanly', () => {
    const vfx = new VfxManager();
    vfx.spawnFloatingText({ x: 2, y: 2 }, '-12', '#ef4444', 1000, 500);
    vfx.spawnProjectile({ x: 1, y: 1 }, { x: 4, y: 1 }, '#fbbf24', 1000, 200);
    vfx.triggerHitFlash('goblin-1', 1000, 150);

    expect(vfx.activeCount).toBe(2);
    expect(vfx.isUnitFlashing('goblin-1', 1100)).toBe(true);
    expect(vfx.isUnitFlashing('goblin-1', 1200)).toBe(false);

    vfx.prune(1250);
    expect(vfx.activeCount).toBe(1); // projectile expired, floating text active

    vfx.prune(1600);
    expect(vfx.activeCount).toBe(0);
  });
});
