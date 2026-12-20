import { MAP_HEIGHT, MAP_WIDTH, lonLatToXY } from './geo';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export type DayPhase = 'day' | 'twilight' | 'night';

export interface SubsolarPoint {
  lat: number; // Solar declination in degrees [-23.44, +23.44]
  lon: number; // Subsolar longitude in degrees [-180, +180]
  declinationRad: number;
  equationOfTimeMinutes: number;
}

/**
 * Normalizes any angle in degrees to [-180, 180).
 */
export function normalizeLongitude(lon: number): number {
  let result = ((lon + 180) % 360 + 360) % 360 - 180;
  if (result === 180) result = -180;
  return result;
}

/**
 * Computes Julian Date and astronomical subsolar point (latitude/declination
 * and longitude using the equation of time) for a given UTC epoch timestamp.
 */
export function getSubsolarPoint(utcMs: number): SubsolarPoint {
  const julianDate = utcMs / 86400000 + 2440587.5;
  const daysSinceJ2000 = julianDate - 2451545.0;

  // Mean anomaly and mean longitude of the Sun (degrees)
  const meanAnomalyDeg = (357.5291 + 0.98560028 * daysSinceJ2000) % 360;
  const meanAnomalyRad = meanAnomalyDeg * DEG_TO_RAD;

  // Equation of center
  const equationOfCenter =
    1.9148 * Math.sin(meanAnomalyRad) +
    0.02 * Math.sin(2 * meanAnomalyRad) +
    0.0003 * Math.sin(3 * meanAnomalyRad);

  // Ecliptic longitude of the Sun (degrees)
  const eclipticLonDeg = (meanAnomalyDeg + equationOfCenter + 180 + 102.9372) % 360;
  const eclipticLonRad = eclipticLonDeg * DEG_TO_RAD;

  // Axial tilt (obliquity of ecliptic, ~23.4393°)
  const obliquityRad = (23.4393 - 0.00000036 * daysSinceJ2000) * DEG_TO_RAD;

  // Solar declination
  const declinationRad = Math.asin(Math.sin(obliquityRad) * Math.sin(eclipticLonRad));
  const declinationDeg = declinationRad * RAD_TO_DEG;

  // Equation of time (NOAA fractional-year approximation in minutes)
  const date = new Date(utcMs);
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 1);
  const dayOfYear = (utcMs - startOfYear) / 86400000;
  const gamma = ((2 * Math.PI) / 365.2422) * (dayOfYear - 0.5);
  const equationOfTimeMinutes =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  // Subsolar longitude in degrees
  const utcMinutes =
    date.getUTCHours() * 60 +
    date.getUTCMinutes() +
    date.getUTCSeconds() / 60 +
    date.getUTCMilliseconds() / 60000;

  const trueSolarTimeMinutes = utcMinutes + equationOfTimeMinutes;
  const subsolarLon = normalizeLongitude(180 - trueSolarTimeMinutes * 0.25);

  return {
    lat: declinationDeg,
    lon: subsolarLon,
    declinationRad,
    equationOfTimeMinutes,
  };
}

/**
 * Returns the solar altitude angle in degrees above the horizon for a given
 * coordinate and UTC timestamp.
 */
export function getSolarAltitude(lat: number, lon: number, utcMs: number): number {
  const subsolar = getSubsolarPoint(utcMs);
  const latRad = lat * DEG_TO_RAD;
  const hourAngleRad = normalizeLongitude(lon - subsolar.lon) * DEG_TO_RAD;

  const sinAlt =
    Math.sin(latRad) * Math.sin(subsolar.declinationRad) +
    Math.cos(latRad) * Math.cos(subsolar.declinationRad) * Math.cos(hourAngleRad);

  const clamped = Math.max(-1, Math.min(1, sinAlt));
  return Math.asin(clamped) * RAD_TO_DEG;
}

/**
 * Classifies daylight condition at a location from solar altitude.
 * - day: Sun above horizon (>= -0.5°)
 * - twilight: Civil/nautical twilight (-10° to -0.5°)
 * - night: Sun well below horizon (< -10°)
 */
export function getDayPhase(lat: number, lon: number, utcMs: number): DayPhase {
  const altitude = getSolarAltitude(lat, lon, utcMs);
  if (altitude >= -0.5) return 'day';
  if (altitude >= -10) return 'twilight';
  return 'night';
}

export function getDayPhaseLabel(phase: DayPhase): string {
  switch (phase) {
    case 'day':
      return 'Daylight';
    case 'twilight':
      return 'Twilight';
    case 'night':
      return 'Night';
  }
}

/**
 * Approximates solar noon, sunrise, and sunset in UTC epoch ms for a coordinate.
 * Returns null sunrise/sunset during polar day or polar night.
 */
export function getSolarTimesForUtcDay(
  lat: number,
  lon: number,
  utcMs: number
): { sunriseMs: number | null; sunsetMs: number | null; solarStatus: 'normal' | 'polar-day' | 'polar-night' } {
  const subsolar = getSubsolarPoint(utcMs);
  const latRad = lat * DEG_TO_RAD;
  const declRad = subsolar.declinationRad;
  // Use standard solar zenith of 90.833° for atmospheric refraction + solar disk radius
  const cosZenith = Math.cos(90.833 * DEG_TO_RAD);
  const cosHourAngle =
    (cosZenith - Math.sin(latRad) * Math.sin(declRad)) /
    (Math.cos(latRad) * Math.cos(declRad));

  if (cosHourAngle < -1) {
    return { sunriseMs: null, sunsetMs: null, solarStatus: 'polar-day' };
  }
  if (cosHourAngle > 1) {
    return { sunriseMs: null, sunsetMs: null, solarStatus: 'polar-night' };
  }

  const hourAngleDeg = Math.acos(cosHourAngle) * RAD_TO_DEG;
  const date = new Date(utcMs);
  const startOfUtcDay = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const solarNoonMinutes = 720 - 4 * lon - subsolar.equationOfTimeMinutes;
  const sunriseMinutes = solarNoonMinutes - 4 * hourAngleDeg;
  const sunsetMinutes = solarNoonMinutes + 4 * hourAngleDeg;

  return {
    sunriseMs: startOfUtcDay + sunriseMinutes * 60000,
    sunsetMs: startOfUtcDay + sunsetMinutes * 60000,
    solarStatus: 'normal',
  };
}

/**
 * Computes the closed SVG path for the region where solar altitude is below
 * `thresholdDeg` (e.g., 0° for night shadow, -6° for civil twilight core,
 * -12° for astronomical night core). Handles both northern & southern polar
 * wrapping across equinoxes and solstices cleanly.
 */
export function buildNightPolygonPath(
  utcMs: number,
  thresholdDeg = 0,
  stepDeg = 2
): string {
  const subsolar = getSubsolarPoint(utcMs);
  const declRad = subsolar.declinationRad;
  const sinThresh = Math.sin(thresholdDeg * DEG_TO_RAD);
  const points: [number, number][] = [];

  // Fallback near exact equinox where declination ≈ 0
  const effectiveDeclRad = Math.abs(declRad) < 0.0002 ? 0.0002 * (declRad >= 0 ? 1 : -1) : declRad;

  for (let lon = -180; lon <= 180; lon += stepDeg) {
    const hourAngleRad = normalizeLongitude(lon - subsolar.lon) * DEG_TO_RAD;
    const cosH = Math.cos(hourAngleRad);

    // Solve: sin(lat)*sin(d) + cos(lat)*cos(d)*cos(H) = sin(threshold)
    // Using R-formula: R * cos(lat - alpha) = sinThresh
    const a = Math.sin(effectiveDeclRad);
    const b = Math.cos(effectiveDeclRad) * cosH;
    const r = Math.hypot(a, b);

    let latDeg: number;
    if (r === 0 || Math.abs(sinThresh) >= r) {
      // Polar edge case: entire meridian is either above or below threshold
      const testNorth = a >= sinThresh;
      latDeg = testNorth ? -90 : 90;
    } else {
      const alpha = Math.atan2(a, b);
      const delta = Math.acos(Math.max(-1, Math.min(1, sinThresh / r)));
      // Two candidate roots in latitude [-π/2, π/2]
      const root1 = alpha + delta;
      const root2 = alpha - delta;
      const inBounds1 = root1 >= -Math.PI / 2 && root1 <= Math.PI / 2;
      const inBounds2 = root2 >= -Math.PI / 2 && root2 <= Math.PI / 2;

      let latRad: number;
      if (inBounds1 && !inBounds2) {
        latRad = root1;
      } else if (inBounds2 && !inBounds1) {
        latRad = root2;
      } else if (inBounds1 && inBounds2) {
        // Choose the boundary transitioning into darkness toward the winter pole
        latRad = effectiveDeclRad >= 0 ? root2 : root1;
      } else {
        latRad = effectiveDeclRad >= 0 ? -Math.PI / 2 : Math.PI / 2;
      }
      latDeg = latRad * RAD_TO_DEG;
    }

    const [x, y] = lonLatToXY(lon, latDeg);
    points.push([x, y]);
  }

  // Close the polygon along the dark pole edge (bottom edge in northern summer, top edge in northern winter)
  const darkEdgeY = effectiveDeclRad >= 0 ? MAP_HEIGHT : 0;

  const first = points[0];
  const last = points[points.length - 1];

  const coords = points.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x},${y}`).join('');
  return `${coords}L${MAP_WIDTH},${last[1]}L${MAP_WIDTH},${darkEdgeY}L0,${darkEdgeY}L0,${first[1]}Z`;
}
