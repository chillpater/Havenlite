import type { ReachableTile } from '../core/grid';
import type { GridPos, MapState } from '../core/types';
import { BURST_AP_THRESHOLD } from '../core/types';
import { ISO_TILE_HEIGHT, ISO_TILE_WIDTH, worldToScreen, type IsoCamera } from './isoRenderer';

export interface FloatingTargetPreview {
  pos: GridPos;
  hitChance: number;
  minDamage: number;
  maxDamage: number;
}

export interface TacticalOverlayState {
  /** Reachable movement tiles keyed by `x,y`. */
  reachable: ReadonlyMap<string, ReachableTile>;
  /** AP already spent this turn (used to color-code normal vs. Burst movement). */
  apSpentThisTurn: number;
  /** Previewed A* path to hovered/selected tile. */
  previewPath: readonly GridPos[];
  /** Currently hovered tile (desktop) or pending confirm tile (mobile two-tap). */
  hoveredTile: GridPos | null;
  /** Pending two-tap / two-click confirmation tile. */
  pendingConfirmTile: GridPos | null;
  /** Tiles within active attack range. */
  attackRangeTiles: readonly GridPos[];
  /** Valid enemy tiles currently in range & LOS of the selected attack. */
  attackTargetTiles: readonly GridPos[];
  /** Tiles threatened by an armed Overwatch / Reaction stance. */
  overwatchTiles: readonly GridPos[];
  /** Minimal floating target numbers (Hit % and Damage range only). */
  targetPreview: FloatingTargetPreview | null;
}

export function createEmptyOverlayState(): TacticalOverlayState {
  return {
    reachable: new Map(),
    apSpentThisTurn: 0,
    previewPath: [],
    hoveredTile: null,
    pendingConfirmTile: null,
    attackRangeTiles: [],
    attackTargetTiles: [],
    overwatchTiles: [],
    targetPreview: null,
  };
}

function drawOverlayDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  fill: string,
  stroke?: string,
  inset = 0.92,
): void {
  const hw = (ISO_TILE_WIDTH / 2) * zoom * inset;
  const hh = (ISO_TILE_HEIGHT / 2) * zoom * inset;
  ctx.beginPath();
  ctx.moveTo(cx, cy - hh);
  ctx.lineTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx - hw, cy);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(1.2, zoom * 1.2);
    ctx.stroke();
  }
}

/**
 * Renders tactical grid overlays on top of the floor layer (T2.3):
 * - Normal AP vs. Burst AP movement diamonds
 * - Attack range & pulsing valid-target reticles
 * - Overwatch threat zones
 * - A* path preview & mobile two-tap confirmation highlight
 * - Subtle miasma haze pulse on visible miasma tiles
 */
export function drawTacticalOverlays(
  ctx: CanvasRenderingContext2D,
  map: MapState,
  camera: IsoCamera,
  viewportWidth: number,
  viewportHeight: number,
  state: TacticalOverlayState,
  nowMs: number,
): void {
  // 1. Reachable movement diamonds (blue-green = Normal AP, amber-red = Burst AP)
  for (const tile of state.reachable.values()) {
    const pt = worldToScreen(tile.pos.x, tile.pos.y, camera, viewportWidth, viewportHeight);
    const entersBurst = state.apSpentThisTurn + tile.apCost > BURST_AP_THRESHOLD;
    drawOverlayDiamond(
      ctx,
      pt.x,
      pt.y,
      camera.zoom,
      entersBurst ? 'rgba(245, 158, 11, 0.24)' : 'rgba(56, 189, 248, 0.22)',
      entersBurst ? 'rgba(251, 191, 36, 0.75)' : 'rgba(125, 211, 252, 0.65)',
    );
  }

  // 2. Attack range highlights (visible floor tiles in weapon/spell range & LOS)
  for (const pos of state.attackRangeTiles) {
    const tile = map.tiles[pos.y]?.[pos.x];
    if (!tile || tile.fog !== 'visible') continue;
    const pt = worldToScreen(pos.x, pos.y, camera, viewportWidth, viewportHeight);
    drawOverlayDiamond(
      ctx,
      pt.x,
      pt.y,
      camera.zoom,
      'rgba(239, 68, 68, 0.22)',
      'rgba(248, 113, 113, 0.72)',
    );
  }

  // 2b. Pulsing valid in-range target reticles
  const targetPulse = 0.34 + 0.16 * Math.sin(nowMs / 260);
  for (const pos of state.attackTargetTiles) {
    const tile = map.tiles[pos.y]?.[pos.x];
    if (!tile || tile.fog !== 'visible') continue;
    const pt = worldToScreen(pos.x, pos.y, camera, viewportWidth, viewportHeight);
    drawOverlayDiamond(
      ctx,
      pt.x,
      pt.y,
      camera.zoom,
      `rgba(239, 68, 68, ${targetPulse.toFixed(2)})`,
      '#fbbf24',
      0.95,
    );
  }

  // 3. Overwatch / Reaction threat tiles
  for (const pos of state.overwatchTiles) {
    const pt = worldToScreen(pos.x, pos.y, camera, viewportWidth, viewportHeight);
    drawOverlayDiamond(
      ctx,
      pt.x,
      pt.y,
      camera.zoom,
      'rgba(192, 132, 252, 0.18)',
      'rgba(216, 180, 254, 0.7)',
      0.84,
    );
  }

  // 4. Miasma atmospheric pulse on visible miasma tiles
  const pulse = 0.14 + 0.08 * Math.sin(nowMs / 480);
  for (let y = 0; y < map.height; y++) {
    const row = map.tiles[y];
    if (!row) continue;
    for (let x = 0; x < map.width; x++) {
      const tile = row[x];
      if (!tile || tile.fog !== 'visible') continue;
      if (tile.kind === 'miasma' || tile.miasmaIntensity > 0) {
        const pt = worldToScreen(x, y, camera, viewportWidth, viewportHeight);
        drawOverlayDiamond(
          ctx,
          pt.x,
          pt.y,
          camera.zoom,
          `rgba(110, 231, 120, ${pulse.toFixed(2)})`,
        );
      }
    }
  }

  // 5. A* path preview line
  if (state.previewPath.length > 0) {
    ctx.save();
    ctx.beginPath();
    state.previewPath.forEach((step, idx) => {
      const pt = worldToScreen(step.x, step.y, camera, viewportWidth, viewportHeight);
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.strokeStyle = '#6fe3a8';
    ctx.lineWidth = Math.max(2, camera.zoom * 2.5);
    ctx.setLineDash([6 * camera.zoom, 4 * camera.zoom]);
    ctx.stroke();
    ctx.restore();
  }

  // 6. Hovered tile & two-tap / two-click pending confirmation ring
  if (state.hoveredTile) {
    const pt = worldToScreen(
      state.hoveredTile.x,
      state.hoveredTile.y,
      camera,
      viewportWidth,
      viewportHeight,
    );
    drawOverlayDiamond(ctx, pt.x, pt.y, camera.zoom, 'rgba(255,255,255,0.12)', '#e8eef7', 0.96);
  }

  if (state.pendingConfirmTile) {
    const pt = worldToScreen(
      state.pendingConfirmTile.x,
      state.pendingConfirmTile.y,
      camera,
      viewportWidth,
      viewportHeight,
    );
    drawOverlayDiamond(ctx, pt.x, pt.y, camera.zoom, 'rgba(111, 227, 168, 0.28)', '#6fe3a8', 0.98);
  }
}

/**
 * Draws minimal floating target preview numbers (Hit % and Damage range only)
 * above the hovered/locked target after units are drawn so text is never occluded.
 */
export function drawFloatingTargetPreview(
  ctx: CanvasRenderingContext2D,
  camera: IsoCamera,
  viewportWidth: number,
  viewportHeight: number,
  preview: FloatingTargetPreview | null,
): void {
  if (!preview) return;
  const pt = worldToScreen(preview.pos.x, preview.pos.y, camera, viewportWidth, viewportHeight);
  const label = `${preview.hitChance}% · ${preview.minDamage}–${preview.maxDamage}`;

  ctx.save();
  const fontSize = Math.max(11, Math.round(12 * camera.zoom));
  ctx.font = `bold ${fontSize}px monospace`;
  const textW = ctx.measureText(label).width;
  const padX = 7;
  const boxW = textW + padX * 2;
  const boxH = fontSize + 8;
  const bx = Math.round(pt.x - boxW / 2);
  const by = Math.round(pt.y - 52 * camera.zoom - boxH / 2);

  ctx.fillStyle = 'rgba(12, 16, 23, 0.92)';
  ctx.fillRect(bx, by, boxW, boxH);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(bx, by, boxW, boxH);

  ctx.fillStyle = '#fde68a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, Math.round(pt.x), Math.round(by + boxH / 2));
  ctx.restore();
}
