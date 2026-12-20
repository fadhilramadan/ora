'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minimize2, Sun, Moon } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import {
  DEFAULT_PRIMARY_CITY_ID,
  INITIAL_CITY_IDS,
  getCityById,
  type City,
} from '@/lib/cities';
import { formatCityTime, type HourFormat } from '@/lib/timezone';
import {
  calculateSyncSample,
  getSynchronizedNowMs,
  parseTimeApiResponse,
  type SyncSample,
  type SyncStatus,
} from '@/lib/time-sync';
import { PrimaryClock } from './PrimaryClock';
import { WorldMap } from './WorldMap';
import { CityIndex } from './CityIndex';
import { CitySearchDrawer } from './CitySearchDrawer';
import { SettingsDrawer, type ThemePreference } from './SettingsDrawer';

interface OraAppProps {
  initialUtcMs: number;
}

const STORAGE_KEYS = {
  favorites: 'ora-favorites-v2',
  primary: 'ora-primary-city',
  format: 'ora-hour-format',
  theme: 'ora-theme',
  seconds: 'ora-show-seconds',
  terminator: 'ora-show-terminator',
  graticule: 'ora-show-graticule',
};

const SYNC_INTERVAL_MS = 5 * 60 * 1000; // Resynchronize every 5 minutes

export function OraApp({ initialUtcMs }: OraAppProps) {
  const [favoriteIds, setFavoriteIds] = useState<string[]>(INITIAL_CITY_IDS);
  const [primaryCityId, setPrimaryCityId] = useState<string>(DEFAULT_PRIMARY_CITY_ID);
  const [hourFormat, setHourFormat] = useState<HourFormat>('24h');
  const [themePreference, setThemePreference] = useState<ThemePreference>('light');
  const [isDark, setIsDark] = useState<boolean>(false);
  const [showSeconds, setShowSeconds] = useState<boolean>(true);
  const [showTerminator, setShowTerminator] = useState<boolean>(true);
  const [showGraticule, setShowGraticule] = useState<boolean>(true);

  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isAmbientFullscreen, setIsAmbientFullscreen] = useState<boolean>(false);

  const [syncStatus, setSyncStatus] = useState<SyncStatus>('syncing');
  const [syncSample, setSyncSample] = useState<SyncSample | null>(null);
  const syncSampleRef = useRef<SyncSample | null>(null);

  const [utcMs, setUtcMs] = useState<number>(initialUtcMs);
  const hydratedRef = useRef<boolean>(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  // Sync ref for monotonic clock loop
  useEffect(() => {
    syncSampleRef.current = syncSample;
  }, [syncSample]);

  // Apply theme preference to <html> class
  const applyThemeClass = useCallback((pref: ThemePreference) => {
    if (typeof window === 'undefined') return;
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const nextDark = pref === 'dark' || (pref === 'system' && prefersDark);
    document.documentElement.classList.toggle('dark', nextDark);
    setIsDark(nextDark);
  }, []);

  // Load persisted user preferences once on mount
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const rawFavs = localStorage.getItem(STORAGE_KEYS.favorites);
        if (rawFavs) {
          const parsed = JSON.parse(rawFavs);
          if (Array.isArray(parsed)) {
            const valid = parsed.filter(
              (id): id is string => typeof id === 'string' && Boolean(getCityById(id))
            );
            if (valid.length > 0) {
              setFavoriteIds(valid);
            }
          }
        }

        const rawPrimary = localStorage.getItem(STORAGE_KEYS.primary);
        if (rawPrimary && getCityById(rawPrimary)) {
          setPrimaryCityId(rawPrimary);
        }

        const rawFormat = localStorage.getItem(STORAGE_KEYS.format);
        if (rawFormat === '12h' || rawFormat === '24h') {
          setHourFormat(rawFormat);
        }

        const rawTheme = localStorage.getItem(STORAGE_KEYS.theme);
        if (rawTheme === 'light' || rawTheme === 'dark' || rawTheme === 'system') {
          setThemePreference(rawTheme);
          applyThemeClass(rawTheme);
        } else {
          applyThemeClass('light');
        }

        const rawSeconds = localStorage.getItem(STORAGE_KEYS.seconds);
        if (rawSeconds === 'false') setShowSeconds(false);

        const rawTerminator = localStorage.getItem(STORAGE_KEYS.terminator);
        if (rawTerminator === 'false') setShowTerminator(false);

        const rawGraticule = localStorage.getItem(STORAGE_KEYS.graticule);
        if (rawGraticule === 'false') setShowGraticule(false);
      } catch {
        applyThemeClass('light');
      }
      hydratedRef.current = true;
    }, 0);
    return () => clearTimeout(timer);
  }, [applyThemeClass]);

  // Listen to OS theme changes when using 'system'
  useEffect(() => {
    if (themePreference !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyThemeClass('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [themePreference, applyThemeClass]);

  // Persist preference changes
  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favoriteIds));
      localStorage.setItem(STORAGE_KEYS.primary, primaryCityId);
      localStorage.setItem(STORAGE_KEYS.format, hourFormat);
      localStorage.setItem(STORAGE_KEYS.theme, themePreference);
      localStorage.setItem(STORAGE_KEYS.seconds, String(showSeconds));
      localStorage.setItem(STORAGE_KEYS.terminator, String(showTerminator));
      localStorage.setItem(STORAGE_KEYS.graticule, String(showGraticule));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    favoriteIds,
    primaryCityId,
    hourFormat,
    themePreference,
    showSeconds,
    showTerminator,
    showGraticule,
  ]);

  const didWarmupSyncRef = useRef<boolean>(false);
  const syncFnRef = useRef<() => Promise<void>>(async () => {});

  // Authoritative server time synchronization with RTT estimation
  const synchronizeTime = useCallback(async () => {
    setSyncStatus('syncing');
    const t0Perf = performance.now();
    const t0Wall = Date.now();

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const response = await fetch('/api/time', {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const json: unknown = await response.json();
      const t1Perf = performance.now();
      const t1Wall = Date.now();
      const parsed = parseTimeApiResponse(json);

      if (!parsed) {
        throw new Error('Malformed time payload');
      }

      const sample = calculateSyncSample(t0Perf, t1Perf, t0Wall, t1Wall, parsed.unix_ms);
      syncSampleRef.current = sample;
      setSyncSample(sample);
      setSyncStatus('synchronized');
      setUtcMs(getSynchronizedNowMs(sample, t1Perf, t1Wall));

      // Perform a single quiet confirmation sample if initial cold request had high latency
      if (!didWarmupSyncRef.current && sample.rttMs > 400) {
        didWarmupSyncRef.current = true;
        setTimeout(() => {
          void syncFnRef.current();
        }, 350);
      } else {
        didWarmupSyncRef.current = true;
      }
    } catch {
      setSyncStatus('fallback');
      setSyncSample(null);
      syncSampleRef.current = null;
      setUtcMs(Date.now());
    }
  }, []);

  useEffect(() => {
    syncFnRef.current = synchronizeTime;
  }, [synchronizeTime]);

  // Initial sync + periodic resync + visibility resume sync
  useEffect(() => {
    const initTimer = setTimeout(() => {
      void synchronizeTime();
    }, 0);
    const intervalId = setInterval(() => {
      void synchronizeTime();
    }, SYNC_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void synchronizeTime();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearTimeout(initTimer);
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [synchronizeTime]);

  // Exact second-boundary aligned monotonic clock tick
  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout>;
    let active = true;

    const tick = () => {
      if (!active) return;
      const current = getSynchronizedNowMs(
        syncSampleRef.current,
        performance.now(),
        Date.now()
      );
      setUtcMs(current);
      const msUntilNextSecond = 1000 - (current % 1000) + 12;
      timeoutId = setTimeout(tick, msUntilNextSecond);
    };

    const initial = getSynchronizedNowMs(
      syncSampleRef.current,
      performance.now(),
      Date.now()
    );
    const delay = 1000 - (initial % 1000) + 12;
    timeoutId = setTimeout(tick, delay);

    return () => {
      active = false;
      clearTimeout(timeoutId);
    };
  }, []);

  // Fullscreen ambient mode toggle (graceful fallback if iframe denies Fullscreen API)
  const toggleFullscreen = useCallback(async () => {
    if (!isAmbientFullscreen) {
      setIsAmbientFullscreen(true);
      try {
        if (rootRef.current?.requestFullscreen && !document.fullscreenElement) {
          await rootRef.current.requestFullscreen();
        }
      } catch {
        // Fallback CSS fullscreen mode remains active smoothly
      }
    } else {
      setIsAmbientFullscreen(false);
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
        }
      } catch {
        // Ignore
      }
    }
  }, [isAmbientFullscreen]);

  // Sync Escape / browser exit from native fullscreen
  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement && isAmbientFullscreen) {
        setIsAmbientFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, [isAmbientFullscreen]);

  // Theme actions
  const handleChangeThemePreference = useCallback(
    (pref: ThemePreference) => {
      setThemePreference(pref);
      applyThemeClass(pref);
    },
    [applyThemeClass]
  );

  const handleToggleTheme = useCallback(() => {
    const next: ThemePreference = isDark ? 'light' : 'dark';
    handleChangeThemePreference(next);
  }, [isDark, handleChangeThemePreference]);

  // City list actions
  const handleSelectCity = useCallback((cityId: string) => {
    if (!getCityById(cityId)) return;
    setPrimaryCityId(cityId);
  }, []);

  const handleAddCity = useCallback((cityId: string) => {
    if (!getCityById(cityId)) return;
    setFavoriteIds((prev) => (prev.includes(cityId) ? prev : [...prev, cityId]));
  }, []);

  const handleRemoveCity = useCallback(
    (cityId: string) => {
      setFavoriteIds((prev) => {
        if (prev.length <= 1) return prev;
        const next = prev.filter((id) => id !== cityId);
        if (primaryCityId === cityId && next.length > 0) {
          setPrimaryCityId(next[0]);
        }
        return next;
      });
    },
    [primaryCityId]
  );

  const handleReorderCity = useCallback((fromIndex: number, toIndex: number) => {
    setFavoriteIds((prev) => {
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prev.length ||
        toIndex >= prev.length ||
        fromIndex === toIndex
      ) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }, []);

  const handleResetCities = useCallback(() => {
    setFavoriteIds(INITIAL_CITY_IDS);
    setPrimaryCityId(DEFAULT_PRIMARY_CITY_ID);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;

      if (e.key === 'Escape') {
        if (isSearchOpen) {
          setIsSearchOpen(false);
          return;
        }
        if (isSettingsOpen) {
          setIsSettingsOpen(false);
          return;
        }
        if (isAmbientFullscreen) {
          toggleFullscreen();
          return;
        }
      }

      if (isInput) return;

      if (e.key === '/') {
        e.preventDefault();
        setIsSettingsOpen(false);
        setIsSearchOpen(true);
      } else if (e.key === 'f' || e.key === 'F') {
        if (!e.metaKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault();
          toggleFullscreen();
        }
      } else if (e.key === 't' || e.key === 'T') {
        if (!e.metaKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault();
          handleToggleTheme();
        }
      } else if (/^[1-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const idx = Number(e.key) - 1;
        const targetCityId = favoriteIds[idx];
        if (targetCityId) {
          setPrimaryCityId(targetCityId);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isSearchOpen,
    isSettingsOpen,
    isAmbientFullscreen,
    toggleFullscreen,
    handleToggleTheme,
    favoriteIds,
  ]);

  const favoriteCities: City[] = useMemo(
    () =>
      favoriteIds
        .map((id) => getCityById(id))
        .filter((city): city is City => Boolean(city)),
    [favoriteIds]
  );

  const primaryCity: City = useMemo(
    () =>
      getCityById(primaryCityId) ??
      favoriteCities[0] ??
      (getCityById(DEFAULT_PRIMARY_CITY_ID) as City),
    [primaryCityId, favoriteCities]
  );

  const primaryTime = useMemo(
    () =>
      formatCityTime(
        utcMs,
        primaryCity.timeZone,
        primaryCity.lat,
        primaryCity.lon,
        hourFormat,
        primaryCity.timeZone,
        true
      ),
    [utcMs, primaryCity, hourFormat]
  );

  const utcTime = useMemo(
    () => formatCityTime(utcMs, 'UTC', 51.4769, 0, hourFormat, 'UTC', false),
    [utcMs, hourFormat]
  );

  return (
    <div
      ref={rootRef}
      data-ambient={isAmbientFullscreen ? 'true' : 'false'}
      className={`min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] ${
        isAmbientFullscreen ? 'fixed inset-0 z-40 flex flex-col justify-between overflow-hidden' : ''
      }`}
    >
      {/* Ambient Fullscreen Mode */}
      <AnimatePresence mode="wait">
        {isAmbientFullscreen ? (
          <motion.div
            key="ambient"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="flex h-full w-full flex-col justify-between bg-[var(--bg-canvas)] px-4 py-5 sm:px-10 sm:py-8"
          >
            {/* Minimal ambient corner controls */}
            <div className="flex items-center justify-between gap-4">
              <span className="text-[16px] font-semibold tracking-[0.22em] text-[var(--text-primary)] select-none">
                ORA<span className="text-[var(--accent)]">.</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleTheme}
                  aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                  className="inline-flex h-9 w-9 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  aria-label="Exit fullscreen mode"
                  className="inline-flex h-9 items-center gap-1.5 border border-[var(--border-hairline)] px-3.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                  <span>Exit</span>
                </button>
              </div>
            </div>

            {/* Centered enlarged clock */}
            <div className="my-auto flex flex-col items-center justify-center gap-6">
              <PrimaryClock
                city={primaryCity}
                time={primaryTime}
                utcTime={utcTime}
                hourFormat={hourFormat}
                onChangeHourFormat={setHourFormat}
                showSeconds={showSeconds}
                syncStatus={syncStatus}
                syncSample={syncSample}
                onManualSync={synchronizeTime}
                onOpenSearch={() => setIsSearchOpen(true)}
                onOpenSettings={() => setIsSettingsOpen(true)}
                onToggleTheme={handleToggleTheme}
                isDark={isDark}
                ambientMode
              />

              <div className="w-full max-w-[1200px] opacity-90">
                <WorldMap
                  cities={favoriteCities}
                  primaryCityId={primaryCity.id}
                  onSelectCity={handleSelectCity}
                  utcMs={utcMs}
                  hourFormat={hourFormat}
                  showTerminator={showTerminator}
                  onToggleTerminator={() => setShowTerminator((v) => !v)}
                  showGraticule={showGraticule}
                  onToggleGraticule={() => setShowGraticule((v) => !v)}
                  ambientMode
                />
              </div>
            </div>

            {/* Subtle bottom city switcher */}
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[12px] text-[var(--text-muted)]">
              {favoriteCities.slice(0, 12).map((city) => {
                const active = city.id === primaryCity.id;
                return (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => handleSelectCity(city.id)}
                    className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'font-semibold text-[var(--accent-text)]'
                        : 'hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {city.name}
                  </button>
                );
              })}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="standard"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            {/* Strict 3-zone Top Bar Contract */}
            <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/92 backdrop-blur-sm">
              <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-8 px-5 sm:h-16 sm:px-8 lg:px-12">
                {/* Zone 1: Single wordmark element */}
                <a
                  href="#top"
                  className="text-[19px] font-semibold tracking-[0.22em] text-[var(--text-primary)] whitespace-nowrap shrink-0 sm:text-[21px]"
                >
                  ORA<span className="text-[var(--accent)]">.</span>
                </a>

                {/* Zone 2: Minimal single-line navigation links */}
                <nav
                  aria-label="Primary navigation"
                  className="hidden items-center gap-7 text-[13px] font-medium text-[var(--text-secondary)] md:flex"
                >
                  <a
                    href="#clock"
                    className="transition-colors hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                  >
                    Clock
                  </a>
                  <a
                    href="#world-map"
                    className="transition-colors hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                  >
                    World Map
                  </a>
                  <a
                    href="#cities"
                    className="transition-colors hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
                  >
                    Cities
                  </a>
                </nav>

                {/* Zone 3: Single primary action */}
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  aria-label="Enter fullscreen mode"
                  className="inline-flex h-9 items-center gap-2 border border-[var(--text-primary)] bg-[var(--text-primary)] px-4 text-[12px] font-medium text-[var(--bg-canvas)] transition-opacity hover:opacity-85 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>Fullscreen</span>
                </button>
              </div>
            </header>

            <main id="top">
              {/* Primary Clock Hero */}
              <div id="clock">
                <PrimaryClock
                  city={primaryCity}
                  time={primaryTime}
                  utcTime={utcTime}
                  hourFormat={hourFormat}
                  onChangeHourFormat={setHourFormat}
                  showSeconds={showSeconds}
                  syncStatus={syncStatus}
                  syncSample={syncSample}
                  onManualSync={synchronizeTime}
                  onOpenSearch={() => setIsSearchOpen(true)}
                  onOpenSettings={() => setIsSettingsOpen(true)}
                  onToggleTheme={handleToggleTheme}
                  isDark={isDark}
                />
              </div>

              {/* Signature World Map Stage */}
              <section id="world-map" aria-label="World map with solar day and night overlay">
                <div className="mx-auto max-w-[1440px] sm:px-8 lg:px-12">
                  <div className="sm:border-x sm:border-[var(--border-hairline)]">
                    <WorldMap
                      cities={favoriteCities}
                      primaryCityId={primaryCity.id}
                      onSelectCity={handleSelectCity}
                      utcMs={utcMs}
                      hourFormat={hourFormat}
                      showTerminator={showTerminator}
                      onToggleTerminator={() => setShowTerminator((v) => !v)}
                      showGraticule={showGraticule}
                      onToggleGraticule={() => setShowGraticule((v) => !v)}
                    />
                  </div>
                </div>
              </section>

              {/* Hairline-ruled City Index */}
              <CityIndex
                cities={favoriteCities}
                primaryCityId={primaryCity.id}
                onSelectCity={handleSelectCity}
                onRemoveCity={handleRemoveCity}
                onReorderCity={handleReorderCity}
                onOpenSearch={() => setIsSearchOpen(true)}
                utcMs={utcMs}
                hourFormat={hourFormat}
                showSeconds={showSeconds}
              />
            </main>

            {/* Quiet Editorial Footer */}
            <footer className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
              <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-5 py-8 text-[12px] text-[var(--text-muted)] sm:px-8 lg:px-12">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold tracking-[0.2em] text-[var(--text-primary)]">
                    ORA<span className="text-[var(--accent)]">.</span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Less interface. More awareness.</span>
                </div>
                <div className="flex items-center gap-5">
                  <button
                    type="button"
                    onClick={() => setIsSearchOpen(true)}
                    className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Search cities
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsSettingsOpen(true)}
                    className="hover:text-[var(--text-primary)] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Preferences
                  </button>
                </div>
              </div>
            </footer>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Drawers */}
      <CitySearchDrawer
        open={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        favoriteIds={favoriteIds}
        onAddCity={handleAddCity}
        onSelectCity={handleSelectCity}
        utcMs={utcMs}
        hourFormat={hourFormat}
      />

      <SettingsDrawer
        open={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        hourFormat={hourFormat}
        onChangeHourFormat={setHourFormat}
        themePreference={themePreference}
        onChangeThemePreference={handleChangeThemePreference}
        showSeconds={showSeconds}
        onToggleSeconds={() => setShowSeconds((v) => !v)}
        showTerminator={showTerminator}
        onToggleTerminator={() => setShowTerminator((v) => !v)}
        showGraticule={showGraticule}
        onToggleGraticule={() => setShowGraticule((v) => !v)}
        syncStatus={syncStatus}
        syncSample={syncSample}
        onManualSync={synchronizeTime}
        onResetCities={handleResetCities}
      />
    </div>
  );
}
