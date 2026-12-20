import test from 'node:test';
import assert from 'node:assert/strict';
import { CITIES, INITIAL_CITY_IDS, searchCities, formatCoordinates } from './cities';
import { lonLatToXY, xyToLonLat, ringToSvgPath, zoomViewport, DEFAULT_VIEWPORT } from './geo';
import { getSubsolarPoint, getSolarAltitude, getDayPhase, buildNightPolygonPath, getSolarTimesForUtcDay } from './solar';
import {
  formatCityTime,
  formatUtcOffset,
  formatHourDelta,
  getTimeZoneOffsetMinutes,
  isValidTimeZone,
} from './timezone';
import {
  calculateSyncSample,
  getSynchronizedNowMs,
  parseTimeApiResponse,
} from './time-sync';

test('all cities have valid IANA timezones and initial financial hubs exist', () => {
  const required = [
    'jakarta',
    'singapore',
    'shanghai',
    'hong-kong',
    'tokyo',
    'seoul',
    'sydney',
    'mumbai',
    'dubai',
    'frankfurt',
    'zurich',
    'london',
    'new-york',
    'chicago',
    'toronto',
    'sao-paulo',
    'los-angeles',
    'utc',
  ];
  assert.equal(INITIAL_CITY_IDS.length, required.length);
  for (const id of required) {
    assert.ok(INITIAL_CITY_IDS.includes(id), `Missing initial city: ${id}`);
  }

  for (const city of CITIES) {
    assert.equal(isValidTimeZone(city.timeZone), true, `Invalid timezone for ${city.name}: ${city.timeZone}`);
    assert.ok(city.lat >= -90 && city.lat <= 90, `Invalid lat for ${city.name}`);
    assert.ok(city.lon >= -180 && city.lon <= 180, `Invalid lon for ${city.name}`);
  }
});

test('city search filters by name, country, timezone, and market index', () => {
  assert.ok(searchCities('zurich').some((c) => c.id === 'zurich'));
  assert.ok(searchCities('indonesia').some((c) => c.id === 'jakarta'));
  assert.ok(searchCities('asia/tokyo').some((c) => c.id === 'tokyo'));
  assert.ok(searchCities('sse').some((c) => c.id === 'shanghai'));
  assert.ok(searchCities('dax').some((c) => c.id === 'frankfurt'));
  assert.equal(searchCities('zzzz-nonexistent-city').length, 0);
  assert.equal(formatCoordinates(-6.21, 106.85), '6.21° S, 106.85° E');
});

test('timezone offsets handle DST, half/quarter-hour offsets, and UTC accurately', () => {
  const winterUtc = Date.UTC(2026, 0, 15, 12, 0, 0);
  const summerUtc = Date.UTC(2026, 6, 15, 12, 0, 0);

  // New York switches EST (-05:00) <-> EDT (-04:00)
  assert.equal(getTimeZoneOffsetMinutes(winterUtc, 'America/New_York'), -300);
  assert.equal(getTimeZoneOffsetMinutes(summerUtc, 'America/New_York'), -240);

  // London switches GMT (+00:00) <-> BST (+01:00)
  assert.equal(getTimeZoneOffsetMinutes(winterUtc, 'Europe/London'), 0);
  assert.equal(getTimeZoneOffsetMinutes(summerUtc, 'Europe/London'), 60);

  // Fixed offsets
  assert.equal(getTimeZoneOffsetMinutes(winterUtc, 'Asia/Jakarta'), 420);
  assert.equal(getTimeZoneOffsetMinutes(summerUtc, 'Asia/Jakarta'), 420);
  assert.equal(getTimeZoneOffsetMinutes(winterUtc, 'Asia/Tokyo'), 540);
  assert.equal(getTimeZoneOffsetMinutes(winterUtc, 'Asia/Kolkata'), 330);
  assert.equal(getTimeZoneOffsetMinutes(winterUtc, 'Asia/Kathmandu'), 345);
  assert.equal(getTimeZoneOffsetMinutes(winterUtc, 'UTC'), 0);

  assert.equal(formatUtcOffset(420), 'UTC+07:00');
  assert.equal(formatUtcOffset(-300), 'UTC-05:00');
  assert.equal(formatUtcOffset(345), 'UTC+05:45');
  assert.equal(formatHourDelta(420), '+7h');
  assert.equal(formatHourDelta(-150), '−2h 30m');
  assert.equal(formatHourDelta(0), 'Same time');
});

test('formatCityTime handles leap years, day rollover, and 12h/24h formats', () => {
  // 2024 leap day late UTC -> already March 1 in Tokyo (+9)
  const leapUtc = Date.UTC(2024, 1, 29, 20, 15, 30);
  const utcFormatted = formatCityTime(leapUtc, 'UTC', 51.48, 0, '24h', 'UTC');
  const tokyoFormatted = formatCityTime(leapUtc, 'Asia/Tokyo', 35.68, 139.65, '24h', 'UTC');

  assert.equal(utcFormatted.dayKey, '2024-02-29');
  assert.equal(utcFormatted.timeString, '20:15:30');
  assert.equal(tokyoFormatted.dayKey, '2024-03-01');
  assert.equal(tokyoFormatted.timeString, '05:15:30');
  assert.equal(tokyoFormatted.dayDelta, 1);
  assert.equal(tokyoFormatted.dayDeltaLabel, 'Tomorrow');

  // 12-hour format check
  const noonUtc = Date.UTC(2026, 11, 20, 0, 5, 9);
  const twelveHour = formatCityTime(noonUtc, 'UTC', 51.48, 0, '12h', 'UTC');
  assert.equal(twelveHour.hours, '12');
  assert.equal(twelveHour.minutes, '05');
  assert.equal(twelveHour.seconds, '09');
  assert.equal(twelveHour.period, 'AM');

  // Verify DST flag toggles properly for Zurich
  const zurichWinter = formatCityTime(Date.UTC(2026, 0, 15, 12, 0, 0), 'Europe/Zurich', 47.37, 8.54, '24h', 'UTC');
  const zurichSummer = formatCityTime(Date.UTC(2026, 6, 15, 12, 0, 0), 'Europe/Zurich', 47.37, 8.54, '24h', 'UTC');
  assert.equal(zurichWinter.isDst, false);
  assert.equal(zurichSummer.isDst, true);
  assert.equal(zurichSummer.offsetString, 'UTC+02:00');
});

test('solar terminator math reflects equinox, solstices, and day/night phases', () => {
  const marchEquinox = Date.UTC(2026, 2, 20, 12, 0, 0);
  const juneSolstice = Date.UTC(2026, 5, 21, 12, 0, 0);
  const decSolstice = Date.UTC(2026, 11, 21, 12, 0, 0);

  const subEq = getSubsolarPoint(marchEquinox);
  const subJun = getSubsolarPoint(juneSolstice);
  const subDec = getSubsolarPoint(decSolstice);

  assert.ok(Math.abs(subEq.lat) < 1.5, `Equinox declination expected near 0, got ${subEq.lat}`);
  assert.ok(subJun.lat > 22.5 && subJun.lat < 24, `June solstice expected near +23.4, got ${subJun.lat}`);
  assert.ok(subDec.lat < -22.5 && subDec.lat > -24, `Dec solstice expected near -23.4, got ${subDec.lat}`);

  // At 12:00 UTC on equinox, London is in daylight while Fiji (180° E) is at night
  assert.equal(getDayPhase(51.5, 0, marchEquinox), 'day');
  assert.equal(getDayPhase(0, 180, marchEquinox), 'night');

  // At subsolar point, altitude should be near 90°
  const peakAlt = getSolarAltitude(subJun.lat, subJun.lon, juneSolstice);
  assert.ok(peakAlt > 89, `Expected subsolar altitude near 90°, got ${peakAlt}`);

  // Verify night polygon SVG paths are valid and closed across all seasons and thresholds
  for (const ts of [marchEquinox, juneSolstice, decSolstice]) {
    for (const threshold of [0, -6, -12]) {
      const path = buildNightPolygonPath(ts, threshold);
      assert.ok(path.startsWith('M') && path.endsWith('Z'));
      assert.ok(!path.includes('NaN'), `NaN detected in night polygon path for ts=${ts}, thresh=${threshold}`);
    }
  }

  // Solar times for Jakarta should return valid sunrise and sunset
  const jktSolar = getSolarTimesForUtcDay(-6.2, 106.8, decSolstice);
  assert.equal(jktSolar.solarStatus, 'normal');
  assert.ok(jktSolar.sunriseMs !== null && jktSolar.sunsetMs !== null);
  assert.ok(jktSolar.sunsetMs > jktSolar.sunriseMs);
});

test('geo projection round-trips and handles antimeridian splitting', () => {
  const [x, y] = lonLatToXY(106.85, -6.21);
  const [lon, lat] = xyToLonLat(x, y);
  assert.ok(Math.abs(lon - 106.85) < 0.05);
  assert.ok(Math.abs(lat - -6.21) < 0.05);

  // Antimeridian crossing should emit two separate Move commands
  const split = ringToSvgPath([
    [179, 10],
    [-179, 10],
    [-178, 12],
  ]);
  const moveCount = (split.match(/M/g) ?? []).length;
  assert.equal(moveCount, 2);

  // Zoom clamping stays within map boundaries
  const zoomed = zoomViewport(DEFAULT_VIEWPORT, 2);
  assert.equal(zoomed.width, DEFAULT_VIEWPORT.width / 2);
  assert.ok(zoomed.x >= 0 && zoomed.y >= 0);
});

test('time sync calculates RTT, offset, monotonic elapsed time, and validates payload', () => {
  const sample = calculateSyncSample(1000, 1040, 1700000000000, 1700000000040, 1700000000120);
  assert.equal(sample.rttMs, 40);
  // Midpoint client wall was .020, server sent .120 -> offset is +100ms
  assert.equal(sample.offsetMs, 100);

  // 5000ms later on monotonic clock -> serverUnixMs + 5000
  const projected = getSynchronizedNowMs(sample, 6040, 999);
  assert.equal(projected, sample.serverUnixMs + 5000);

  // Fallback when no sample exists
  assert.equal(getSynchronizedNowMs(null, 5000, 123456), 123456);

  // Response validation
  assert.ok(parseTimeApiResponse({ unix_ms: 1800000000000, utc: '2027-01-15T00:00:00.000Z', sync_status: 'synchronized' }));
  assert.equal(parseTimeApiResponse({ foo: 'bar' }), null);
});
