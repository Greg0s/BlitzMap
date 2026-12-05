import { geoCircle, geoGraticule10, geoInterpolate, geoOrthographic, geoPath } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import type { Country } from '../core/countryRace';
import { featureCountry } from './countries';

const C = {
  ocean: '#8ED3F0',
  land: '#B8E69C',
  ink: '#211F36',
  visited: '#B79CF0',
  current: '#6E45E0',
  target: '#FF7EAE',
  start: '#9FE3CC',
  cream: '#FFF8EC',
};

type Shapes = { code: string; feature: Feature }[];
let shapesPromise: Promise<Shapes> | null = null;

/** Country shapes from world-atlas, tagged with their code. Shared with the home globe chunk. */
function loadShapes(): Promise<Shapes> {
  shapesPromise ??= import('world-atlas/countries-50m.json').then((m) => {
    const topo = m.default as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
    const fc = feature(topo, topo.objects.countries) as unknown as FeatureCollection<Geometry, { name: string }>;
    return fc.features.flatMap((f) => {
      const code = featureCountry(f.id, f.properties?.name);
      return code ? [{ code, feature: f as Feature }] : [];
    });
  });
  return shapesPromise;
}

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Rough radius of a country in degrees, to frame it. */
const spanDeg = (c: Country) => Math.min(25, Math.max(2, Math.sqrt(c.areaKm2) / 111 / 1.5));

interface Props {
  route: Country[];
  target: Country;
  /** Display name of a country. */
  label: (code: string) => string;
}

export const CountryMap = memo(function CountryMap({ route, target, label }: Props) {
  const [ref, { width, height }] = useSize<HTMLDivElement>();
  const [shapes, setShapes] = useState<Shapes | null>(null);
  useEffect(() => {
    let alive = true;
    void loadShapes().then((s) => alive && setShapes(s));
    return () => {
      alive = false;
    };
  }, []);
  const current = route[route.length - 1] ?? target;

  // Frame the current country and the target.
  const projection = useMemo(() => {
    const mid = geoInterpolate([current.lon, current.lat], [target.lon, target.lat])(0.5);
    const frame: FeatureCollection = {
      type: 'FeatureCollection',
      features: [current, target].map(
        (c): Feature => ({
          type: 'Feature',
          properties: {},
          geometry: geoCircle().center([c.lon, c.lat]).radius(spanDeg(c)).precision(3)(),
        }),
      ),
    };
    const padX = Math.max(32, width * 0.1);
    const top = Math.min(height * 0.3, 110);
    return geoOrthographic()
      .rotate([-mid[0], -mid[1]])
      .clipAngle(90)
      .fitExtent(
        [
          [padX, top],
          [Math.max(padX + 1, width - padX), Math.max(top + 1, height - 30)],
        ],
        frame,
      );
  }, [current, target, width, height]);

  const path = useMemo(() => geoPath(projection), [projection]);
  // Country outlines only change with the projection, not on every timer tick.
  const outlines = useMemo(() => shapes?.map(({ code, feature: f }) => ({ code, d: path(f) ?? '' })) ?? [], [path, shapes]);
  const visited = new Set(route.map((c) => c.code));
  const fillOf = (code: string) =>
    code === current.code
      ? C.current
      : code === target.code
        ? C.target
        : code === route[0]?.code
          ? C.start
          : visited.has(code)
            ? C.visited
            : C.land;

  const routeLine: Geometry = { type: 'LineString', coordinates: route.map((c) => [c.lon, c.lat]) };
  const labelled = [...route.slice(0, -1), target, current];

  return (
    <div ref={ref} className="absolute inset-0" data-testid="country-map">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label="Carte">
          <path d={path({ type: 'Sphere' }) ?? ''} fill={C.ocean} />
          <path d={path(geoGraticule10()) ?? ''} fill="none" stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth={0.8} />
          {outlines.map(({ code, d }, i) => (
            <path
              key={i}
              d={d}
              fill={fillOf(code)}
              stroke={C.ink}
              strokeOpacity={visited.has(code) || code === target.code ? 1 : 0.45}
              strokeWidth={visited.has(code) || code === target.code ? 1.6 : 0.8}
              strokeLinejoin="round"
            />
          ))}
          {route.length > 1 && (
            <path
              d={path(routeLine) ?? ''}
              fill="none"
              stroke={C.ink}
              strokeWidth={3}
              strokeDasharray="2 7"
              strokeLinecap="round"
            />
          )}
          {labelled.map((c) => {
            const p = projection([c.lon, c.lat]);
            if (!p) return null;
            const strong = c.code === current.code || c.code === target.code;
            return (
              <text
                key={c.code}
                x={p[0]}
                y={p[1]}
                textAnchor="middle"
                dominantBaseline="middle"
                className="font-display"
                fontWeight={strong ? 700 : 600}
                fontSize={strong ? 16 : 12}
                fill={C.ink}
                stroke={C.cream}
                strokeWidth={4}
                paintOrder="stroke"
                strokeLinejoin="round"
              >
                {label(c.code)}
              </text>
            );
          })}
        </svg>
      )}
    </div>
  );
});
