import {
  createEmptyMap,
  findPath,
  getTile,
  isTileWalkableKind,
  manhattanDistance,
  posKey,
  setTile,
} from './grid';
import { generateChestLoot } from './loot';
import type { SeededRng } from './rng';
import type { DungeonObject, GridPos, MapState } from './types';

interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
}

export interface GeneratedFloor {
  floor: number;
  map: MapState;
  entrancePos: GridPos;
  stairsPos: GridPos;
  heroSpawns: GridPos[];
  enemySpawns: GridPos[];
}

function carveRect(map: MapState, x0: number, y0: number, w: number, h: number): void {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      setTile(map, { x, y }, { kind: 'floor' });
    }
  }
}

function carveCorridor(map: MapState, a: GridPos, b: GridPos, rng: SeededRng): void {
  let cx = a.x;
  let cy = a.y;
  const horizFirst = rng.chance(0.5);

  if (horizFirst) {
    while (cx !== b.x) {
      setTile(map, { x: cx, y: cy }, { kind: 'floor' });
      cx += cx < b.x ? 1 : -1;
    }
    while (cy !== b.y) {
      setTile(map, { x: cx, y: cy }, { kind: 'floor' });
      cy += cy < b.y ? 1 : -1;
    }
  } else {
    while (cy !== b.y) {
      setTile(map, { x: cx, y: cy }, { kind: 'floor' });
      cy += cy < b.y ? 1 : -1;
    }
    while (cx !== b.x) {
      setTile(map, { x: cx, y: cy }, { kind: 'floor' });
      cx += cx < b.x ? 1 : -1;
    }
  }
  setTile(map, b, { kind: 'floor' });
}

/**
 * Fully procedural dungeon floor generator (T5.3).
 * Generates rooms, corridors, tactical cover, miasma pockets, chests, traps, shrines,
 * miasma vents, and guaranteed connected Entrance → Stairs layout.
 */
export function generateDungeonFloor(
  floor: number,
  rng: SeededRng,
  options?: { width?: number; height?: number; isBossFloor?: boolean },
): GeneratedFloor {
  const width = options?.width ?? (options?.isBossFloor ? 20 : 18);
  const height = options?.height ?? (options?.isBossFloor ? 16 : 14);

  const map = createEmptyMap(width, height);
  // Fill entire grid with walls before carving rooms & corridors
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      setTile(map, { x, y }, { kind: 'wall' });
    }
  }

  const rooms: Room[] = [];
  const targetRooms = options?.isBossFloor ? 5 : 6;
  const maxAttempts = 40;

  for (let attempt = 0; attempt < maxAttempts && rooms.length < targetRooms; attempt++) {
    const rw = rng.nextInt(4, 6);
    const rh = rng.nextInt(3, 5);
    const rx = rng.nextInt(1, width - rw - 2);
    const ry = rng.nextInt(1, height - rh - 2);

    const overlaps = rooms.some(
      (r) => rx <= r.x + r.w && rx + rw >= r.x && ry <= r.y + r.h && ry + rh >= r.y,
    );
    if (overlaps) continue;

    carveRect(map, rx, ry, rw, rh);
    rooms.push({
      x: rx,
      y: ry,
      w: rw,
      h: rh,
      cx: rx + Math.floor(rw / 2),
      cy: ry + Math.floor(rh / 2),
    });
  }

  // Fallback guarantee: ensure at least 2 distinct rooms exist
  if (rooms.length < 2) {
    carveRect(map, 2, 2, 4, 4);
    carveRect(map, width - 6, height - 6, 4, 4);
    rooms.push(
      { x: 2, y: 2, w: 4, h: 4, cx: 4, cy: 4 },
      { x: width - 6, y: height - 6, w: 4, h: 4, cx: width - 4, cy: height - 4 },
    );
  }

  // Connect rooms in sequence so the graph is 100% connected
  for (let i = 1; i < rooms.length; i++) {
    const prev = rooms[i - 1];
    const curr = rooms[i];
    if (prev && curr) {
      carveCorridor(map, { x: prev.cx, y: prev.cy }, { x: curr.cx, y: curr.cy }, rng);
    }
  }

  // Optional loop corridor for tactical flanking
  if (rooms.length >= 3) {
    const first = rooms[0];
    const last = rooms[rooms.length - 1];
    if (first && last) {
      carveCorridor(map, { x: first.cx, y: first.cy }, { x: last.cx, y: last.cy }, rng);
    }
  }

  const startRoom = rooms[0] as Room;
  let endRoom = rooms[rooms.length - 1] as Room;
  let bestDist = -1;
  for (const r of rooms.slice(1)) {
    const d = manhattanDistance({ x: startRoom.cx, y: startRoom.cy }, { x: r.cx, y: r.cy });
    if (d > bestDist) {
      bestDist = d;
      endRoom = r;
    }
  }

  const entrancePos: GridPos = { x: startRoom.cx, y: startRoom.cy };
  const stairsPos: GridPos = { x: endRoom.cx, y: endRoom.cy };
  setTile(map, entrancePos, { kind: 'entrance' });
  setTile(map, stairsPos, { kind: 'stairs' });

  // Reserve hero spawns inside startRoom
  const reserved = new Set<string>([posKey(entrancePos), posKey(stairsPos)]);
  const heroSpawns: GridPos[] = [];
  for (let y = startRoom.y; y < startRoom.y + startRoom.h; y++) {
    for (let x = startRoom.x; x < startRoom.x + startRoom.w; x++) {
      const p = { x, y };
      if (reserved.has(posKey(p))) continue;
      if (heroSpawns.length < 4) {
        heroSpawns.push(p);
        reserved.add(posKey(p));
      }
    }
  }

  // Place tactical cover inside interior room tiles, preserving Entrance -> Stairs connectivity
  for (const room of rooms) {
    if (room.w < 4 || room.h < 3) continue;
    const candidate: GridPos = {
      x: rng.nextInt(room.x + 1, room.x + room.w - 2),
      y: rng.nextInt(room.y + 1, room.y + room.h - 2),
    };
    if (reserved.has(posKey(candidate))) continue;

    const kind = rng.chance(0.65) ? 'half_cover' : 'full_cover';
    setTile(map, candidate, { kind });

    // Revert if this cover broke connectivity
    if (!findPath(map, entrancePos, stairsPos)) {
      setTile(map, candidate, { kind: 'floor' });
    } else {
      reserved.add(posKey(candidate));
    }
  }

  // Collect candidate walkable floor tiles outside the start room for hazards, objects, and enemies
  const interiorFloors: GridPos[] = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = { x, y };
      if (reserved.has(posKey(p))) continue;
      const tile = getTile(map, p);
      if (!tile || !isTileWalkableKind(tile.kind)) continue;
      if (manhattanDistance(p, entrancePos) <= 3) continue;
      interiorFloors.push(p);
    }
  }

  const shuffledFloors = rng.shuffle(interiorFloors);
  let cursor = 0;

  // Miasma pockets
  const miasmaCount = Math.min(3 + Math.floor(floor / 15), Math.floor(shuffledFloors.length / 8));
  for (let i = 0; i < miasmaCount && cursor < shuffledFloors.length; i++) {
    const pos = shuffledFloors[cursor++];
    if (pos) {
      setTile(map, pos, { kind: 'miasma', miasmaIntensity: floor >= 25 ? 2 : 1 });
    }
  }

  // Interactive objects: chests, traps, shrine, miasma vent
  const objects: DungeonObject[] = [];
  let objId = 1;
  const placeObject = (kind: DungeonObject['kind'], withLoot = false): void => {
    const pos = shuffledFloors[cursor++];
    if (!pos) return;
    reserved.add(posKey(pos));
    const obj: DungeonObject = {
      id: `f${floor}-obj-${objId++}`,
      kind,
      pos: { ...pos },
      consumed: false,
      revealed: false,
    };
    if (withLoot) {
      obj.loot = generateChestLoot(floor, rng);
    }
    objects.push(obj);
  };

  placeObject('chest', true);
  if (rng.chance(0.6)) placeObject('chest', true);
  placeObject('trap');
  if (floor >= 5) placeObject('trap');
  if (rng.chance(0.5)) placeObject('shrine');
  if (floor >= 10 && rng.chance(0.5)) placeObject('miasma_vent');

  map.objects = objects;

  // Remaining walkable tiles far from Entrance serve as enemy spawn candidates
  const enemySpawns = shuffledFloors.slice(cursor, cursor + 14);

  return {
    floor,
    map,
    entrancePos,
    stairsPos,
    heroSpawns,
    enemySpawns,
  };
}
