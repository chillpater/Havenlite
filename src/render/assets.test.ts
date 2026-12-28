import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SPRITE_MANIFEST } from './assets';

describe('pixel-art sprite asset manifest verification (T7.4)', () => {
  it('verifies every manifest sprite PNG exists with exact declared pixel dimensions', () => {
    const pngSig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

    for (const entry of SPRITE_MANIFEST) {
      const fullPath = path.resolve('public', entry.url);
      expect(fs.existsSync(fullPath)).toBe(true);

      const buf = fs.readFileSync(fullPath);
      expect(buf.subarray(0, 8).equals(pngSig)).toBe(true);

      // PNG IHDR width is bytes 16..19, height is bytes 20..23 (big-endian uint32)
      const width = buf.readUInt32BE(16);
      const height = buf.readUInt32BE(20);
      expect(width).toBe(entry.frameWidth);
      expect(height).toBe(entry.frameHeight);
    }
  });
});
