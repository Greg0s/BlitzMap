import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { City } from '../../core/types';
import type { World } from '../useWorld';
import { PALETTE, prefersReducedMotion, seededRandom } from './world';

const R_SEA = 1;
const R_LAND = 1.035;

const toVec = (lat: number, lon: number, r: number) => {
  const la = (lat * Math.PI) / 180;
  const lo = (lon * Math.PI) / 180;
  return new THREE.Vector3(Math.cos(la) * Math.sin(lo) * r, Math.sin(la) * r, Math.cos(la) * Math.cos(lo) * r);
};

function landColor(lat: number, lon: number, metres: number, rnd: () => number): THREE.Color {
  const al = Math.abs(lat);
  if (lat < -60 || (al > 64 && lon > -75 && lon < -10) || metres > 3500) return new THREE.Color(PALETTE.snow);
  const desert =
    (lat > 14 && lat < 33 && lon > -17 && lon < 60) ||
    (lat > -32 && lat < -18 && lon > 115 && lon < 145) ||
    (lat > 30 && lat < 45 && lon > 55 && lon < 110);
  const base = new THREE.Color(
    metres > 1800 ? PALETTE.rock : desert ? PALETTE.sand : al > 55 ? '#94D69B' : metres > 600 ? PALETTE.hills : PALETTE.meadow,
  );
  return base.offsetHSL((rnd() - 0.5) * 0.02, (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.07);
}

function buildGlobe(world: World): THREE.Group {
  const rnd = seededRandom(11);
  const ico = new THREE.IcosahedronGeometry(1, 36);
  const pos = ico.attributes.position as THREE.BufferAttribute;
  const faces: { v: THREE.Vector3[]; lat: number; lon: number; land: boolean }[] = [];
  for (let i = 0; i < pos.count; i += 3) {
    const v = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, i + k));
    const m = v[0]!.clone().add(v[1]!).add(v[2]!).normalize();
    const lat = (Math.asin(m.y) * 180) / Math.PI;
    const lon = (Math.atan2(m.x, m.z) * 180) / Math.PI;
    faces.push({ v, lat, lon, land: world.mask.isLand(lat, lon) });
  }
  ico.dispose();
  const key = (a: THREE.Vector3, b: THREE.Vector3) =>
    [a, b].map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)}`).sort().join('|');
  const coastal = new Map<string, number>();
  for (const f of faces) {
    if (!f.land) continue;
    for (let k = 0; k < 3; k++) {
      const e = key(f.v[k]!, f.v[(k + 1) % 3]!);
      coastal.set(e, (coastal.get(e) ?? 0) + 1);
    }
  }

  const seaPos: number[] = [];
  const seaCol: number[] = [];
  const landPos: number[] = [];
  const landCol: number[] = [];
  const push = (p: number[], c: number[], vs: THREE.Vector3[], col: THREE.Color) => {
    for (const v of vs) {
      p.push(v.x, v.y, v.z);
      c.push(col.r, col.g, col.b);
    }
  };
  const side = new THREE.Color(PALETTE.cliff);
  for (const f of faces) {
    if (f.land) {
      const col = landColor(f.lat, f.lon, world.elevation.metres(f.lat, f.lon), rnd);
      push(landPos, landCol, f.v.map((v) => v.clone().multiplyScalar(R_LAND)), col);
      for (let k = 0; k < 3; k++) {
        const p = f.v[k]!;
        const q = f.v[(k + 1) % 3]!;
        if ((coastal.get(key(p, q)) ?? 0) > 1) continue; // inner edge: no cliff
        const p0 = p.clone().multiplyScalar(R_SEA);
        const q0 = q.clone().multiplyScalar(R_SEA);
        const p1 = p.clone().multiplyScalar(R_LAND);
        const q1 = q.clone().multiplyScalar(R_LAND);
        push(landPos, landCol, [p1, q0, q1], side);
        push(landPos, landCol, [p1, p0, q0], side);
      }
    } else {
      const col = new THREE.Color(PALETTE.ocean).offsetHSL(0, 0, (rnd() - 0.5) * 0.05);
      push(seaPos, seaCol, f.v, col);
    }
  }
  const mesh = (p: number[], c: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    g.computeVertexNormals();
    return new THREE.Mesh(
      g,
      new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, side: THREE.DoubleSide }),
    );
  };
  const globe = new THREE.Group();
  const land = mesh(landPos, landCol);
  land.castShadow = true;
  land.receiveShadow = true;
  const sea = mesh(seaPos, seaCol);
  sea.receiveShadow = true;
  globe.add(sea, land);

  // Trees and small houses, instanced.
  const up = new THREE.Vector3(0, 1, 0);
  const treeGeo = new THREE.ConeGeometry(0.008, 0.026, 5);
  treeGeo.translate(0, 0.013, 0);
  const houseGeo = new THREE.BoxGeometry(0.011, 0.02, 0.011);
  houseGeo.translate(0, 0.01, 0);
  const trees: THREE.Matrix4[] = [];
  const houses: THREE.Matrix4[] = [];
  for (let i = 0; i < 2600; i++) {
    const lat = (Math.asin(rnd() * 2 - 1) * 180) / Math.PI;
    const lon = rnd() * 360 - 180;
    if (!world.mask.isLand(lat, lon) || lat < -58 || (lat > 60 && lon > -75 && lon < -10)) continue;
    const p = toVec(lat, lon, R_LAND);
    const m = new THREE.Matrix4().compose(
      p,
      new THREE.Quaternion().setFromUnitVectors(up, p.clone().normalize()),
      new THREE.Vector3(1, 0.7 + rnd() * 0.9, 1),
    );
    (rnd() < 0.15 ? houses : trees).push(m);
  }
  const instanced = (geo: THREE.BufferGeometry, color: string, ms: THREE.Matrix4[]) => {
    const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color, flatShading: true }), ms.length);
    ms.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = true;
    return im;
  };
  globe.add(instanced(treeGeo, PALETTE.forest, trees), instanced(houseGeo, '#FFFFFF', houses));
  return globe;
}

function routeArc(from: City, to: City): THREE.Group {
  const g = new THREE.Group();
  const a = toVec(from.lat, from.lon, R_LAND);
  const b = toVec(to.lat, to.lon, R_LAND);
  const lift = 0.05 + a.angleTo(b) * 0.25;
  const points = Array.from({ length: 33 }, (_, i) => {
    const t = i / 32;
    return a.clone().lerp(b, t).normalize().multiplyScalar(R_LAND + Math.sin(Math.PI * t) * lift);
  });
  g.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 64, 0.008, 8),
      new THREE.MeshStandardMaterial({ color: PALETTE.hot, emissive: PALETTE.hot, emissiveIntensity: 0.3 }),
    ),
  );
  for (const [p, c] of [
    [a, PALETTE.jump],
    [b, PALETTE.sun],
  ] as const) {
    const s = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.022, 1),
      new THREE.MeshStandardMaterial({ color: c, flatShading: true }),
    );
    s.position.copy(p.clone().multiplyScalar(1.02));
    g.add(s);
  }
  return g;
}

/** Low-poly globe for the home screen, showing today's route. */
export function Globe({ world, from, to }: { world: World; from: City | null; to: City | null }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return; // No WebGL: the home screen still works without the globe.
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.domElement.style.display = 'block';
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const globe = buildGlobe(world);
    if (from && to) globe.add(routeArc(from, to));
    // Face the route (or Europe by default) towards the camera.
    const lat = from && to ? (from.lat + to.lat) / 2 : 45;
    const lon = from && to ? (from.lon + to.lon) / 2 : 10;
    const spin = new THREE.Group();
    spin.add(globe);
    globe.rotation.y = (-lon * Math.PI) / 180;
    spin.rotation.x = (lat * Math.PI) / 180;
    scene.add(spin);

    const cloudMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', flatShading: true });
    const rnd = seededRandom(3);
    for (const [x, y, z, s] of [
      [-1.05, 0.85, 0.4, 0.09],
      [1.1, 0.3, 0.5, 0.08],
      [-1.0, -0.7, 0.6, 0.08],
      [0.85, -0.95, 0.3, 0.07],
    ] as const) {
      for (let i = 0; i < 4; i++) {
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(s * (0.6 + rnd() * 0.5), 0), cloudMat);
        b.position.set(x + (i - 1.5) * s * 0.9, y + rnd() * s * 0.4, z);
        scene.add(b);
      }
    }
    scene.add(new THREE.HemisphereLight('#FFFFFF', '#D6ECF5', 2.2));
    const sun = new THREE.DirectionalLight('#FFF8EC', 1.1);
    sun.position.set(-3, 3, 4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -1.5, right: 1.5, top: 1.5, bottom: -1.5 });
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);

    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      // Fit the globe (radius ~1.2 with clouds) in the smaller dimension.
      const fit = 1.25 / Math.tan(((camera.fov / 2) * Math.PI) / 180);
      camera.position.set(0, 0, camera.aspect < 1 ? fit / camera.aspect : fit);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    const still = prefersReducedMotion();
    let raf = 0;
    const tick = () => {
      if (!still) spin.rotation.y += 0.0015;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [world, from, to]);

  return <div ref={host} className="h-full w-full" aria-hidden="true" />;
}
