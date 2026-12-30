import { getUnitOccupiedTiles } from '../core/footprints';
import type { CombatUnit, DungeonObject, GridPos, MapState, Tile } from '../core/types';
import { AssetStore, configurePixelCanvas, drawPixelUnitSprite, type SpriteKey } from './assets';
import type { TacticalOverlayState } from './overlays';
import { drawFloatingTargetPreview, drawTacticalOverlays } from './overlays';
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

/** Centers the isometric camera on a specific grid tile while preserving zoom. */
export function panCameraToTile(gx: number, gy: number, zoom: number): IsoCamera {
  return {
    x: (gx - gy) * (ISO_TILE_WIDTH / 2),
    y: (gx + gy) * (ISO_TILE_HEIGHT / 2),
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
  /** Unaligned 3rd-party units that have aggroed (ring flips from amber to enemy red). */
  aggroedThirdPartyIds?: ReadonlySet<string>;
  nowMs: number;
}

function getAdjacentBestCover(map: MapState, pos: GridPos): 'none' | 'half' | 'full' {
  const dirs = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];
  let best: 'none' | 'half' | 'full' = 'none';
  for (const d of dirs) {
    const t = map.tiles[pos.y + d.y]?.[pos.x + d.x];
    if (!t) continue;
    if (t.kind === 'full_cover' || t.kind === 'wall') return 'full';
    if (t.kind === 'half_cover') best = 'half';
  }
  return best;
}

function getFactionRingStyle(
  unit: CombatUnit,
  aggroedThirdPartyIds?: ReadonlySet<string>,
): { fill: string; stroke: string; hpColor: string } {
  if (unit.faction === 'player' || unit.faction === 'summon') {
    return { fill: 'rgba(56, 189, 248, 0.16)', stroke: '#38bdf8', hpColor: '#38bdf8' };
  }
  if (unit.faction === 'npc') {
    return { fill: 'rgba(74, 222, 128, 0.16)', stroke: '#4ade80', hpColor: '#4ade80' };
  }
  if (unit.faction === 'unaligned' && !aggroedThirdPartyIds?.has(unit.id)) {
    return { fill: 'rgba(245, 158, 11, 0.18)', stroke: '#f59e0b', hpColor: '#f59e0b' };
  }
  // Hostile enemy or aggroed 3rd-party monster
  return { fill: 'rgba(239, 68, 68, 0.18)', stroke: '#ef4444', hpColor: '#ef4444' };
}

function getStatusGlyph(id: string): string {
  switch (id) {
    case 'burn':
      return '🔥';
    case 'poison':
    case 'miasma_sick':
      return '☠';
    case 'bleed':
      return '🩸';
    case 'chill':
    case 'webbed':
      return '❄';
    case 'guard':
      return '🛡';
    case 'smoke_evade':
      return '💨';
    default:
      return '✦';
  }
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

  // Pass 2b: Walkable corpse markers & multi-tile footprint ground rings
  for (const corpse of map.corpses ?? []) {
    const cTile = map.tiles[corpse.pos.y]?.[corpse.pos.x];
    if (!cTile || cTile.fog === 'unseen') continue;
    const pt = worldToScreen(corpse.pos.x, corpse.pos.y, camera, viewportWidth, viewportHeight);
    drawIsoDiamond(ctx, pt.x, pt.y, camera.zoom * 0.45, 'rgba(127, 29, 29, 0.55)', '#991b1b');
  }

  for (const unit of units) {
    if (unit.hp <= 0 && !unit.downed) continue;
    const occupied = getUnitOccupiedTiles(unit);
    if (occupied.length <= 1 && unit.footprint !== 'amorphous') continue;
    const ring = getFactionRingStyle(unit, params.aggroedThirdPartyIds);
    for (const occ of occupied) {
      const t = map.tiles[occ.y]?.[occ.x];
      if (
        !t ||
        ((unit.faction === 'enemy' || unit.faction === 'unaligned') && t.fog !== 'visible')
      ) {
        continue;
      }
      const pt = worldToScreen(occ.x, occ.y, camera, viewportWidth, viewportHeight);
      drawIsoDiamond(ctx, pt.x, pt.y, camera.zoom * 0.86, ring.fill, ring.stroke);
    }
  }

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

      // Only draw enemies/unaligned on currently visible tiles (respecting Fog of War)
      const tileUnits = unitsByTile.get(key);
      if (tileUnits) {
        for (const unit of tileUnits) {
          if (
            (unit.faction === 'enemy' || unit.faction === 'unaligned') &&
            tile.fog !== 'visible'
          ) {
            continue;
          }

          const isActive = unit.id === activeUnitId;
          const ring = getFactionRingStyle(unit, params.aggroedThirdPartyIds);

          // Faction-colored ground ring (3rd-party flips amber -> red on aggro)
          drawIsoDiamond(
            ctx,
            pt.x,
            pt.y,
            camera.zoom * (isActive ? 0.88 : 0.74),
            ring.fill,
            isActive ? '#e0f2fe' : ring.stroke,
          );

          const bob = isActive ? Math.sin(nowMs / 240) * 2 * camera.zoom : 0;
          const flash = params.vfx?.isUnitFlashing(unit.id, nowMs) ?? false;
          const spriteScale =
            unit.footprint === '4x4_circle'
              ? 3.4
              : unit.footprint === '3x3'
                ? 2.9
                : unit.footprint === '2x2'
                  ? 2.5
                  : 2.1;
          drawPixelUnitSprite(
            ctx,
            assets,
            resolveUnitSpriteKey(unit),
            pt.x,
            pt.y,
            camera.zoom * spriteScale,
            {
              downed: unit.downed,
              bobOffsetPx: bob,
              flashWhite: flash,
            },
          );

          // Amorphous Ooze renders per-square individual HP bars on every occupied cell
          if (unit.footprint === 'amorphous' && unit.oozeCells && unit.oozeCells.length > 0) {
            for (const cell of unit.oozeCells) {
              const cpt = worldToScreen(
                cell.pos.x,
                cell.pos.y,
                camera,
                viewportWidth,
                viewportHeight,
              );
              const cw = Math.round(22 * camera.zoom);
              const ch = Math.max(3, Math.round(4 * camera.zoom));
              const cx = Math.round(cpt.x - cw / 2);
              const cy = Math.round(cpt.y - 26 * camera.zoom);
              const ratio = Math.max(0, Math.min(1, cell.hp / Math.max(1, cell.maxHp)));
              ctx.fillStyle = '#0b1018';
              ctx.fillRect(cx - 1, cy - 1, cw + 2, ch + 2);
              ctx.fillStyle = ring.hpColor;
              ctx.fillRect(cx, cy, Math.round(cw * ratio), ch);
            }
            continue;
          }

          // Compact pixel HP bar above unit
          const barW = Math.round(28 * camera.zoom);
          const barH = Math.max(3, Math.round(4 * camera.zoom));
          const barX = Math.round(pt.x - barW / 2);
          const barY = Math.round(pt.y - 32 * camera.zoom);
          const hpRatio = Math.max(0, Math.min(1, unit.hp / Math.max(1, unit.maxHp)));

          ctx.fillStyle = '#0b1018';
          ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
          ctx.fillStyle = ring.hpColor;
          ctx.fillRect(barX, barY, Math.round(barW * hpRatio), barH);

          // Compact cover shield pip beside HP bar
          const cover = getAdjacentBestCover(map, unit.pos);
          if (cover !== 'none') {
            const pipSize = Math.max(4, Math.round(5 * camera.zoom));
            const pipX = barX - pipSize - 3;
            const pipY = barY - 1;
            ctx.fillStyle = '#0b1018';
            ctx.fillRect(pipX - 1, pipY - 1, pipSize + 2, pipSize + 2);
            ctx.fillStyle = cover === 'full' ? '#38bdf8' : '#94a3b8';
            ctx.fillRect(
              pipX,
              cover === 'full' ? pipY : pipY + Math.floor(pipSize / 2),
              pipSize,
              cover === 'full' ? pipSize : Math.ceil(pipSize / 2),
            );
          }

          // Compact overhead status & overwatch badges
          const glyphs = unit.statuses.slice(0, 3).map((s) => getStatusGlyph(s.id));
          if (unit.reaction) glyphs.push('👁');
          if (glyphs.length > 0) {
            ctx.font = `${Math.max(9, Math.round(10 * camera.zoom))}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillStyle = '#e8eef7';
            ctx.fillText(glyphs.join(''), Math.round(pt.x), Math.round(barY - 4));
          }
        }
      }
    }
  }

  // Pass 4: Minimal floating target preview (Hit % · Damage range) & combat VFX
  drawFloatingTargetPreview(
    ctx,
    camera,
    viewportWidth,
    viewportHeight,
    params.overlays.targetPreview,
  );
  if (params.vfx) {
    params.vfx.render(ctx, camera, viewportWidth, viewportHeight, nowMs);
  }

  ctx.restore();
}
