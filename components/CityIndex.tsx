'use client';

import React, { useMemo, useState } from 'react';
import { Sun, Moon, Sunset, ArrowUp, ArrowDown, X, Plus } from 'lucide-react';
import type { City } from '@/lib/cities';
import { type HourFormat, formatCityTime } from '@/lib/timezone';

interface CityIndexProps {
  cities: City[];
  primaryCityId: string;
  onSelectCity: (cityId: string) => void;
  onRemoveCity: (cityId: string) => void;
  onReorderCity: (fromIndex: number, toIndex: number) => void;
  onOpenSearch: () => void;
  utcMs: number;
  hourFormat: HourFormat;
  showSeconds: boolean;
}

export function CityIndex({
  cities,
  primaryCityId,
  onSelectCity,
  onRemoveCity,
  onReorderCity,
  onOpenSearch,
  utcMs,
  hourFormat,
  showSeconds,
}: CityIndexProps) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const primaryCity = useMemo(
    () => cities.find((c) => c.id === primaryCityId) ?? cities[0],
    [cities, primaryCityId]
  );

  const rows = useMemo(() => {
    const refTz = primaryCity?.timeZone ?? 'UTC';
    return cities.map((city) => ({
      city,
      time: formatCityTime(utcMs, city.timeZone, city.lat, city.lon, hourFormat, refTz, false),
    }));
  }, [cities, primaryCity?.timeZone, utcMs, hourFormat]);

  return (
    <section
      id="cities"
      aria-label="World city index"
      className="mx-auto w-full max-w-[1440px] px-5 py-10 sm:px-8 sm:py-14 lg:px-12"
    >
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] sm:text-[20px]">
            World Index
          </h2>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            {cities.length} {cities.length === 1 ? 'location' : 'locations'} · Select any city to focus the instrument, or reorder your list.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenSearch}
          className="inline-flex h-9 items-center gap-1.5 border border-[var(--border-strong)] bg-transparent px-3.5 text-[12px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface)] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add city</span>
        </button>
      </div>

      {/* Hairline-ruled Swiss editorial table */}
      <div className="divide-y divide-[var(--border-hairline)] border-b border-[var(--border-hairline)]">
        {rows.map(({ city, time }, index) => {
          const isPrimary = city.id === primaryCityId;
          const isDragTarget = dragOverIndex === index && dragIndex !== index;
          const PhaseIcon =
            time.dayPhase === 'day' ? Sun : time.dayPhase === 'twilight' ? Sunset : Moon;

          return (
            <div
              key={city.id}
              draggable
              onDragStart={() => setDragIndex(index)}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverIndex(index);
              }}
              onDragLeave={() => setDragOverIndex(null)}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIndex !== null && dragIndex !== index) {
                  onReorderCity(dragIndex, index);
                }
                setDragIndex(null);
                setDragOverIndex(null);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setDragOverIndex(null);
              }}
              className={`group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-4 transition-colors sm:grid-cols-[minmax(0,1.5fr)_minmax(0,0.9fr)_minmax(0,0.8fr)_auto_auto] sm:gap-x-6 ${
                isDragTarget ? 'bg-[var(--bg-surface)]' : ''
              } ${isPrimary ? 'bg-[var(--bg-elevated)]/70 -mx-3 px-3' : 'hover:bg-[var(--bg-surface)]/50 -mx-3 px-3'}`}
            >
              {/* Primary selectable city name */}
              <button
                type="button"
                onClick={() => onSelectCity(city.id)}
                className="flex min-w-0 flex-col items-start text-left cursor-pointer"
              >
                <div className="flex w-full items-baseline gap-2.5">
                  <span
                    className={`truncate text-[15px] font-semibold tracking-[-0.01em] sm:text-[16px] ${
                      isPrimary ? 'text-[var(--accent-text)]' : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {city.name}
                  </span>
                  {isPrimary && (
                    <span className="text-[11px] font-medium tracking-[0.06em] text-[var(--accent-text)] uppercase shrink-0">
                      Primary
                    </span>
                  )}
                </div>
                <span className="mt-0.5 truncate text-[12px] text-[var(--text-secondary)]">
                  {city.country}
                  {city.marketIndex ? ` · ${city.marketIndex}` : ''}
                </span>
              </button>

              {/* Zone & relative delta */}
              <div className="hidden flex-col gap-0.5 sm:flex">
                <span className="font-[family-name:var(--font-ibm-plex-mono)] text-[12px] tabular-clock text-[var(--text-primary)]">
                  {time.offsetString}
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {time.hourDeltaFromRef}
                  {city.id !== 'utc' && ` · ${time.shortZoneName}`}
                </span>
              </div>

              {/* Day / night state */}
              <div className="hidden items-center gap-1.5 text-[12px] text-[var(--text-secondary)] sm:flex">
                <PhaseIcon
                  className={`h-3.5 w-3.5 shrink-0 ${
                    time.dayPhase === 'day'
                      ? 'text-[var(--text-primary)]'
                      : time.dayPhase === 'twilight'
                      ? 'text-[var(--accent)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                />
                <span>{time.dayPhaseLabel}</span>
              </div>

              {/* Live digital readout */}
              <button
                type="button"
                onClick={() => onSelectCity(city.id)}
                className="flex flex-col items-end text-right cursor-pointer"
              >
                <span className="font-[family-name:var(--font-ibm-plex-mono)] text-[20px] font-normal tabular-clock tracking-[-0.02em] text-[var(--text-primary)] sm:text-[22px]">
                  {time.hours}:{time.minutes}
                  {showSeconds && (
                    <span className="text-[15px] text-[var(--text-muted)] sm:text-[16px]">
                      :{time.seconds}
                    </span>
                  )}
                  {time.period && (
                    <span className="ml-1.5 text-[11px] tracking-[0.06em] text-[var(--text-secondary)]">
                      {time.period}
                    </span>
                  )}
                </span>
                <span className="mt-0.5 text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                  {time.shortDate} · {time.dayDeltaLabel}
                </span>
              </button>

              {/* Reorder and remove actions */}
              <div className="col-span-2 flex items-center justify-end gap-0.5 sm:col-span-1">
                <button
                  type="button"
                  onClick={() => onReorderCity(index, index - 1)}
                  disabled={index === 0}
                  aria-label={`Move ${city.name} up`}
                  title="Move up"
                  className="inline-flex h-8 w-8 items-center justify-center text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onReorderCity(index, index + 1)}
                  disabled={index === cities.length - 1}
                  aria-label={`Move ${city.name} down`}
                  title="Move down"
                  className="inline-flex h-8 w-8 items-center justify-center text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveCity(city.id)}
                  disabled={cities.length <= 1}
                  aria-label={`Remove ${city.name}`}
                  title="Remove city"
                  className="inline-flex h-8 w-8 items-center justify-center text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--accent-text)] disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
