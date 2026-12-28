/**
 * Pixel-art asset manifest, sprite loader, and crisp nearest-neighbor helpers (T2.1).
 * Falls back cleanly to procedural pixel-art tiles/sprites when external PNGs are absent.
 */

export type SpriteKey =
  | 'hero_human'
  | 'hero_dwarf'
  | 'hero_elf'
  | 'summon_wolf'
  | 'enemy_snatcher'
  | 'enemy_ranged'
  | 'enemy_brute'
  | 'enemy_leader'
  | 'npc_villager';

export interface SpriteAssetEntry {
  key: SpriteKey;
  url: string;
  frameWidth: number;
  frameHeight: number;
}

export const SPRITE_MANIFEST: readonly SpriteAssetEntry[] = [
  { key: 'hero_human', url: 'assets/sprites/hero_human.png', frameWidth: 16, frameHeight: 24 },
  { key: 'hero_dwarf', url: 'assets/sprites/hero_dwarf.png', frameWidth: 16, frameHeight: 24 },
  { key: 'hero_elf', url: 'assets/sprites/hero_elf.png', frameWidth: 16, frameHeight: 24 },
  { key: 'summon_wolf', url: 'assets/sprites/summon_wolf.png', frameWidth: 16, frameHeight: 16 },
  {
    key: 'enemy_snatcher',
    url: 'assets/sprites/enemy_snatcher.png',
    frameWidth: 16,
    frameHeight: 20,
  },
  { key: 'enemy_ranged', url: 'assets/sprites/enemy_ranged.png', frameWidth: 16, frameHeight: 20 },
  { key: 'enemy_brute', url: 'assets/sprites/enemy_brute.png', frameWidth: 20, frameHeight: 24 },
  { key: 'enemy_leader', url: 'assets/sprites/enemy_leader.png', frameWidth: 20, frameHeight: 26 },
  { key: 'npc_villager', url: 'assets/sprites/npc_villager.png', frameWidth: 16, frameHeight: 22 },
];

export interface PixelPalette {
  body: string;
  accent: string;
  outline: string;
  skin: string;
}

export const PLACEHOLDER_PALETTES: Readonly<Record<SpriteKey, PixelPalette>> = {
  hero_human: { body: '#3c6ea8', accent: '#6fe3a8', outline: '#0b1018', skin: '#e8bf96' },
  hero_dwarf: { body: '#9a5a32', accent: '#e5b84b', outline: '#0b1018', skin: '#e4b388' },
  hero_elf: { body: '#2f7a56', accent: '#9df0c6', outline: '#0b1018', skin: '#f0d2b4' },
  summon_wolf: { body: '#8fa2b8', accent: '#d8e7f8', outline: '#0b1018', skin: '#677a90' },
  enemy_snatcher: { body: '#5c8a3c', accent: '#c94c4c', outline: '#0b1018', skin: '#7cb352' },
  enemy_ranged: { body: '#4b7333', accent: '#d6a44b', outline: '#0b1018', skin: '#74a84c' },
  enemy_brute: { body: '#7c3c3c', accent: '#e07a5f', outline: '#0b1018', skin: '#668f43' },
  enemy_leader: { body: '#66337a', accent: '#f2c14e', outline: '#0b1018', skin: '#86b562' },
  npc_villager: { body: '#8a7a63', accent: '#e0d3b8', outline: '#0b1018', skin: '#ecc6a0' },
};

export function configurePixelCanvas(ctx: CanvasRenderingContext2D): void {
  ctx.imageSmoothingEnabled = false;
}

export class AssetStore {
  private readonly images = new Map<SpriteKey, HTMLImageElement>();

  /** Preloads external PNG sheets; silently falls back to procedural pixel sprites if missing. */
  async preloadAll(): Promise<void> {
    if (typeof Image === 'undefined') return;

    await Promise.all(
      SPRITE_MANIFEST.map(
        (entry) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            img.onload = () => {
              this.images.set(entry.key, img);
              resolve();
            };
            img.onerror = () => {
              // Expected until final pixel-art PNGs are added in T7.4.
              resolve();
            };
            img.src = entry.url;
          }),
      ),
    );
  }

  getImage(key: SpriteKey): HTMLImageElement | undefined {
    return this.images.get(key);
  }
}

/**
 * Draws a crisp nearest-neighbor pixel-art unit sprite (or procedural pixel fallback)
 * anchored at the bottom-center `(cx, cy)` of an isometric tile.
 */
export function drawPixelUnitSprite(
  ctx: CanvasRenderingContext2D,
  assets: AssetStore,
  key: SpriteKey,
  cx: number,
  cy: number,
  scale: number,
  options?: { downed?: boolean; bobOffsetPx?: number; flashWhite?: boolean },
): void {
  configurePixelCanvas(ctx);
  const px = Math.max(1, Math.round(scale));
  const bob = Math.round(options?.bobOffsetPx ?? 0);
  const baseX = Math.round(cx);
  const baseY = Math.round(cy + bob);

  const img = assets.getImage(key);
  if (img) {
    const spriteScale = Math.max(1, Math.round(scale));
    const w = img.width * spriteScale;
    const h = img.height * spriteScale;
    ctx.save();
    if (options?.flashWhite) {
      ctx.filter = 'brightness(2.5)';
    }
    if (options?.downed) {
      ctx.translate(baseX, baseY - Math.round(w * 0.25));
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(img, Math.round(-w / 2), Math.round(-h / 2), w, h);
    } else {
      ctx.drawImage(img, Math.round(baseX - w / 2), Math.round(baseY - h + 4 * spriteScale), w, h);
    }
    ctx.restore();
    return;
  }

  // Crisp procedural pixel-art fallback sprite (8x12 logical pixels)
  const pal = PLACEHOLDER_PALETTES[key];
  const bodyColor = options?.flashWhite ? '#ffffff' : pal.body;
  const accentColor = options?.flashWhite ? '#ffffff' : pal.accent;
  const skinColor = options?.flashWhite ? '#ffffff' : pal.skin;

  if (options?.downed) {
    // Lying prone on tile
    ctx.fillStyle = pal.outline;
    ctx.fillRect(baseX - 6 * px, baseY - 4 * px, 12 * px, 5 * px);
    ctx.fillStyle = bodyColor;
    ctx.fillRect(baseX - 5 * px, baseY - 3 * px, 7 * px, 3 * px);
    ctx.fillStyle = skinColor;
    ctx.fillRect(baseX + 2 * px, baseY - 3 * px, 3 * px, 3 * px);
    return;
  }

  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(baseX - 4 * px, baseY - px, 8 * px, 2 * px);

  // Outline silhouette
  ctx.fillStyle = pal.outline;
  ctx.fillRect(baseX - 4 * px, baseY - 11 * px, 8 * px, 10 * px);

  // Legs
  ctx.fillStyle = '#242b38';
  ctx.fillRect(baseX - 3 * px, baseY - 4 * px, 2 * px, 3 * px);
  ctx.fillRect(baseX + 1 * px, baseY - 4 * px, 2 * px, 3 * px);

  // Torso
  ctx.fillStyle = bodyColor;
  ctx.fillRect(baseX - 3 * px, baseY - 8 * px, 6 * px, 4 * px);

  // Accent sash / weapon glint
  ctx.fillStyle = accentColor;
  ctx.fillRect(baseX - 3 * px, baseY - 6 * px, 6 * px, px);

  // Head
  ctx.fillStyle = skinColor;
  ctx.fillRect(baseX - 2 * px, baseY - 10 * px, 4 * px, 2 * px);
}
