import { DayPhase, getDayPhase, getDayPhaseLabel, getSolarTimesForUtcDay } from './solar';

export type HourFormat = '24h' | '12h';

export interface FormattedCityTime {
  timeString: string;
  hours: string;
  minutes: string;
  seconds: string;
  period: string; // 'AM' | 'PM' | ''
  weekday: string;
  dateLine: string; // e.g., "SUNDAY, 20 DECEMBER 2026"
  shortDate: string; // e.g., "Sun, 20 Dec"
  dayKey: string; // YYYY-MM-DD in local timezone
  offsetString: string; // e.g., "UTC+07:00"
  offsetMinutes: number;
  timeZoneName: string; // e.g., "Western Indonesia Time"
  shortZoneName: string; // e.g., "WIB" | "EST" | "GMT"
  dayDelta: number; // relative to reference city day (-1, 0, +1)
  dayDeltaLabel: string; // "Yesterday" | "Today" | "Tomorrow"
  hourDeltaFromRef: string; // e.g., "+7h", "-12h", "Same"
  isDst: boolean;
  dayPhase: DayPhase;
  dayPhaseLabel: string;
  sunriseLocal: string | null;
  sunsetLocal: string | null;
  solarStatus: 'normal' | 'polar-day' | 'polar-night';
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(key: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  let formatter = formatterCache.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', options);
    formatterCache.set(key, formatter);
  }
  return formatter;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Computes exact UTC offset in minutes for any IANA timezone at a specific instant.
 * Properly handles DST transitions, leap years, and half/quarter-hour offsets.
 */
export function getTimeZoneOffsetMinutes(utcMs: number, timeZone: string): number {
  const safeZone = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  if (safeZone === 'UTC') return 0;

  const date = new Date(utcMs);
  const parts = getFormatter(`offset-${safeZone}`, {
    timeZone: safeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }

  const localAsUtc = Date.UTC(
    map.year,
    map.month - 1,
    map.day,
    map.hour === 24 ? 0 : map.hour,
    map.minute,
    map.second
  );
  // Compare against utcMs truncated to whole seconds
  const utcTruncated = Math.floor(utcMs / 1000) * 1000;
  return Math.round((localAsUtc - utcTruncated) / 60000);
}

export function formatUtcOffset(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  return `UTC${sign}${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function formatHourDelta(deltaMinutes: number): string {
  if (deltaMinutes === 0) return 'Same time';
  const sign = deltaMinutes > 0 ? '+' : '−';
  const abs = Math.abs(deltaMinutes);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  if (mins === 0) {
    return `${sign}${hours}h`;
  }
  return `${sign}${hours}h ${mins}m`;
}

function getLocalDayKey(utcMs: number, timeZone: string): string {
  const parts = getFormatter(`daykey-${timeZone}`, {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(utcMs));
  const y = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

function dayKeyToEpochDay(dayKey: string): number {
  const [y, m, d] = dayKey.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function isDstActive(utcMs: number, timeZone: string): boolean {
  if (timeZone === 'UTC') return false;
  const year = new Date(utcMs).getUTCFullYear();
  const janOffset = getTimeZoneOffsetMinutes(Date.UTC(year, 0, 15), timeZone);
  const julOffset = getTimeZoneOffsetMinutes(Date.UTC(year, 6, 15), timeZone);
  if (janOffset === julOffset) return false;
  const standardOffset = Math.min(janOffset, julOffset);
  return getTimeZoneOffsetMinutes(utcMs, timeZone) > standardOffset;
}

function formatSimpleClockTime(utcMs: number, timeZone: string, hourFormat: HourFormat): string {
  const parts = getFormatter(`simple-${timeZone}-${hourFormat}`, {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: hourFormat === '24h' ? 'h23' : 'h12',
  }).formatToParts(new Date(utcMs));

  const hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  const period = parts.find((p) => p.type === 'dayPeriod')?.value?.toUpperCase() ?? '';

  if (hourFormat === '12h') {
    const cleanHour = String(Number(hour));
    return `${cleanHour}:${minute} ${period}`.trim();
  }
  return `${hour === '24' ? '00' : hour}:${minute}`;
}

export function formatCityTime(
  utcMs: number,
  timeZone: string,
  lat: number,
  lon: number,
  hourFormat: HourFormat,
  referenceTimeZone = 'UTC',
  includeSolarTimes = false
): FormattedCityTime {
  const safeZone = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const safeRefZone = isValidTimeZone(referenceTimeZone) ? referenceTimeZone : 'UTC';
  const date = new Date(utcMs);

  const timeParts = getFormatter(`time-${safeZone}-${hourFormat}`, {
    timeZone: safeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: hourFormat === '24h' ? 'h23' : 'h12',
  }).formatToParts(date);

  const getPart = (type: string) => timeParts.find((p) => p.type === type)?.value ?? '';

  let hours = getPart('hour');
  if (hours === '24') hours = '00';
  if (hourFormat === '12h') {
    hours = String(Number(hours)).padStart(2, '0');
  }
  const minutes = getPart('minute').padStart(2, '0');
  const seconds = getPart('second').padStart(2, '0');
  const period = hourFormat === '12h' ? getPart('dayPeriod').toUpperCase() : '';

  const weekday = getPart('weekday');
  const day = getPart('day');
  const month = getPart('month');
  const year = getPart('year');
  const dateLine = `${weekday}, ${day} ${month} ${year}`;

  const shortDate = getFormatter(`shortdate-${safeZone}`, {
    timeZone: safeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(date);

  const offsetMinutes = getTimeZoneOffsetMinutes(utcMs, safeZone);
  const refOffsetMinutes = getTimeZoneOffsetMinutes(utcMs, safeRefZone);
  const offsetString = formatUtcOffset(offsetMinutes);

  const longNameParts = getFormatter(`longtz-${safeZone}`, {
    timeZone: safeZone,
    timeZoneName: 'long',
  }).formatToParts(date);
  const timeZoneName =
    safeZone === 'UTC'
      ? 'Coordinated Universal Time'
      : longNameParts.find((p) => p.type === 'timeZoneName')?.value ?? safeZone;

  const shortNameParts = getFormatter(`shorttz-${safeZone}`, {
    timeZone: safeZone,
    timeZoneName: 'short',
  }).formatToParts(date);
  const rawShortZoneName =
    safeZone === 'UTC'
      ? 'UTC'
      : shortNameParts.find((p) => p.type === 'timeZoneName')?.value ?? offsetString;
  const shortZoneName = rawShortZoneName === 'GMT+0' ? 'GMT' : rawShortZoneName;

  const dayKey = getLocalDayKey(utcMs, safeZone);
  const refDayKey = getLocalDayKey(utcMs, safeRefZone);
  const dayDelta = dayKeyToEpochDay(dayKey) - dayKeyToEpochDay(refDayKey);
  const dayDeltaLabel = dayDelta === 0 ? 'Today' : dayDelta > 0 ? 'Tomorrow' : 'Yesterday';

  const dayPhase = getDayPhase(lat, lon, utcMs);
  let sunriseLocal: string | null = null;
  let sunsetLocal: string | null = null;
  let solarStatus: 'normal' | 'polar-day' | 'polar-night' = 'normal';

  if (includeSolarTimes) {
    const solarTimes = getSolarTimesForUtcDay(lat, lon, utcMs);
    solarStatus = solarTimes.solarStatus;
    if (solarTimes.sunriseMs !== null) {
      sunriseLocal = formatSimpleClockTime(solarTimes.sunriseMs, safeZone, hourFormat);
    }
    if (solarTimes.sunsetMs !== null) {
      sunsetLocal = formatSimpleClockTime(solarTimes.sunsetMs, safeZone, hourFormat);
    }
  }

  return {
    timeString: `${hours}:${minutes}:${seconds}`,
    hours,
    minutes,
    seconds,
    period,
    weekday,
    dateLine,
    shortDate,
    dayKey,
    offsetString,
    offsetMinutes,
    timeZoneName,
    shortZoneName,
    dayDelta,
    dayDeltaLabel,
    hourDeltaFromRef: formatHourDelta(offsetMinutes - refOffsetMinutes),
    isDst: isDstActive(utcMs, safeZone),
    dayPhase,
    dayPhaseLabel: getDayPhaseLabel(dayPhase),
    sunriseLocal,
    sunsetLocal,
    solarStatus,
  };
}

/**
 * Estimates approximate solar local time at an arbitrary longitude for map exploration.
 */
export function formatSolarTimeAtLongitude(
  utcMs: number,
  lon: number,
  hourFormat: HourFormat
): { time: string; offsetString: string } {
  const offsetHours = Math.round(lon / 15);
  const offsetMinutes = offsetHours * 60;
  const solarDate = new Date(utcMs + offsetMinutes * 60000);
  const h = solarDate.getUTCHours();
  const m = String(solarDate.getUTCMinutes()).padStart(2, '0');

  let time: string;
  if (hourFormat === '12h') {
    const period = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    time = `${h12}:${m} ${period}`;
  } else {
    time = `${String(h).padStart(2, '0')}:${m}`;
  }

  return {
    time,
    offsetString: formatUtcOffset(offsetMinutes),
  };
}
