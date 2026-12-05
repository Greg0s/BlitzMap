import { useEffect, useState } from 'react';
import { feature, mesh } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { FeatureCollection, MultiLineString } from 'geojson';
import { CityDb } from '../core/cityDb';
import { RADIUS } from '../core/config';
import { parseCities, type CitiesFile } from '../data/format';
import { Elevation, LandMask } from './three/world';

export interface World {
  db: CityDb;
  land: FeatureCollection;
  borders: MultiLineString;
  mask: LandMask;
  elevation: Elevation;
}

type Status = { kind: 'loading' } | { kind: 'error'; error: string } | { kind: 'ready'; world: World };

async function loadWorld(): Promise<World> {
  const [citiesRes, topoModule, elevation] = await Promise.all([
    fetch(`${import.meta.env.BASE_URL}data/cities.json`),
    import('world-atlas/countries-50m.json'),
    Elevation.load(`${import.meta.env.BASE_URL}data/elevation.png`),
  ]);
  if (!citiesRes.ok) throw new Error(`cities.json: HTTP ${citiesRes.status}`);
  const db = new CityDb(parseCities((await citiesRes.json()) as CitiesFile), RADIUS.referencePopulation);
  const topo = topoModule.default as unknown as Topology<{ land: GeometryCollection; countries: GeometryCollection }>;
  const land = feature(topo, topo.objects.land) as unknown as FeatureCollection;
  const borders = mesh(topo, topo.objects.countries, (a, b) => a !== b);
  return { db, land, borders, mask: new LandMask(land), elevation };
}

let cached: Promise<World> | null = null;

export function useWorld(): Status {
  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  useEffect(() => {
    let alive = true;
    cached ??= loadWorld();
    cached.then(
      (world) => alive && setStatus({ kind: 'ready', world }),
      (e: unknown) => {
        cached = null;
        if (alive) setStatus({ kind: 'error', error: String(e) });
      },
    );
    return () => {
      alive = false;
    };
  }, []);
  return status;
}
