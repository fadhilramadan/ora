/**
 * Exact 3 px/degree Plate Carrée (equirectangular) projection cropped to
 * [-58°, +82°] latitude for balanced Swiss-editorial cartographic proportions.
 */
export const MAP_WIDTH = 1080;
export const MAP_HEIGHT = 420;
export const MAP_LON_MIN = -180;
export const MAP_LON_MAX = 180;
export const MAP_LAT_MAX = 82;
export const MAP_LAT_MIN = -58;

export interface MapViewport {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const DEFAULT_VIEWPORT: MapViewport = {
  x: 0,
  y: 0,
  width: MAP_WIDTH,
  height: MAP_HEIGHT,
};

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function lonLatToXY(lon: number, lat: number): [number, number] {
  const x = ((lon - MAP_LON_MIN) / (MAP_LON_MAX - MAP_LON_MIN)) * MAP_WIDTH;
  const clampedLat = clamp(lat, MAP_LAT_MIN, MAP_LAT_MAX);
  const y = ((MAP_LAT_MAX - clampedLat) / (MAP_LAT_MAX - MAP_LAT_MIN)) * MAP_HEIGHT;
  return [Number(x.toFixed(2)), Number(y.toFixed(2))];
}

export function xyToLonLat(x: number, y: number): [number, number] {
  const lon = (x / MAP_WIDTH) * (MAP_LON_MAX - MAP_LON_MIN) + MAP_LON_MIN;
  const lat = MAP_LAT_MAX - (y / MAP_HEIGHT) * (MAP_LAT_MAX - MAP_LAT_MIN);
  return [clamp(lon, MAP_LON_MIN, MAP_LON_MAX), clamp(lat, MAP_LAT_MIN, MAP_LAT_MAX)];
}

/**
 * Splits a ring of [lon, lat] coordinates if a segment jumps across the
 * antimeridian (|Δlon| > 180°) so SVG paths never streak across the globe.
 */
export function ringToSvgPath(ring: number[][], closeRing = true): string {
  if (ring.length < 2) return '';

  const segments: string[] = [];
  let prevLon: number | null = null;
  let hasActive = false;

  for (let i = 0; i < ring.length; i++) {
    const [lon, lat] = ring[i];
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;

    // Skip far-south Antarctic clipping edge points outside view if needed
    const [x, y] = lonLatToXY(lon, lat);

    if (prevLon === null || Math.abs(lon - prevLon) > 180) {
      if (hasActive && closeRing) {
        segments.push('Z');
      }
      segments.push(`M${x},${y}`);
      hasActive = true;
    } else {
      segments.push(`L${x},${y}`);
    }
    prevLon = lon;
  }

  if (hasActive && closeRing) {
    segments.push('Z');
  }
  return segments.join('');
}

export function geometryToSvgPath(
  geometry:
    | { type: 'Polygon'; coordinates: number[][][] }
    | { type: 'MultiPolygon'; coordinates: number[][][][] }
    | { type: 'LineString'; coordinates: number[][] }
    | { type: 'MultiLineString'; coordinates: number[][][] }
    | null
    | undefined
): string {
  if (!geometry) return '';

  switch (geometry.type) {
    case 'Polygon':
      return geometry.coordinates.map((ring) => ringToSvgPath(ring, true)).join('');
    case 'MultiPolygon':
      return geometry.coordinates
        .map((polygon) => polygon.map((ring) => ringToSvgPath(ring, true)).join(''))
        .join('');
    case 'LineString':
      return ringToSvgPath(geometry.coordinates, false);
    case 'MultiLineString':
      return geometry.coordinates.map((line) => ringToSvgPath(line, false)).join('');
    default:
      return '';
  }
}

export function clampViewport(viewport: MapViewport): MapViewport {
  const minWidth = MAP_WIDTH / 5;
  const maxWidth = MAP_WIDTH;
  const aspect = MAP_HEIGHT / MAP_WIDTH;

  const width = clamp(viewport.width, minWidth, maxWidth);
  const height = width * aspect;

  const x = clamp(viewport.x, 0, MAP_WIDTH - width);
  const y = clamp(viewport.y, 0, MAP_HEIGHT - height);

  return {
    x: Number(x.toFixed(2)),
    y: Number(y.toFixed(2)),
    width: Number(width.toFixed(2)),
    height: Number(height.toFixed(2)),
  };
}

export function zoomViewport(
  current: MapViewport,
  factor: number,
  centerX?: number,
  centerY?: number
): MapViewport {
  const targetWidth = current.width / factor;
  const aspect = MAP_HEIGHT / MAP_WIDTH;
  const clampedWidth = clamp(targetWidth, MAP_WIDTH / 5, MAP_WIDTH);
  const clampedHeight = clampedWidth * aspect;

  const anchorX = centerX ?? current.x + current.width / 2;
  const anchorY = centerY ?? current.y + current.height / 2;

  const ratioX = (anchorX - current.x) / current.width;
  const ratioY = (anchorY - current.y) / current.height;

  return clampViewport({
    x: anchorX - ratioX * clampedWidth,
    y: anchorY - ratioY * clampedHeight,
    width: clampedWidth,
    height: clampedHeight,
  });
}

export function getGraticuleLines(): {
  meridians: { lon: number; x: number; isPrime: boolean }[];
  parallels: { lat: number; y: number; isEquator: boolean; isTropic: boolean }[];
} {
  const meridians = [];
  for (let lon = -150; lon <= 150; lon += 30) {
    const [x] = lonLatToXY(lon, 0);
    meridians.push({ lon, x, isPrime: lon === 0 });
  }

  const parallels = [
    { lat: 60, isEquator: false, isTropic: false },
    { lat: 30, isEquator: false, isTropic: false },
    { lat: 23.44, isEquator: false, isTropic: true },
    { lat: 0, isEquator: true, isTropic: false },
    { lat: -23.44, isEquator: false, isTropic: true },
    { lat: -30, isEquator: false, isTropic: false },
  ].map((p) => ({
    ...p,
    y: lonLatToXY(0, p.lat)[1],
  }));

  return { meridians, parallels };
}
