import { feature, mesh } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import countries110m from 'world-atlas/countries-110m.json';
import { geometryToSvgPath } from './geo';

export interface MapGeometryData {
  landPath: string;
  bordersPath: string;
}

type WorldTopology = Topology<{
  countries: GeometryCollection<{ name?: string }>;
  land: GeometryCollection;
}>;

let cachedGeometry: MapGeometryData | null = null;

/**
 * Lazily builds and caches clean SVG path strings from Natural Earth 110m
 * TopoJSON: continuous landmass silhouettes (excluding Antarctica since our
 * projection ends at -58°S) plus single-pass interior country borders.
 */
export function getWorldMapGeometry(): MapGeometryData {
  if (cachedGeometry) return cachedGeometry;

  const topology = countries110m as unknown as WorldTopology;

  // Filter out Antarctica (ISO numeric code '010') for a cleaner editorial crop
  const filteredCountries = {
    ...topology.objects.countries,
    geometries: topology.objects.countries.geometries.filter(
      (geom) => String(geom.id) !== '010'
    ),
  };

  const landCollection = feature(topology, filteredCountries);
  const landPath = landCollection.features
    .map((f) =>
      geometryToSvgPath(
        f.geometry as
          | { type: 'Polygon'; coordinates: number[][][] }
          | { type: 'MultiPolygon'; coordinates: number[][][][] }
      )
    )
    .join('');

  // Interior boundaries only (a !== b) — eliminates double-drawn coastal strokes
  const bordersGeom = mesh(topology, filteredCountries, (a, b) => a !== b);
  const bordersPath = geometryToSvgPath(
    bordersGeom as
      | { type: 'LineString'; coordinates: number[][] }
      | { type: 'MultiLineString'; coordinates: number[][][] }
  );

  cachedGeometry = {
    landPath,
    bordersPath,
  };

  return cachedGeometry;
}
