'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, Plus, Check } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { searchCities } from '@/lib/cities';
import { type HourFormat, formatCityTime } from '@/lib/timezone';

interface CitySearchDrawerProps {
  open: boolean;
  onClose: () => void;
  favoriteIds: string[];
  onAddCity: (cityId: string) => void;
  onSelectCity: (cityId: string) => void;
  utcMs: number;
  hourFormat: HourFormat;
}

export function CitySearchDrawer({
  open,
  onClose,
  favoriteIds,
  onAddCity,
  onSelectCity,
  utcMs,
  hourFormat,
}: CitySearchDrawerProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      setQuery('');
      inputRef.current?.focus();
    }, 60);
    return () => clearTimeout(timer);
  }, [open]);

  const handleClose = () => {
    setQuery('');
    onClose();
  };

  const results = useMemo(() => searchCities(query), [query]);
  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Search world cities">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={handleClose}
            className="fixed inset-0 bg-black/30 backdrop-blur-[1px]"
          />

          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-6 py-5">
              <div>
                <h2 className="text-[16px] font-semibold tracking-[-0.01em]">
                  Search Cities
                </h2>
                <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                  Add locations by city, country, or IANA timezone.
                </p>
              </div>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close city search"
                className="inline-flex h-9 w-9 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-[var(--border-hairline)] px-6 py-4">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Try Shanghai, Frankfurt, SSE, or Asia/Tokyo"
                  aria-label="Filter cities by name, country, index, or timezone"
                  className="h-10 w-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] pr-9 pl-9 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear search query"
                    className="absolute top-1/2 right-2.5 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-2">
              {results.length === 0 ? (
                <div className="py-12 text-center">
                  <p className="text-[14px] font-medium text-[var(--text-primary)]">
                    No matching cities
                  </p>
                  <p className="mt-1 text-[12px] text-[var(--text-muted)]">
                    Try searching by another city name, country, or region.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-[var(--border-hairline)]">
                  {results.map((city) => {
                    const isAdded = favoriteSet.has(city.id);
                    const time = formatCityTime(utcMs, city.timeZone, city.lat, city.lon, hourFormat, 'UTC', false);

                    return (
                      <li
                        key={city.id}
                        className="flex items-center justify-between gap-4 py-3.5"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (!isAdded) onAddCity(city.id);
                            onSelectCity(city.id);
                            handleClose();
                          }}
                          className="flex min-w-0 flex-1 flex-col items-start text-left cursor-pointer group"
                        >
                          <span className="truncate text-[14px] font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-text)] transition-colors">
                            {city.name}
                          </span>
                          <span className="truncate text-[12px] text-[var(--text-secondary)]">
                            {city.country}
                            {city.marketIndex ? ` · ${city.marketIndex}` : ''} · {time.offsetString}
                          </span>
                        </button>

                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-[family-name:var(--font-ibm-plex-mono)] text-[13px] tabular-clock text-[var(--text-secondary)]">
                            {time.hours}:{time.minutes}
                            {time.period ? ` ${time.period}` : ''}
                          </span>
                          {isAdded ? (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectCity(city.id);
                                handleClose();
                              }}
                              aria-label={`Select ${city.name} (already added)`}
                              className="inline-flex h-8 items-center gap-1 px-2.5 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] whitespace-nowrap cursor-pointer"
                            >
                              <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
                              <span>Added</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onAddCity(city.id)}
                              aria-label={`Add ${city.name}`}
                              className="inline-flex h-8 items-center gap-1 border border-[var(--border-strong)] px-2.5 text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface)] whitespace-nowrap cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>Add</span>
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
