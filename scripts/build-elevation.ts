/**
 * Builds public/data/elevation.png: a 2048×1024 equirectangular grayscale elevation grid.
 * Source: Terrain Tiles on AWS Open Data (Terrarium encoding, zoom 4), see README for attribution.
 * Encoding: 0 = sea (elevation <= 0), 1..255 = sqrt(elevation / 6400 m) mapped to 1..255.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { PNG } from 'pngjs';

const ZOOM = 4;
const N = 2 ** ZOOM;
const OUT_W = 2048;
const OUT_H = 1024;
const MAX_M = 6400;
const URL = (x: number, y: number) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${ZOOM}/${x}/${y}.png`;

async function fetchTile(x: number, y: number): Promise<PNG> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(URL(x, y));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return PNG.sync.read(Buffer.from(await res.arrayBuffer()));
    } catch (e) {
      if (attempt === 3) throw e;
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  throw new Error('unreachable');
}

const tiles: PNG[][] = [];
for (let x = 0; x < N; x++) {
  tiles[x] = await Promise.all(Array.from({ length: N }, (_, y) => fetchTile(x, y)));
  process.stdout.write(`\rTiles ${(x + 1) * N}/${N * N}`);
}
process.stdout.write('\n');

/** Elevation in metres at a lat/lon, sampled from the Web Mercator tiles (nearest pixel). */
function elevation(lat: number, lon: number): number {
  const clamped = Math.max(-85.05, Math.min(85.05, lat));
  const fx = ((lon + 180) / 360) * N;
  const s = Math.sin((clamped * Math.PI) / 180);
  const fy = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N;
  const tx = Math.min(N - 1, Math.floor(fx));
  const ty = Math.min(N - 1, Math.max(0, Math.floor(fy)));
  const tile = tiles[tx]?.[ty];
  if (!tile) return 0;
  const px = Math.min(255, Math.floor((fx - tx) * 256));
  const py = Math.min(255, Math.max(0, Math.floor((fy - ty) * 256)));
  const i = (py * tile.width + px) * 4;
  return (tile.data[i]! * 256 + tile.data[i + 1]! + tile.data[i + 2]! / 256) - 32768;
}

const out = new PNG({ width: OUT_W, height: OUT_H, colorType: 0, inputColorType: 0, bitDepth: 8 });
const gray = Buffer.alloc(OUT_W * OUT_H);
for (let y = 0; y < OUT_H; y++) {
  const lat = 90 - ((y + 0.5) / OUT_H) * 180;
  for (let x = 0; x < OUT_W; x++) {
    const lon = ((x + 0.5) / OUT_W) * 360 - 180;
    const e = elevation(lat, lon);
    gray[y * OUT_W + x] = e <= 0 ? 0 : 1 + Math.round(Math.sqrt(Math.min(e, MAX_M) / MAX_M) * 254);
  }
}
const encoded = PNG.sync.write({ ...out, data: gray } as unknown as PNG, { colorType: 0, inputColorType: 0, bitDepth: 8 });
mkdirSync('public/data', { recursive: true });
writeFileSync('public/data/elevation.png', encoded);
console.log(`Wrote public/data/elevation.png (${encoded.length} bytes)`);
