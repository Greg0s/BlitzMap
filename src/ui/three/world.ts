import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson';

/** Shared low-poly palette (pastel contrasté), see the brand charter. */
export const PALETTE = {
  ocean: '#8ED3F0',
  oceanDeep: '#7CC6E6',
  meadow: '#B8E69C',
  hills: '#9FDB8C',
  forest: '#5CC08E',
  rock: '#E6C4A6',
  rockDark: '#D4A98C',
  cliff: '#E0A27E',
  snow: '#FFFFFF',
  sand: '#F6DC9E',
  roof: '#F7A8BE',
  ink: '#211F36',
  jump: '#6E45E0',
  hot: '#FF4F8B',
  sun: '#FFD23F',
  mint: '#9FE3CC',
  cream: '#FFF8EC',
  buildings: ['#FFFFFF', '#FFC6DA', '#C9DDFF', '#FFE9A8', '#E6D6FF'],
};

type Ring = number[][];

function polygonsOf(land: FeatureCollection): Ring[][] {
  const out: Ring[][] = [];
  for (const f of land.features) {
    const g = f.geometry as Polygon | MultiPolygon;
    if (g.type === 'Polygon') out.push(g.coordinates);
    else if (g.type === 'MultiPolygon') out.push(...g.coordinates);
  }
  return out;
}

/** Equirectangular raster land mask (true = land), built once from the Natural Earth polygons. */
export class LandMask {
  readonly width: number;
  readonly height: number;
  private data: Uint8ClampedArray;
  readonly polygons: Ring[][];

  constructor(land: FeatureCollection, width = 4096, height = 2048) {
    this.width = width;
    this.height = height;
    this.polygons = polygonsOf(land);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas unavailable');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#fff';
    for (const poly of this.polygons) {
      for (const offset of [-360, 0, 360]) {
        ctx.beginPath();
        for (const ring of poly) {
          // Unwrap longitudes so rings crossing the antimeridian stay continuous.
          let prev: number | null = null;
          let acc = 0;
          ring.forEach(([lon = 0, lat = 0], i) => {
            if (prev !== null) {
              if (lon - prev > 180) acc -= 360;
              if (lon - prev < -180) acc += 360;
            }
            prev = lon;
            const x = ((lon + acc + offset + 180) / 360) * width;
            const y = ((90 - lat) / 180) * height;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.closePath();
        }
        ctx.fill('evenodd');
      }
    }
    this.data = ctx.getImageData(0, 0, width, height).data;
  }

  isLand(lat: number, lon: number): boolean {
    const x = (((Math.floor(((lon + 180) / 360) * this.width) % this.width) + this.width) % this.width);
    const y = Math.min(this.height - 1, Math.max(0, Math.floor(((90 - lat) / 180) * this.height)));
    return (this.data[(y * this.width + x) * 4] ?? 0) > 128;
  }
}

/** Elevation grid decoded from public/data/elevation.png (see scripts/build-elevation.ts). */
export class Elevation {
  private constructor(
    private readonly data: Uint8ClampedArray,
    private readonly width: number,
    private readonly height: number,
  ) {}

  static async load(url: string): Promise<Elevation> {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas unavailable');
    ctx.drawImage(img, 0, 0);
    return new Elevation(ctx.getImageData(0, 0, img.width, img.height).data, img.width, img.height);
  }

  private raw(x: number, y: number): number {
    const xi = ((x % this.width) + this.width) % this.width;
    const yi = Math.min(this.height - 1, Math.max(0, y));
    const v = this.data[(yi * this.width + xi) * 4] ?? 0;
    return v === 0 ? 0 : ((v - 1) / 254) ** 2 * 6400;
  }

  /** Elevation in metres (bilinear), 0 at sea. */
  metres(lat: number, lon: number): number {
    const fx = ((lon + 180) / 360) * this.width - 0.5;
    const fy = ((90 - lat) / 180) * this.height - 0.5;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const a = this.raw(x0, y0);
    const b = this.raw(x0 + 1, y0);
    const c = this.raw(x0, y0 + 1);
    const d = this.raw(x0 + 1, y0 + 1);
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  }
}

/** Small deterministic PRNG for decoration placement. */
export function seededRandom(seed: number): () => number {
  let s = seed % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
