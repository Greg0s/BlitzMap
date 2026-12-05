import { geoCircle, geoGraticule10, geoInterpolate, geoOrthographic, geoPath } from 'd3-geo';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { useEffect, useMemo, useRef, useState } from 'react';
import { kmToDegrees } from '../core/geo';
import type { City } from '../core/types';
import type { World } from './useWorld';

const C = {
  ocean: '#8ED3F0',
  land: '#B8E69C',
  ink: '#211F36',
  jump: '#6E45E0',
  hot: '#FF4F8B',
  sun: '#FFD23F',
  mint: '#9FE3CC',
  cream: '#FFF8EC',
};

interface Props {
  world: World;
  route: City[];
  target: City;
  radiusKm: number;
  /** Largest radius of this leg, used to frame the map so it does not zoom while the circle grows. */
  frameRadiusKm: number;
  showTargetLabel?: boolean;
  /** Radar joker: unnamed cities inside the circle. */
  hints?: City[];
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

const circle = (c: City, km: number) =>
  geoCircle()
    .center([c.lon, c.lat])
    .radius(kmToDegrees(km))
    .precision(2)();

export function MapView({ world, route, target, radiusKm, frameRadiusKm, showTargetLabel = true, hints = [] }: Props) {
  const [ref, { width, height }] = useSize<HTMLDivElement>();
  const current = route[route.length - 1] ?? target;

  // Projection only changes between legs, so land and borders are not re-projected on every tick.
  const projection = useMemo(() => {
    const mid = geoInterpolate([current.lon, current.lat], [target.lon, target.lat])(0.5);
    const frame: FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: {}, geometry: circle(current, frameRadiusKm) },
        { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [target.lon, target.lat] } },
        ...route.map(
          (c): Feature => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [c.lon, c.lat] } }),
        ),
      ],
    };
    // Leave room for labels on the sides and for the score card over the top of the map.
    const padX = Math.max(48, width * 0.16);
    const top = Math.min(height * 0.4, 130);
    const bottom = 40;
    return geoOrthographic()
      .rotate([-mid[0], -mid[1]])
      .clipAngle(90)
      .fitExtent(
        [
          [padX, top],
          [Math.max(padX + 1, width - padX), Math.max(top + 1, height - bottom)],
        ],
        frame,
      );
  }, [current, target, route, frameRadiusKm, width, height]);

  const path = useMemo(() => geoPath(projection), [projection]);
  const staticLayers = useMemo(
    () => ({
      sphere: path({ type: 'Sphere' }) ?? '',
      graticule: path(geoGraticule10()) ?? '',
      land: path(world.land) ?? '',
      borders: path(world.borders) ?? '',
    }),
    [path, world],
  );

  const routeLine: Geometry = { type: 'LineString', coordinates: route.map((c) => [c.lon, c.lat]) };
  const pt = (c: City) => projection([c.lon, c.lat]);

  return (
    <div ref={ref} className="absolute inset-0" data-testid="map">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label="Carte">
          <path d={staticLayers.sphere} fill={C.ocean} />
          <path d={staticLayers.graticule} fill="none" stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth={0.8} />
          <path d={staticLayers.land} fill={C.land} stroke={C.ink} strokeWidth={1.2} strokeLinejoin="round" />
          <path d={staticLayers.borders} fill="none" stroke={C.ink} strokeOpacity={0.25} strokeWidth={0.8} />
          <path
            d={path(circle(current, radiusKm)) ?? ''}
            fill={C.jump}
            fillOpacity={0.14}
            stroke={C.jump}
            strokeWidth={3}
            strokeDasharray="10 7"
          />
          {hints.map((c) => {
            const p = pt(c);
            return p ? (
              <circle key={`h${c.id}`} cx={p[0]} cy={p[1]} r={4} fill={C.cream} stroke={C.jump} strokeWidth={2} data-testid="radar-dot" />
            ) : null;
          })}
          {route.length > 1 && (
            <path d={path(routeLine) ?? ''} fill="none" stroke={C.jump} strokeWidth={5} strokeLinecap="round" />
          )}
          {route.map((c, i) => {
            const p = pt(c);
            if (!p) return null;
            const isCurrent = i === route.length - 1;
            return (
              <g key={c.id} transform={`translate(${p[0]},${p[1]})`}>
                <circle
                  r={isCurrent ? 9 : 6}
                  fill={isCurrent ? C.hot : i === 0 ? C.mint : C.cream}
                  stroke={C.ink}
                  strokeWidth={3}
                />
                <Label text={c.name} />
              </g>
            );
          })}
          {(() => {
            const p = pt(target);
            if (!p) return null;
            return (
              <g transform={`translate(${p[0]},${p[1]})`}>
                <rect x={-10} y={-10} width={20} height={20} rx={4} fill={C.sun} stroke={C.ink} strokeWidth={3} transform="rotate(45)" />
                {showTargetLabel && <Label text={target.name} strong />}
              </g>
            );
          })()}
        </svg>
      )}
    </div>
  );
}

function Label({ text, strong = false }: { text: string; strong?: boolean }) {
  return (
    <text
      y={-16}
      textAnchor="middle"
      className="font-display"
      fontWeight={strong ? 700 : 600}
      fontSize={strong ? 16 : 13}
      fill="#211F36"
      stroke="#FFF8EC"
      strokeWidth={4}
      paintOrder="stroke"
      strokeLinejoin="round"
    >
      {text}
    </text>
  );
}
