import { useEffect, useRef } from 'react';
import type { City } from '../../core/types';
import type { World } from '../useWorld';
import { Diorama } from './Diorama';

interface Props {
  world: World;
  route: City[];
  target: City;
  radiusKm: number;
  frameRadiusKm: number;
  /** Radar joker: unnamed cities inside the circle. */
  hints?: City[];
  /** Called when WebGL is not available, so the caller can fall back to the 2D map. */
  onUnsupported: () => void;
}

export function DioramaView({ world, route, target, radiusKm, frameRadiusKm, hints = [], onUnsupported }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const scene = useRef<Diorama | null>(null);

  useEffect(() => {
    if (!host.current || !labels.current) return;
    try {
      scene.current = new Diorama(host.current, labels.current, world);
    } catch {
      onUnsupported();
      return;
    }
    return () => {
      scene.current?.dispose();
      scene.current = null;
    };
  }, [world, onUnsupported]);

  useEffect(() => {
    scene.current?.setLeg({ route, target, frameRadiusKm });
  }, [route, target, frameRadiusKm]);

  useEffect(() => {
    scene.current?.setRadius(radiusKm);
  }, [radiusKm]);

  useEffect(() => {
    scene.current?.setHints(hints);
  }, [hints]);

  return (
    <div className="absolute inset-0" data-testid="diorama">
      <div ref={host} className="absolute inset-0" aria-hidden="true" />
      <div ref={labels} className="pointer-events-none absolute inset-0 overflow-hidden" />
    </div>
  );
}
