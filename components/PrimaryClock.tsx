'use client';

import React from 'react';
import { Sun, Moon, Sunset, Search, SlidersHorizontal, RefreshCw } from 'lucide-react';
import { formatCoordinates, type City } from '@/lib/cities';
import type { FormattedCityTime, HourFormat } from '@/lib/timezone';
import { formatOffsetMs, type SyncSample, type SyncStatus } from '@/lib/time-sync';

interface PrimaryClockProps {
  city: City;
  time: FormattedCityTime;
  utcTime: FormattedCityTime;
  hourFormat: HourFormat;
  onChangeHourFormat: (fmt: HourFormat) => void;
  showSeconds: boolean;
  syncStatus: SyncStatus;
  syncSample: SyncSample | null;
  onManualSync: () => void;
  onOpenSearch: () => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
  isDark: boolean;
  ambientMode?: boolean;
}

export function PrimaryClock({
  city,
  time,
  utcTime,
  hourFormat,
  onChangeHourFormat,
  showSeconds,
  syncStatus,
  syncSample,
  onManualSync,
  onOpenSearch,
  onOpenSettings,
  onToggleTheme,
  isDark,
  ambientMode = false,
}: PrimaryClockProps) {
  const PhaseIcon =
    time.dayPhase === 'day' ? Sun : time.dayPhase === 'twilight' ? Sunset : Moon;

  const syncLabel =
    syncStatus === 'synchronized'
      ? 'Synchronized'
      : syncStatus === 'syncing'
      ? 'Syncing'
      : 'Device time';

  const syncDetail =
    syncStatus === 'synchronized' && syncSample
      ? `RTT ${syncSample.rttMs} ms · Offset ${formatOffsetMs(syncSample.offsetMs)}`
      : syncStatus === 'fallback'
      ? 'Server endpoint unreachable'
      : 'Measuring round-trip delay';

  return (
    <section
      aria-label="Primary world clock"
      className={`w-full ${
        ambientMode
          ? 'px-6 py-6 sm:px-12 lg:py-8 text-center'
          : 'mx-auto max-w-[1440px] px-5 pt-6 pb-5 sm:px-8 sm:pt-8 sm:pb-6 lg:px-12 lg:pt-8 lg:pb-7'
      }`}
    >
      {!ambientMode && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-3.5">
          <p className="text-[11px] font-medium tracking-[0.22em] text-[var(--text-muted)] uppercase">
            The World, in Time.
          </p>

          {/* Compact workspace instrument controls */}
          <div className="flex flex-wrap items-center gap-1 sm:gap-2">
            <div
              role="group"
              aria-label="Clock format"
              className="flex items-center border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5"
            >
              <button
                type="button"
                onClick={() => onChangeHourFormat('24h')}
                aria-pressed={hourFormat === '24h'}
                className={`px-2.5 py-1 text-[11px] font-medium tracking-[0.06em] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  hourFormat === '24h'
                    ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                24H
              </button>
              <button
                type="button"
                onClick={() => onChangeHourFormat('12h')}
                aria-pressed={hourFormat === '12h'}
                className={`px-2.5 py-1 text-[11px] font-medium tracking-[0.06em] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  hourFormat === '12h'
                    ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                12H
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="Search cities"
              className="inline-flex h-8 items-center gap-1.5 px-2.5 text-[12px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Search</span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex h-8 items-center gap-1.5 px-2.5 text-[12px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{isDark ? 'Light' : 'Dark'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open preferences"
              className="inline-flex h-8 items-center gap-1.5 px-2.5 text-[12px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Settings</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Horological Display */}
      <div
        className={
          ambientMode
            ? 'mx-auto max-w-5xl'
            : 'grid grid-cols-1 items-end gap-8 lg:grid-cols-12'
        }
      >
        <div className={ambientMode ? '' : 'lg:col-span-8'}>
          {/* Selected location heading */}
          <div
            className={`flex flex-wrap items-baseline gap-x-3 gap-y-1 ${
              ambientMode ? 'justify-center' : ''
            }`}
          >
            <h1 className="text-[18px] font-semibold tracking-[0.14em] text-[var(--text-primary)] uppercase sm:text-[20px]">
              {city.name}
            </h1>
            <span className="text-[13px] tracking-[0.04em] text-[var(--text-secondary)]">
              {city.country}
            </span>
          </div>

          {/* Primary tabular numerals */}
          <div
            data-testid="primary-clock-time"
            className={`mt-2 flex items-baseline tabular-clock font-light tracking-[-0.035em] text-[var(--text-primary)] leading-[0.98] ${
              ambientMode
                ? 'justify-center text-[clamp(4rem,13vw,10.5rem)]'
                : 'text-[clamp(3.35rem,9.5vw,7.25rem)]'
            }`}
          >
            <span>
              {time.hours}:{time.minutes}
            </span>
            {showSeconds && (
              <span
                className={`ml-1 font-light text-[var(--accent)] tracking-[-0.02em] ${
                  ambientMode
                    ? 'text-[clamp(2rem,5.5vw,4.5rem)]'
                    : 'text-[clamp(1.65rem,4.2vw,3.3rem)]'
                }`}
              >
                :{time.seconds}
              </span>
            )}
            {time.period && (
              <span
                className={`ml-2.5 font-normal tracking-[0.12em] text-[var(--text-secondary)] uppercase ${
                  ambientMode
                    ? 'text-[clamp(1rem,2vw,1.75rem)]'
                    : 'text-[clamp(0.875rem,1.8vw,1.35rem)]'
                }`}
              >
                {time.period}
              </span>
            )}
          </div>

          {/* Date & Timezone metadata (clean unboxed text with middot separators) */}
          <div
            className={`mt-4 flex flex-col gap-1.5 ${ambientMode ? 'items-center' : ''}`}
          >
            <p className="text-[14px] font-medium tracking-[0.08em] text-[var(--text-primary)] uppercase sm:text-[15px]">
              {time.dateLine}
            </p>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] tracking-[0.06em] text-[var(--text-secondary)]">
              <span className="uppercase">{time.timeZoneName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-[family-name:var(--font-ibm-plex-mono)] tabular-clock text-[var(--text-primary)]">
                {time.offsetString}
              </span>
              {!city.isReference && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-[family-name:var(--font-ibm-plex-mono)] text-[11px]">
                    {city.timeZone}
                  </span>
                </>
              )}
              {time.isDst && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[var(--accent-text)]">Daylight saving active</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right secondary reference column (solar conditions + UTC + sync readout) */}
        {!ambientMode && (
          <div className="grid grid-cols-2 gap-x-8 gap-y-4 border-t border-[var(--border-hairline)] pt-5 sm:grid-cols-3 lg:col-span-4 lg:grid-cols-1 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] tracking-[0.1em] text-[var(--text-muted)] uppercase">
                Local Light
              </span>
              <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-primary)]">
                <PhaseIcon className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>{time.dayPhaseLabel}</span>
              </div>
              <span className="font-[family-name:var(--font-ibm-plex-mono)] text-[11px] tabular-clock text-[var(--text-secondary)]">
                {time.solarStatus === 'polar-day'
                  ? 'Midnight sun'
                  : time.solarStatus === 'polar-night'
                  ? 'Polar night'
                  : time.sunriseLocal && time.sunsetLocal
                  ? `${time.sunriseLocal} rise · ${time.sunsetLocal} set`
                  : formatCoordinates(city.lat, city.lon)}
              </span>
            </div>

            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] tracking-[0.1em] text-[var(--text-muted)] uppercase">
                Coordinated UTC
              </span>
              <span className="font-[family-name:var(--font-ibm-plex-mono)] text-[14px] font-medium tabular-clock text-[var(--text-primary)]">
                {utcTime.hours}:{utcTime.minutes}
                {showSeconds && (
                  <span className="text-[var(--text-muted)]">:{utcTime.seconds}</span>
                )}
                {utcTime.period && (
                  <span className="ml-1 text-[10px] text-[var(--text-secondary)]">
                    {utcTime.period}
                  </span>
                )}
              </span>
              <span className="font-[family-name:var(--font-ibm-plex-mono)] text-[11px] tabular-clock text-[var(--text-secondary)]">
                {formatCoordinates(city.lat, city.lon)}
              </span>
            </div>

            <div className="col-span-2 flex flex-col gap-0.5 sm:col-span-1">
              <span className="text-[11px] tracking-[0.1em] text-[var(--text-muted)] uppercase">
                Reference Sync
              </span>
              <div className="flex items-center gap-2">
                <span
                  data-testid="sync-status-label"
                  className={`text-[13px] font-medium ${
                    syncStatus === 'fallback'
                      ? 'text-[var(--accent-text)]'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {syncLabel}
                </span>
                <button
                  type="button"
                  onClick={onManualSync}
                  aria-label="Resynchronize clock with server"
                  title="Resynchronize now"
                  className="inline-flex h-6 w-6 items-center justify-center text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
                  />
                </button>
              </div>
              <span className="font-[family-name:var(--font-ibm-plex-mono)] text-[11px] tabular-clock text-[var(--text-secondary)]">
                {syncDetail}
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
