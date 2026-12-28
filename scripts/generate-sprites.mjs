import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT_DIR = path.resolve('public/assets/sprites');
fs.mkdirSync(OUT_DIR, { recursive: true });

// Minimal dependency-free RGBA PNG encoder
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter None
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

function hexToRgba(hex) {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
    h.length === 8 ? parseInt(h.slice(6, 8), 16) : 255,
  ];
}

function renderSpriteFromGrid(width, height, rows, palette) {
  const rgba = Buffer.alloc(width * height * 4, 0);
  for (let y = 0; y < Math.min(height, rows.length); y++) {
    const row = rows[y];
    for (let x = 0; x < Math.min(width, row.length); x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      const color = palette[ch];
      if (!color) continue;
      const [r, g, b, a] = hexToRgba(color);
      const idx = (y * width + x) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = a;
    }
  }
  return encodePng(width, height, rgba);
}

const COMMON = {
  o: '#0b1018', // crisp dark outline
  s: '#00000055', // ground shadow
  w: '#e8eef7', // steel highlight
  i: '#8f9bb0', // iron
  d: '#4c566a', // dark iron
  b: '#6e4b30', // wood/leather
  l: '#9c6f46', // light leather
  e: '#0b1018', // eyes
};

const SPRITES = [
  {
    name: 'hero_human.png',
    w: 16,
    h: 24,
    palette: { ...COMMON, k: '#ecc6a0', t: '#3b6ea5', T: '#274c77', a: '#6fe3a8', h: '#5a3d2b' },
    rows: [
      '......oooo......',
      '.....ohhhho.....',
      '....ohhhhhho....',
      '....ohkkkkho....',
      '....okekkeo.....',
      '....okkkkko..w..',
      '.....ooooo..ow..',
      '....oaaaooo.ob..',
      '...oatttttaob...',
      '...otttttttob...',
      '...otTttTttb....',
      '...obbbbbbb.....',
      '...oTttttTob....',
      '....oTTTTTo.b...',
      '....oTToTTo.b...',
      '....oTToTTo.b...',
      '....obboobbo....',
      '....obboobbo....',
      '....oooo.ooo....',
      '....osssssso....',
      '...osssssssso...',
      '................',
      '................',
      '................',
    ],
  },
  {
    name: 'hero_dwarf.png',
    w: 16,
    h: 24,
    palette: { ...COMMON, k: '#e4b388', t: '#9a5a32', T: '#6b3b1e', a: '#e5b84b', r: '#c95f2b' },
    rows: [
      '................',
      '................',
      '....oo....oo....',
      '...owoiooiowo...',
      '....oiiiiiiio...',
      '....oikkkkiio...',
      '....okekkeoo....',
      '...orrrrrrrro...',
      '...orrrrrrrro...',
      '..ooaaattaaaood.',
      '..ottttrrtttodd.',
      '..ottttrrtttooo.',
      '..oTtttrrttTto..',
      '..obbbbbbbbbbo..',
      '...oTTToooTTTo..',
      '...oTTTo.oTTTo..',
      '...odddo.odddo..',
      '...ooooo.ooooo..',
      '...ossssssssso..',
      '..ossssssssssso.',
      '................',
      '................',
      '................',
      '................',
    ],
  },
  {
    name: 'hero_elf.png',
    w: 16,
    h: 24,
    palette: { ...COMMON, k: '#f0d2b4', t: '#2f7a56', T: '#1e523a', a: '#9df0c6', g: '#f2c14e' },
    rows: [
      '.....oooooo.....',
      '....otttttto....',
      '...ottttttto....',
      '..oktkkkkkktko..',
      '...ookekkeoo....',
      '....okkkkko...b.',
      '.....ooooo...bg.',
      '....oaaaooo..bg.',
      '...oatttttao.b..',
      '...otttttttob...',
      '...otTttTttog...',
      '...ogggggggo....',
      '...oTttttTto....',
      '....oTToTTo.....',
      '....oTToTTo.....',
      '....oTToTTo.....',
      '....obboobbo....',
      '....obboobbo....',
      '....oooo.ooo....',
      '....osssssso....',
      '...osssssssso...',
      '................',
      '................',
      '................',
    ],
  },
  {
    name: 'summon_wolf.png',
    w: 16,
    h: 16,
    palette: { ...COMMON, f: '#8fa2b8', F: '#5e738c', c: '#7dd3fc', a: '#d8e7f8' },
    rows: [
      '................',
      '..oo..oo........',
      '..ofoofo........',
      '.oofffffo.......',
      '.ofcffcfoo......',
      '..offfffaooo....',
      '...oofffaaafo...',
      '...offffffafoo..',
      '..oFfffffffFfo..',
      '..oFFooooFFoo...',
      '..oFo....oFo....',
      '..oFo....oFo....',
      '..ooo....ooo....',
      '..osssssssso....',
      '................',
      '................',
    ],
  },
  {
    name: 'enemy_snatcher.png',
    w: 16,
    h: 20,
    palette: { ...COMMON, g: '#7cb352', G: '#4f7a32', r: '#c94c4c', t: '#5c4a38' },
    rows: [
      '................',
      '................',
      '.oo..oooo..oo...',
      '..ooggggggoo....',
      '...ogeggego.....',
      '...oggggggo.....',
      '....orrrro......',
      '...orrrrrro..w..',
      '...otttttttoow..',
      '...otGttGttob...',
      '...obbbbbbbo....',
      '....otttto......',
      '....ottootto....',
      '....oggoggog....',
      '....ooo..ooo....',
      '...osssssssso...',
      '................',
      '................',
      '................',
      '................',
    ],
  },
  {
    name: 'enemy_ranged.png',
    w: 16,
    h: 20,
    palette: { ...COMMON, g: '#74a84c', G: '#496e2d', y: '#d6a44b', t: '#4b5538' },
    rows: [
      '................',
      '.....oooo.......',
      '.oo.otttto.oo...',
      '..ootggggtoo....',
      '...ogeggego.....',
      '...oggggggo.y...',
      '....oyyyyo..y...',
      '...otytttyo.b...',
      '...otttttttob...',
      '...otGttGtto....',
      '...obbbbbbbo....',
      '....otttto......',
      '....ottootto....',
      '....oggo.oggo...',
      '....ooo..ooo....',
      '...osssssssso...',
      '................',
      '................',
      '................',
      '................',
    ],
  },
  {
    name: 'enemy_brute.png',
    w: 20,
    h: 24,
    palette: { ...COMMON, g: '#668f43', G: '#426129', r: '#7c3c3c', a: '#e07a5f' },
    rows: [
      '....................',
      '......oooooooo......',
      '.....oggggggggo.....',
      '....ogggegggeggo....',
      '....ogggwggwgggo....',
      '.....ooggggggoo.....',
      '...ooiirrrrrriioo...',
      '..oiiirrrrrrrriiio..',
      '..oiirrrraarrrriio.w',
      '..orrrrrrrrrrrrrroow',
      '..orrrGrrrrrrGrrroow',
      '..obbbbbbbbbbbbbbo.b',
      '...oGGGGrrrrGGGGoo.b',
      '...oGGGGo..oGGGGo..b',
      '...oGGGGo..oGGGGo...',
      '...oddddo..oddddo...',
      '...oddddo..oddddo...',
      '...oooooo..oooooo...',
      '...osssssssssssso...',
      '..osssssssssssssso..',
      '....................',
      '....................',
      '....................',
      '....................',
    ],
  },
  {
    name: 'enemy_leader.png',
    w: 20,
    h: 26,
    palette: { ...COMMON, g: '#86b562', p: '#66337a', P: '#451f54', y: '#f2c14e', r: '#c94c4c' },
    rows: [
      '.......o..o..o......',
      '......oyyoyyoyo.....',
      '......oyyyyyyyo.....',
      '.....oogggggggoo....',
      '.....oggegggeggo....',
      '.....ogggggggggo..w.',
      '......oogggggoo..ow.',
      '....ooyyppppyyoo.ow.',
      '...oyppppppppppyo.b.',
      '...oppppppppppppo.b.',
      '...opPppyyyyppPpo.b.',
      '...opPppyyyyppPpo.b.',
      '...obbbbbbbbbbbbo.b.',
      '...opPppppppppPpo.b.',
      '....oPPpo..oPPpo..b.',
      '....oPPpo..oPPpo....',
      '....oPPpo..oPPpo....',
      '....odddo..odddo....',
      '....odddo..odddo....',
      '....ooooo..ooooo....',
      '...osssssssssssso...',
      '..osssssssssssssso..',
      '....................',
      '....................',
      '....................',
      '....................',
    ],
  },
  {
    name: 'npc_villager.png',
    w: 16,
    h: 22,
    palette: { ...COMMON, k: '#ecc6a0', t: '#8a7a63', T: '#635644', a: '#e0d3b8', y: '#d9b45b' },
    rows: [
      '....oooooooo....',
      '...oyyyyyyyyo...',
      '..oyyyyyyyyyyo..',
      '....okkkkkko....',
      '....okekkeo.....',
      '....okkkkko.....',
      '.....ooooo......',
      '....oaaaaao.....',
      '...oatttttao....',
      '...ottttttto....',
      '...otTtttTto....',
      '...oaaaaaaa.....',
      '...oTttttTto....',
      '....oTToTTo.....',
      '....oTToTTo.....',
      '....obboobbo....',
      '....oooo.ooo....',
      '....osssssso....',
      '...osssssssso...',
      '................',
      '................',
      '................',
    ],
  },
];

for (const s of SPRITES) {
  const buf = renderSpriteFromGrid(s.w, s.h, s.rows, s.palette);
  const outPath = path.join(OUT_DIR, s.name);
  fs.writeFileSync(outPath, buf);
  console.log(`Generated ${s.name} (${s.w}x${s.h}, ${buf.length} bytes)`);
}
