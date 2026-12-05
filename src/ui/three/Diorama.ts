import * as THREE from 'three';
import { distanceKm } from '../../core/geo';
import type { City } from '../../core/types';
import type { World } from '../useWorld';
import { PALETTE, prefersReducedMotion, seededRandom } from './world';

/** Half-width of the scene in world units, whatever the real size of the region. */
const HALF_U = 12;
const TOP = 0.28; // height of the land slab
const KM_PER_DEG_LAT = 110.57;
const KM_PER_DEG_LON = 111.32;

type Vec2 = [number, number];

interface Leg {
  lat0: number;
  lon0: number;
  /** World units per km. */
  scale: number;
  /** Half-size of the region in km. */
  halfKm: number;
  /** Vertical units per metre of elevation. */
  vScale: number;
  /** Reached and target positions (x, z) used to flatten the relief. */
  flats: Vec2[];
  group: THREE.Group;
  heightAt: (x: number, z: number) => number;
  isLand: (x: number, z: number) => boolean;
}

const smoothstep = (e0: number, e1: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** Sutherland–Hodgman clip of a ring to an axis-aligned box [x0, z0, x1, z1]. */
function clipRing(ring: Vec2[], b: [number, number, number, number]): Vec2[] {
  const edges: [(p: Vec2) => boolean, (a: Vec2, c: Vec2) => Vec2][] = [
    [(p) => p[0] >= b[0], (a, c) => [b[0], a[1] + ((b[0] - a[0]) / (c[0] - a[0])) * (c[1] - a[1])]],
    [(p) => p[0] <= b[2], (a, c) => [b[2], a[1] + ((b[2] - a[0]) / (c[0] - a[0])) * (c[1] - a[1])]],
    [(p) => p[1] >= b[1], (a, c) => [a[0] + ((b[1] - a[1]) / (c[1] - a[1])) * (c[0] - a[0]), b[1]]],
    [(p) => p[1] <= b[3], (a, c) => [a[0] + ((b[3] - a[1]) / (c[1] - a[1])) * (c[0] - a[0]), b[3]]],
  ];
  let out = ring;
  for (const [inside, cut] of edges) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const cur = input[i]!;
      const prev = input[(i + input.length - 1) % input.length]!;
      if (inside(cur)) {
        if (!inside(prev)) out.push(cut(prev, cur));
        out.push(cur);
      } else if (inside(prev)) out.push(cut(prev, cur));
    }
    if (out.length === 0) break;
  }
  return out;
}

const disposeTree = (o: THREE.Object3D) =>
  o.traverse((c) => {
    if (c instanceof THREE.Mesh || c instanceof THREE.InstancedMesh) {
      c.geometry.dispose();
      (Array.isArray(c.material) ? c.material : [c.material]).forEach((m: THREE.Material) => m.dispose());
    }
  });

export interface LegInput {
  route: City[];
  target: City;
  frameRadiusKm: number;
}

/**
 * Low-poly diorama around the player's current city. Implements the readability rules of the charter:
 * relief flattened around cities, only reached cities shown, sparse decor kept away from game elements,
 * game elements drawn on top, camera following the player.
 */
export class Diorama {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.1, 400);
  private sun = new THREE.DirectionalLight('#FFF8EC', 1.1);
  private leg: Leg | null = null;
  private legKey = '';
  private input: LegInput | null = null;
  private ring: THREE.Mesh;
  private disc: THREE.Mesh;
  private radiusKm = 0;
  private hints: City[] = [];
  private hintKey = '';
  private hintGroup = new THREE.Group();
  private raf = 0;
  private ro: ResizeObserver;
  private labels = new Map<string, HTMLDivElement>();
  private camFrom: THREE.Vector3 | null = null;
  private camAnimStart = 0;
  private readonly still = prefersReducedMotion();

  constructor(
    private host: HTMLElement,
    private labelLayer: HTMLElement,
    private world: World,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.domElement.style.display = 'block';
    host.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(PALETTE.ocean);
    this.scene.add(new THREE.HemisphereLight('#FFFFFF', '#D6ECF5', 2.1));
    this.sun.position.set(-8, 14, 6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 70 });
    this.sun.shadow.bias = -0.0006;
    this.scene.add(this.sun, this.sun.target);

    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400),
      new THREE.MeshStandardMaterial({ color: PALETTE.ocean, roughness: 0.6 }),
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -0.02;
    sea.receiveShadow = true;
    this.scene.add(sea);

    // Range circle: flat overlay that ignores depth so relief never hides it (rule 4).
    this.disc = new THREE.Mesh(
      new THREE.CircleGeometry(1, 96),
      new THREE.MeshBasicMaterial({
        color: PALETTE.jump,
        transparent: true,
        opacity: 0.12,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.disc.rotation.x = -Math.PI / 2;
    this.disc.renderOrder = 9;
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.97, 1, 96),
      new THREE.MeshBasicMaterial({ color: PALETTE.jump, depthTest: false, transparent: true, side: THREE.DoubleSide }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.renderOrder = 10;
    this.scene.add(this.disc, this.ring, this.hintGroup);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
    this.loop();
  }

  setLeg(input: LegInput) {
    this.input = input;
    const current = input.route[input.route.length - 1];
    if (!current) return;
    const key = `${input.route.map((c) => c.id).join(',')}>${input.target.id}`;
    if (key === this.legKey) return;
    this.legKey = key;

    const hadLeg = this.leg !== null;
    if (this.leg) {
      this.scene.remove(this.leg.group);
      disposeTree(this.leg.group);
    }
    this.leg = this.buildLeg(input.route, input.target, input.frameRadiusKm);
    this.scene.add(this.leg.group);
    // Glide the camera from the previous city to the new one.
    let previousLook: THREE.Vector3 | null = null;
    const prev = hadLeg ? input.route[input.route.length - 2] : undefined;
    if (prev) {
      const [x, z] = this.project(prev.lat, prev.lon);
      previousLook = new THREE.Vector3(x, 0, z);
    }
    this.camFrom = previousLook && !this.still ? previousLook : null;
    this.camAnimStart = performance.now();
    this.syncLabels();
    this.hintKey = '';
    this.setHints(this.hints);
  }

  setRadius(km: number) {
    this.radiusKm = km;
  }

  /** Radar joker: small unnamed markers drawn over the relief, like the circle (rule 4). */
  setHints(cities: City[]) {
    this.hints = cities;
    const key = `${this.legKey}|${cities.map((c) => c.id).join(',')}`;
    if (key === this.hintKey || !this.leg) return;
    this.hintKey = key;
    disposeTree(this.hintGroup);
    this.hintGroup.clear();
    if (cities.length === 0) return;
    const leg = this.leg;
    const layer = (radius: number, color: string, order: number) => {
      const mesh = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(radius, radius, 0.04, 10),
        new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true }),
        cities.length,
      );
      mesh.renderOrder = order;
      const m = new THREE.Matrix4();
      cities.forEach((c, i) => {
        const [x, z] = this.project(c.lat, c.lon, leg);
        m.makeTranslation(x, Math.max(TOP, leg.heightAt(x, z)) + 0.06, z);
        mesh.setMatrixAt(i, m);
      });
      this.hintGroup.add(mesh);
    };
    layer(0.18, PALETTE.jump, 11);
    layer(0.1, '#FFF8EC', 12);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    if (this.leg) disposeTree(this.leg.group);
    disposeTree(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labelLayer.replaceChildren();
  }

  // ---------------------------------------------------------------- geometry

  private project(lat: number, lon: number, leg = this.leg): Vec2 {
    if (!leg) return [0, 0];
    const dLon = ((lon - leg.lon0 + 540) % 360) - 180;
    const x = dLon * KM_PER_DEG_LON * Math.cos((leg.lat0 * Math.PI) / 180);
    const z = -(lat - leg.lat0) * KM_PER_DEG_LAT;
    return [x * leg.scale, z * leg.scale];
  }

  private unproject(x: number, z: number, leg: Pick<Leg, 'lat0' | 'lon0' | 'scale'>): Vec2 {
    const lat = leg.lat0 - z / leg.scale / KM_PER_DEG_LAT;
    const lon = leg.lon0 + x / leg.scale / (KM_PER_DEG_LON * Math.cos((leg.lat0 * Math.PI) / 180));
    return [lat, ((lon + 540) % 360) - 180];
  }

  private buildLeg(route: City[], target: City, frameRadiusKm: number): Leg {
    const current = route[route.length - 1]!;
    const halfKm = frameRadiusKm * 1.25;
    const scale = HALF_U / halfKm;
    const base = { lat0: current.lat, lon0: current.lon, scale };
    const vScale = Math.min(0.8, Math.max(0.25, 220 / halfKm)) / 1000;
    const group = new THREE.Group();
    const rnd = seededRandom(current.id + 7);
    const proj = (lat: number, lon: number) => this.project(lat, lon, { ...base } as Leg);
    const bbox: [number, number, number, number] = [-HALF_U * 2, -HALF_U * 2, HALF_U * 2, HALF_U * 2];
    const ext = bbox[2];

    // Land slab from Natural Earth polygons, plus a local raster mask that matches it exactly.
    const MASK = 768;
    const canvas = document.createElement('canvas');
    canvas.width = MASK;
    canvas.height = MASK;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, MASK, MASK);
    ctx.fillStyle = '#fff';
    const toPx = ([x, z]: Vec2): Vec2 => [((x + ext) / (2 * ext)) * MASK, ((z + ext) / (2 * ext)) * MASK];
    const matTop = new THREE.MeshStandardMaterial({ color: PALETTE.meadow, flatShading: true, roughness: 0.9 });
    const matSide = new THREE.MeshStandardMaterial({ color: PALETTE.cliff, flatShading: true, roughness: 1 });
    const latSpan = (ext / scale / KM_PER_DEG_LAT) * 1.2;
    for (const poly of this.world.mask.polygons) {
      const outer = poly[0];
      if (!outer) continue;
      // Quick reject on latitude before projecting.
      let near = false;
      for (const [, lat = 0] of outer) if (Math.abs(lat - current.lat) < latSpan) { near = true; break; }
      if (!near) continue;
      const ring = clipRing(outer.map(([lon = 0, lat = 0]) => proj(lat, lon)), bbox);
      if (ring.length < 3) continue;
      const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
      ctx.beginPath();
      const draw = (r: Vec2[]) =>
        r.forEach((p, i) => {
          const [px, py] = toPx(p);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
      draw(ring);
      ctx.closePath();
      for (const holeRing of poly.slice(1)) {
        const hole = clipRing(holeRing.map(([lon = 0, lat = 0]) => proj(lat, lon)), bbox);
        if (hole.length < 3) continue;
        shape.holes.push(new THREE.Path(hole.map(([x, z]) => new THREE.Vector2(x, -z))));
        draw(hole);
        ctx.closePath();
      }
      ctx.fill('evenodd');
      const g = new THREE.ExtrudeGeometry(shape, { depth: TOP + 0.25, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      g.translate(0, -0.25, 0);
      const m = new THREE.Mesh(g, [matTop, matSide]);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
    const maskData = ctx.getImageData(0, 0, MASK, MASK).data;
    const isLand = (x: number, z: number) => {
      const [px, py] = toPx([x, z]);
      if (px < 0 || py < 0 || px >= MASK || py >= MASK) return false;
      return (maskData[(Math.floor(py) * MASK + Math.floor(px)) * 4] ?? 0) > 128;
    };

    // Relief: real elevation, flattened around reached cities and the target (rule 1).
    const flats: Vec2[] = [...route, target].map((c) => proj(c.lat, c.lon));
    const rawMetresAt = (x: number, z: number) => {
      const [lat, lon] = this.unproject(x, z, base);
      return this.world.elevation.metres(lat, lon);
    };
    const flatten = (x: number, z: number, m: number) => {
      for (const [fx, fz] of flats) m *= 0.15 + 0.85 * smoothstep(0.25, 1.1, Math.hypot(x - fx, z - fz));
      return m;
    };
    const metresAt = (x: number, z: number) => flatten(x, z, rawMetresAt(x, z));
    const heightAt = (x: number, z: number) => TOP + (isLand(x, z) ? metresAt(x, z) * vScale : 0);

    const cell = (2 * ext) / 130;
    const n = Math.ceil((2 * ext) / cell);
    const hash = (i: number, j: number) => {
      const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
      return h - Math.floor(h);
    };
    const vertex = (i: number, j: number): Vec2 => [
      -ext + i * cell + (j % 2 ? cell / 2 : 0) + (hash(i * 3.1, j * 7.7) - 0.5) * cell * 0.5,
      -ext + j * cell + (hash(i * 5.3, j * 2.9) - 0.5) * cell * 0.5,
    ];
    const colour = (m: number) => {
      const c = new THREE.Color(
        m < 400 ? PALETTE.meadow : m < 1200 ? PALETTE.hills : m < 2400 ? PALETTE.rock : m < 3600 ? PALETTE.rockDark : PALETTE.snow,
      );
      return c.offsetHSL((rnd() - 0.5) * 0.02, 0, (rnd() - 0.5) * 0.05);
    };
    const pos: number[] = [];
    const col: number[] = [];
    // Raw elevation per vertex: colours follow the real relief, heights are flattened near cities.
    const rawCache = new Map<number, number>();
    const rawAtVertex = (i: number, j: number) => {
      const k = j * (n + 2) + i;
      let v = rawCache.get(k);
      if (v === undefined) {
        const [x, z] = vertex(i, j);
        v = rawMetresAt(x, z);
        rawCache.set(k, v);
      }
      return v;
    };
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const quads: [number, number][][] =
          j % 2
            ? [
                [[i, j], [i + 1, j + 1], [i, j + 1]],
                [[i, j], [i + 1, j], [i + 1, j + 1]],
              ]
            : [
                [[i, j], [i + 1, j], [i, j + 1]],
                [[i + 1, j], [i + 1, j + 1], [i, j + 1]],
              ];
        for (const tri of quads) {
          const pts = tri.map(([a, b]) => vertex(a, b));
          if (!pts.every(([x, z]) => isLand(x, z))) continue;
          const raw = tri.map(([a, b]) => rawAtVertex(a, b));
          const c = colour((raw[0]! + raw[1]! + raw[2]!) / 3);
          pts.forEach(([x, z], k) => {
            pos.push(x, TOP + 0.004 + flatten(x, z, raw[k]!) * vScale, z);
            col.push(c.r, c.g, c.b);
          });
        }
      }
    }
    if (pos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(
        g,
        new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, side: THREE.DoubleSide }),
      );
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }

    const leg: Leg = { ...base, halfKm, vScale, flats, group, heightAt, isLand };
    const routePts = route.map((c) => proj(c.lat, c.lon));
    const ringR = frameRadiusKm * scale;

    // Sparse trees, kept away from cities, the route and the circle (rule 3).
    const blocked = (x: number, z: number) => {
      for (const [fx, fz] of flats) if (Math.hypot(x - fx, z - fz) < 1.2) return true;
      for (let k = 0; k < routePts.length - 1; k++) {
        const [ax, az] = routePts[k]!;
        const [bx, bz] = routePts[k + 1]!;
        for (let t = 0; t <= 1; t += 0.1) if (Math.hypot(x - (ax + (bx - ax) * t), z - (az + (bz - az) * t)) < 0.6) return true;
      }
      return Math.abs(Math.hypot(x, z) - ringR) < 0.5;
    };
    const treeGeo = new THREE.ConeGeometry(0.15, 0.45, 5);
    treeGeo.translate(0, 0.2, 0);
    const trees: THREE.Matrix4[] = [];
    for (let k = 0; k < 400 && trees.length < 260; k++) {
      const x = (rnd() * 2 - 1) * ext;
      const z = (rnd() * 2 - 1) * ext;
      if (!isLand(x, z) || metresAt(x, z) > 1600 || blocked(x, z)) continue;
      const count = 3 + Math.floor(rnd() * 5);
      for (let t = 0; t < count; t++) {
        const tx = x + (rnd() - 0.5) * 0.7;
        const tz = z + (rnd() - 0.5) * 0.7;
        if (!isLand(tx, tz) || blocked(tx, tz)) continue;
        const s = 0.8 + rnd() * 0.4;
        trees.push(
          new THREE.Matrix4().compose(new THREE.Vector3(tx, heightAt(tx, tz), tz), new THREE.Quaternion(), new THREE.Vector3(s, s, s)),
        );
      }
    }
    if (trees.length) {
      const im = new THREE.InstancedMesh(treeGeo, new THREE.MeshStandardMaterial({ color: PALETTE.forest, flatShading: true }), trees.length);
      trees.forEach((m, i) => im.setMatrixAt(i, m));
      im.castShadow = true;
      group.add(im);
    } else treeGeo.dispose();

    // Towns only for reached cities (rule 2).
    const town = (c: City, count: number, size: number) => {
      const [x, z] = proj(c.lat, c.lon);
      if (Math.abs(x) > ext || Math.abs(z) > ext) return;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + rnd();
        const r = i ? 0.16 + rnd() * 0.08 : 0;
        const w = 0.14 * size;
        const h = (0.18 + rnd() * 0.25) * size;
        const bx = x + Math.cos(a) * r;
        const bz = z + Math.sin(a) * r;
        const y = heightAt(bx, bz);
        const b = new THREE.Mesh(
          new THREE.BoxGeometry(w, h, w),
          new THREE.MeshStandardMaterial({ color: PALETTE.buildings[(i + c.id) % PALETTE.buildings.length] ?? '#FFFFFF', flatShading: true }),
        );
        b.position.set(bx, y + h / 2, bz);
        b.castShadow = true;
        b.receiveShadow = true;
        const roof = new THREE.Mesh(
          new THREE.ConeGeometry(w * 0.75, w * 0.6, 4),
          new THREE.MeshStandardMaterial({ color: PALETTE.roof, flatShading: true }),
        );
        roof.rotation.y = Math.PI / 4;
        roof.position.set(bx, y + h + w * 0.3, bz);
        roof.castShadow = true;
        group.add(b, roof);
      }
    };
    route.forEach((c, i) => town(c, i === route.length - 1 ? 6 : 4, i === route.length - 1 ? 1.2 : 1));

    // Route arcs between reached cities.
    const arcMat = new THREE.MeshStandardMaterial({ color: PALETTE.jump, emissive: '#3A1C9A', emissiveIntensity: 0.35 });
    const at = (c: City, dy = 0) => {
      const [x, z] = proj(c.lat, c.lon);
      return new THREE.Vector3(x, heightAt(x, z) + dy, z);
    };
    for (let i = 0; i < route.length - 1; i++) {
      const a = at(route[i]!, 0.05);
      const b = at(route[i + 1]!, 0.05);
      const mid = a.clone().add(b).multiplyScalar(0.5);
      mid.y = Math.max(a.y, b.y) + a.distanceTo(b) * 0.4 + 0.3;
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 30, 0.08, 8), arcMat);
      tube.castShadow = true;
      group.add(tube);
    }

    // Current position pin.
    {
      const p = at(current);
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 6), new THREE.MeshStandardMaterial({ color: '#FFFFFF' }));
      stick.position.set(p.x, p.y + 0.7, p.z);
      stick.castShadow = true;
      const head = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.28, 1),
        new THREE.MeshStandardMaterial({ color: PALETTE.hot, flatShading: true, emissive: PALETTE.hot, emissiveIntensity: 0.25 }),
      );
      head.position.set(p.x, p.y + 1.4, p.z);
      head.castShadow = true;
      group.add(stick, head);
    }

    // Target flag, when it is inside the diorama.
    {
      const [x, z] = proj(target.lat, target.lon);
      if (Math.abs(x) < ext && Math.abs(z) < ext) {
        const p = at(target);
        const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.7, 6), new THREE.MeshStandardMaterial({ color: '#FFFFFF' }));
        stick.position.set(p.x, p.y + 0.85, p.z);
        const flag = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.42, 0.05), new THREE.MeshStandardMaterial({ color: PALETTE.sun, flatShading: true }));
        flag.position.set(p.x + 0.37, p.y + 1.47, p.z);
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.08, 8), new THREE.MeshStandardMaterial({ color: '#FFCC2E', flatShading: true }));
        plate.position.set(p.x, p.y + 0.04, p.z);
        [stick, flag, plate].forEach((m) => (m.castShadow = true));
        group.add(stick, flag, plate);
      }
    }

    // A few clouds at the edges.
    const cloudMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', flatShading: true });
    for (const [cx, cz] of [
      [-ext * 0.8, -ext * 0.3],
      [ext * 0.7, ext * 0.4],
    ] as const) {
      for (let i = 0; i < 4; i++) {
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6 * (0.55 + rnd() * 0.45), 0), cloudMat);
        b.position.set(cx + (i - 1.5) * 0.45, 3 + rnd() * 0.2, cz + (rnd() - 0.5) * 0.3);
        b.castShadow = true;
        group.add(b);
      }
    }
    return leg;
  }

  // ---------------------------------------------------------------- frame

  private resize() {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private cameraFor(look: THREE.Vector3, radiusU: number) {
    const pitch = (50 * Math.PI) / 180;
    const fit = (radiusU * 1.05) / Math.tan(((this.camera.fov / 2) * Math.PI) / 180);
    const dist = Math.max(8, this.camera.aspect < 1 ? fit / this.camera.aspect : fit);
    return new THREE.Vector3(look.x, Math.sin(pitch) * dist, look.z + Math.cos(pitch) * dist);
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const leg = this.leg;
    if (!leg || !this.input) return;
    const frameU = this.input.frameRadiusKm * leg.scale;
    const rU = Math.max(0.01, this.radiusKm * leg.scale);
    this.disc.scale.set(rU, rU, 1);
    this.ring.scale.set(rU, rU, 1);
    this.disc.position.set(0, TOP + 0.02, 0);
    this.ring.position.set(0, TOP + 0.02, 0);
    // The score card covers the top of the screen: look slightly north of the city.
    const look = new THREE.Vector3(0, 0, -frameU * 0.12);
    let t = 1;
    if (this.camFrom) {
      t = Math.min(1, (performance.now() - this.camAnimStart) / 700);
      t = t * t * (3 - 2 * t);
      if (t >= 1) this.camFrom = null;
    }
    const from = this.camFrom ? this.camFrom.clone().add(look) : look;
    const target = from.clone().lerp(look, t);
    this.camera.position.copy(this.cameraFor(target, frameU));
    this.camera.lookAt(target);
    this.sun.target.position.copy(target);
    this.sun.position.set(target.x - 8, 14, target.z + 6);
    this.renderer.render(this.scene, this.camera);
    this.updateLabels();
  };

  // ---------------------------------------------------------------- labels

  private syncLabels() {
    if (!this.input) return;
    const wanted = new Set([...this.input.route.map((c) => `c${c.id}`), 'target']);
    for (const [k, el] of this.labels) {
      if (!wanted.has(k)) {
        el.remove();
        this.labels.delete(k);
      }
    }
    const make = (k: string, text: string, strong: boolean) => {
      let el = this.labels.get(k);
      if (!el) {
        el = document.createElement('div');
        el.className = strong
          ? 'absolute whitespace-nowrap rounded-full border-2 border-ink bg-sun px-2 py-0.5 font-display text-sm font-bold text-ink shadow-hard-sm'
          : 'absolute whitespace-nowrap rounded-full border-2 border-ink bg-cream px-2 py-0.5 font-display text-xs font-semibold text-ink';
        this.labelLayer.appendChild(el);
        this.labels.set(k, el);
      }
      el.textContent = text;
    };
    this.input.route.forEach((c) => make(`c${c.id}`, c.name, false));
    make('target', this.input.target.name, true);
  }

  private updateLabels() {
    const leg = this.leg;
    const input = this.input;
    if (!leg || !input) return;
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    const toScreen = (x: number, y: number, z: number) => {
      const v = new THREE.Vector3(x, y, z).project(this.camera);
      return { sx: ((v.x + 1) / 2) * w, sy: ((1 - v.y) / 2) * h, behind: v.z > 1 };
    };
    const ext = HALF_U * 2;
    for (const c of input.route) {
      const el = this.labels.get(`c${c.id}`);
      if (!el) continue;
      const [x, z] = this.project(c.lat, c.lon);
      const isCurrent = c.id === input.route[input.route.length - 1]?.id;
      const p = toScreen(x, leg.heightAt(x, z) + (isCurrent ? 1.9 : 0.8), z);
      const visible = Math.abs(x) < ext && Math.abs(z) < ext && !p.behind;
      el.style.display = visible ? '' : 'none';
      el.style.transform = `translate(${p.sx}px, ${p.sy}px) translate(-50%, -100%)`;
    }
    const tel = this.labels.get('target');
    if (tel) {
      const t = input.target;
      const [x, z] = this.project(t.lat, t.lon);
      const inside = Math.abs(x) < ext && Math.abs(z) < ext;
      const p = inside ? toScreen(x, leg.heightAt(x, z) + 2, z) : null;
      const margin = 56;
      const onScreen = p && !p.behind && p.sx > margin && p.sx < w - margin && p.sy > 130 && p.sy < h - margin;
      const current = input.route[input.route.length - 1]!;
      const km = Math.round(distanceKm(current.lat, current.lon, t.lat, t.lon));
      if (onScreen && p) {
        tel.textContent = t.name;
        tel.style.transform = `translate(${p.sx}px, ${p.sy}px) translate(-50%, -100%)`;
      } else {
        // Off-screen target: pin a label to the screen edge in its direction.
        const bearing = Math.atan2(x, -z); // 0 = north (up), clockwise
        const cx = w / 2;
        const cy = (h + 130) / 2;
        const dx = Math.sin(bearing);
        const dy = -Math.cos(bearing);
        const k = Math.min(
          (w / 2 - margin) / Math.max(1e-6, Math.abs(dx)),
          ((h - 130) / 2 - margin / 2) / Math.max(1e-6, Math.abs(dy)),
        );
        const arrow = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'][Math.round(((bearing + 2 * Math.PI) % (2 * Math.PI)) / (Math.PI / 4)) % 8];
        tel.textContent = `${arrow} ${t.name} · ${km} km`;
        const halfW = tel.offsetWidth / 2 + 8;
        const lx = Math.min(w - halfW, Math.max(halfW, cx + dx * k));
        const ly = Math.min(h - 24, Math.max(130, cy + dy * k));
        tel.style.transform = `translate(${lx}px, ${ly}px) translate(-50%, -50%)`;
      }
    }
  }
}
