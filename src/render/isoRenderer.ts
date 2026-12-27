import type { CombatUnit, DungeonObject, GridPos, MapState, Tile } from '../core/types';
import { AssetStore, configurePixelCanvas, drawPixelUnitSprite, type SpriteKey } from './assets';
import type { TacticalOverlayState } from './overlays';
import { drawTacticalOverlays } from './overlays';
import type { VfxManager } from './vfx';

/** Logical isometric diamond tile size at zoom = 1. */
export const ISO_TILE_WIDTH = 64;
export const ISO_TILE_HEIGHT = 32;

export interface IsoCamera {
  /** World-space screen offset X (pixels before zoom). */
  x: number;
  /** World-space screen offset Y (pixels before zoom). */
  y: number;
  zoom: number;
}

export interface HudSafePadding {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

/** Projects grid coordinates `(gx, gy)` to screen pixel center of the isometric diamond. */
export function worldToScreen(
  gx: number,
  gy: number,
  camera: IsoCamera,
  viewportWidth: number,
  viewportHeight: number,
): ScreenPoint {
  const isoX = (gx - gy) * (ISO_TILE_WIDTH / 2);
  const isoY = (gx + gy) * (ISO_TILE_HEIGHT / 2);
  return {
    x: (isoX - camera.x) * camera.zoom + viewportWidth / 2,
    y: (isoY - camera.y) * camera.zoom + viewportHeight / 2,
  };
}

/** Unprojects screen pixel coordinates `(sx, sy)` back to integer grid coordinates `(x, y)`. */
export function screenToWorld(
  sx: number,
  sy: number,
  camera: IsoCamera,
  viewportWidth: number,
  viewportHeight: number,
): GridPos {
  const isoX = (sx - viewportWidth / 2) / camera.zoom + camera.x;
  const isoY = (sy - viewportHeight / 2) / camera.zoom + camera.y;
  const halfW = ISO_TILE_WIDTH / 2;
  const halfH = ISO_TILE_HEIGHT / 2;
  const gx = (isoX / halfW + isoY / halfH) / 2;
  const gy = (isoY / halfH - isoX / halfW) / 2;
  return {
    x: Math.floor(gx + 0.5),
    y: Math.floor(gy + 0.5),
  };
}

/** Computes a camera framing the entire isometric map cleanly inside HUD-safe padding. */
export function fitCameraToMap(
  mapWidth: number,
  mapHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  padding: HudSafePadding = { top: 72, bottom: 130, left: 20, right: 20 },
): IsoCamera {
  const usableW = Math.max(120, viewportWidth - padding.left - padding.right);
  const usableH = Math.max(120, viewportHeight - padding.top - padding.bottom);

  const worldPixelW = (mapWidth + mapHeight) * (ISO_TILE_WIDTH / 2);
  const worldPixelH = (mapWidth + mapHeight) * (ISO_TILE_HEIGHT / 2) + 48;

  const zoom = Math.max(0.5, Math.min(2.2, Math.min(usableW / worldPixelW, usableH / worldPixelH)));

  // Center of the isometric diamond in world iso-space
  const centerGx = (mapWidth - 1) / 2;
  const centerGy = (mapHeight - 1) / 2;
  const centerIsoX = (centerGx - centerGy) * (ISO_TILE_WIDTH / 2);
  const centerIsoY = (centerGx + centerGy) * (ISO_TILE_HEIGHT / 2);

  // Shift vertically so the map centers inside the HUD-safe rect rather than raw viewport
  const verticalBias = (padding.bottom - padding.top) / 2 / zoom;

  return {
    x: centerIsoX,
    y: centerIsoY + verticalBias,
    zoom,
  };
}

export function resolveUnitSpriteKey(unit: CombatUnit): SpriteKey {
  if (unit.faction === 'summon') return 'summon_wolf';
  if (unit.faction === 'npc') return 'npc_villager';
  if (unit.faction === 'enemy') {
    if (unit.role === 'snatcher') return 'enemy_snatcher';
    if (unit.role === 'ranged' || unit.role === 'caster') return 'enemy_ranged';
    if (unit.role === 'leader' || unit.role === 'boss') return 'enemy_leader';
    return 'enemy_brute';
  }
  return 'hero_human';
}

function drawIsoDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  fill: string,
  stroke?: string,
): void {
  const hw = (ISO_TILE_WIDTH / 2) * zoom;
  const hh = (ISO_TILE_HEIGHT / 2) * zoom;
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
    ctx.lineWidth = Math.max(1, zoom * 0.9);
    ctx.stroke();
  }
}

function drawIsoBlock(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  zoom: number,
  heightPx: number,
  topColor: string,
  leftColor: string,
  rightColor: string,
): void {
  const hw = (ISO_TILE_WIDTH / 2) * zoom;
  const hh = (ISO_TILE_HEIGHT / 2) * zoom;
  const h = heightPx * zoom;

  // Left face
  ctx.beginPath();
  ctx.moveTo(cx - hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx, cy + hh - h);
  ctx.lineTo(cx - hw, cy - h);
  ctx.closePath();
  ctx.fillStyle = leftColor;
  ctx.fill();

  // Right face
  ctx.beginPath();
  ctx.moveTo(cx + hw, cy);
  ctx.lineTo(cx, cy + hh);
  ctx.lineTo(cx, cy + hh - h);
  ctx.lineTo(cx + hw, cy - h);
  ctx.closePath();
  ctx.fillStyle = rightColor;
  ctx.fill();

  // Top face
  drawIsoDiamond(ctx, cx, cy - h, zoom, topColor, 'rgba(0,0,0,0.35)');
}

function getTileColors(tile: Tile): { fill: string; stroke: string } {
  const checker = (tile.x + tile.y) % 2 === 0;
  switch (tile.kind) {
    case 'miasma':
      return { fill: '#2c3d2f', stroke: '#4a6b4e' };
    case 'entrance':
      return { fill: '#2f455c', stroke: '#6294c4' };
    case 'stairs':
      return { fill: '#4c3e5e', stroke: '#9f82cc' };
    case 'escape':
      return { fill: '#572d2d', stroke: '#b85454' };
    case 'safe_zone':
      return { fill: '#2b4d3f', stroke: '#5cd19e' };
    default:
      return {
        fill: checker ? '#252c38' : '#212834',
        stroke: 'rgba(255,255,255,0.06)',
      };
  }
}

function drawDungeonObject(
  ctx: CanvasRenderingContext2D,
  obj: DungeonObject,
  cx: number,
  cy: number,
  zoom: number,
): void {
  if (obj.consumed || !obj.revealed) return;
  const s = Math.max(2, Math.round(zoom * 3));
  if (obj.kind === 'chest' || obj.kind === 'dropped_loot') {
    ctx.fillStyle = '#0b1018';
    ctx.fillRect(Math.round(cx - 4 * s), Math.round(cy - 3 * s), 8 * s, 5 * s);
    ctx.fillStyle = obj.kind === 'chest' ? '#c9973e' : '#6fe3a8';
    ctx.fillRect(Math.round(cx - 3 * s), Math.round(cy - 2 * s), 6 * s, 3 * s);
  } else if (obj.kind === 'shrine') {
    drawIsoBlock(ctx, cx, cy, zoom * 0.55, 22, '#78d5f5', '#3e84a8', '#2a6282');
  } else if (obj.kind === 'miasma_vent') {
    drawIsoDiamond(ctx, cx, cy, zoom * 0.5, '#59b86c', '#182b1d');
  } else if (obj.kind === 'trap') {
    drawIsoDiamond(ctx, cx, cy, zoom * 0.4, '#d9534f', '#3d1514');
  }
}

export interface IsoRenderParams {
  ctx: CanvasRenderingContext2D;
  viewportWidth: number;
  viewportHeight: number;
  map: MapState;
  units: readonly CombatUnit[];
  activeUnitId: string | null;
  camera: IsoCamera;
  assets: AssetStore;
  overlays: TacticalOverlayState;
  vfx?: VfxManager;
  nowMs: number;
}

/**
 * Depth-sorted Isometric 2.5D pixel-art renderer (T2.2).
 * Painter's algorithm sorted by `(x + y)` prevents z-fighting between walls, props, and units.
 */
export function renderIsoScene(params: IsoRenderParams): void {
  const { ctx, viewportWidth, viewportHeight, map, units, activeUnitId, camera, assets, nowMs } =
    params;
  configurePixelCanvas(ctx);

  ctx.save();
  ctx.fillStyle = '#0c1017';
  ctx.fillRect(0, 0, viewportWidth, viewportHeight);

  // Apply micro screen shake if active
  if (params.vfx) {
    const shake = params.vfx.getShakeOffset(nowMs);
    if (shake.x !== 0 || shake.y !== 0) {
      ctx.translate(shake.x, shake.y);
    }
  }

  // Pass 1: Ground floor diamonds
  for (let y = 0; y < map.height; y++) {
    const row = map.tiles[y];
    if (!row) continue;
    for (let x = 0; x < map.width; x++) {
      const tile = row[x];
      if (!tile) continue;
      if (tile.fog === 'unseen') continue;
      const pt = worldToScreen(x, y, camera, viewportWidth, viewportHeight);
      const colors = getTileColors(tile);
      drawIsoDiamond(ctx, pt.x, pt.y, camera.zoom, colors.fill, colors.stroke);
      if (tile.fog === 'explored') {
        drawIsoDiamond(ctx, pt.x, pt.y, camera.zoom, 'rgba(8, 11, 18, 0.55)');
      }
    }
  }

  // Pass 2: Tactical overlays (reachable AP/Burst diamonds, path, hover, LOS, Overwatch)
  drawTacticalOverlays(ctx, map, camera, viewportWidth, viewportHeight, params.overlays, nowMs);

  // Pass 3: Depth-sorted elevated geometry, objects, and units via painter's order (x + y)
  const unitsByTile = new Map<string, CombatUnit[]>();
  for (const unit of units) {
    if (unit.hp <= 0 && !unit.downed) continue;
    const key = `${unit.pos.x},${unit.pos.y}`;
    const list = unitsByTile.get(key) ?? [];
    list.push(unit);
    unitsByTile.set(key, list);
  }

  const objectsByTile = new Map<string, DungeonObject[]>();
  for (const obj of map.objects) {
    const key = `${obj.pos.x},${obj.pos.y}`;
    const list = objectsByTile.get(key) ?? [];
    list.push(obj);
    objectsByTile.set(key, list);
  }

  for (let diag = 0; diag <= map.width + map.height - 2; diag++) {
    for (let x = 0; x < map.width; x++) {
      const y = diag - x;
      if (y < 0 || y >= map.height) continue;
      const tile = map.tiles[y]?.[x];
      if (!tile || tile.fog === 'unseen') continue;

      const pt = worldToScreen(x, y, camera, viewportWidth, viewportHeight);

      if (tile.kind === 'wall') {
        drawIsoBlock(ctx, pt.x, pt.y, camera.zoom, 28, '#465163', '#2e3645', '#212834');
      } else if (tile.kind === 'full_cover') {
        drawIsoBlock(ctx, pt.x, pt.y, camera.zoom, 20, '#5d6675', '#3e4552', '#2d333d');
      } else if (tile.kind === 'half_cover') {
        drawIsoBlock(ctx, pt.x, pt.y, camera.zoom, 10, '#78634d', '#544434', '#3d3125');
      }

      const key = `${x},${y}`;
      const objs = objectsByTile.get(key);
      if (objs) {
        for (const obj of objs) {
          drawDungeonObject(ctx, obj, pt.x, pt.y, camera.zoom);
        }
      }

      // Only draw enemies on currently visible tiles (respecting Fog of War)
      const tileUnits = unitsByTile.get(key);
      if (tileUnits) {
        for (const unit of tileUnits) {
          if (unit.faction === 'enemy' && tile.fog !== 'visible') continue;

          const isActive = unit.id === activeUnitId;
          if (isActive) {
            drawIsoDiamond(
              ctx,
              pt.x,
              pt.y,
              camera.zoom * 0.85,
              'rgba(111, 227, 168, 0.25)',
              '#6fe3a8',
            );
          }

          const bob = isActive ? Math.sin(nowMs / 240) * 2 * camera.zoom : 0;
          const flash = params.vfx?.isUnitFlashing(unit.id, nowMs) ?? false;
          drawPixelUnitSprite(
            ctx,
            assets,
            resolveUnitSpriteKey(unit),
            pt.x,
            pt.y,
            camera.zoom * 2.1,
            {
              downed: unit.downed,
              bobOffsetPx: bob,
              flashWhite: flash,
            },
          );

          // Compact pixel HP bar above unit
          const barW = Math.round(28 * camera.zoom);
          const barH = Math.max(3, Math.round(4 * camera.zoom));
          const barX = Math.round(pt.x - barW / 2);
          const barY = Math.round(pt.y - 32 * camera.zoom);
          const hpRatio = Math.max(0, Math.min(1, unit.hp / Math.max(1, unit.maxHp)));

          ctx.fillStyle = '#0b1018';
          ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
          ctx.fillStyle =
            unit.faction === 'enemy'
              ? '#e05a5a'
              : unit.faction === 'npc'
                ? '#f0c75e'
                : unit.faction === 'summon'
                  ? '#7dd3fc'
                  : '#6fe3a8';
          ctx.fillRect(barX, barY, Math.round(barW * hpRatio), barH);
        }
      }
    }
  }

  // Pass 4: Projectiles & floating combat numbers
  if (params.vfx) {
    params.vfx.render(ctx, camera, viewportWidth, viewportHeight, nowMs);
  }

  ctx.restore();
}
