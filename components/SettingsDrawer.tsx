'use client';

import React from 'react';
import { X, RefreshCw, RotateCcw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { HourFormat } from '@/lib/timezone';
import { formatOffsetMs, type SyncSample, type SyncStatus } from '@/lib/time-sync';

export type ThemePreference = 'light' | 'dark' | 'system';

interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  hourFormat: HourFormat;
  onChangeHourFormat: (fmt: HourFormat) => void;
  themePreference: ThemePreference;
  onChangeThemePreference: (theme: ThemePreference) => void;
  showSeconds: boolean;
  onToggleSeconds: () => void;
  showTerminator: boolean;
  onToggleTerminator: () => void;
  showGraticule: boolean;
  onToggleGraticule: () => void;
  syncStatus: SyncStatus;
  syncSample: SyncSample | null;
  onManualSync: () => void;
  onResetCities: () => void;
}

export function SettingsDrawer({
  open,
  onClose,
  hourFormat,
  onChangeHourFormat,
  themePreference,
  onChangeThemePreference,
  showSeconds,
  onToggleSeconds,
  showTerminator,
  onToggleTerminator,
  showGraticule,
  onToggleGraticule,
  syncStatus,
  syncSample,
  onManualSync,
  onResetCities,
}: SettingsDrawerProps) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Preferences">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/30 backdrop-blur-[1px]"
          />

          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 flex h-full w-full max-w-sm flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-6 py-5">
              <div>
                <h2 className="text-[16px] font-semibold tracking-[-0.01em]">
                  Preferences
                </h2>
                <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                  Display, cartography, and clock reference.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close preferences"
                className="inline-flex h-9 w-9 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-hairline)] px-6">
              {/* Appearance */}
              <div className="py-5">
                <span className="text-[11px] font-medium tracking-[0.14em] text-[var(--text-muted)] uppercase">
                  Appearance
                </span>
                <div className="mt-3 grid grid-cols-3 border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5">
                  {(['light', 'dark', 'system'] as ThemePreference[]).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => onChangeThemePreference(opt)}
                      aria-pressed={themePreference === opt}
                      className={`py-2 text-[12px] font-medium capitalize transition-colors cursor-pointer ${
                        themePreference === opt
                          ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Clock Format */}
              <div className="py-5">
                <span className="text-[11px] font-medium tracking-[0.14em] text-[var(--text-muted)] uppercase">
                  Time Format
                </span>
                <div className="mt-3 grid grid-cols-2 border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5">
                  <button
                    type="button"
                    onClick={() => onChangeHourFormat('24h')}
                    aria-pressed={hourFormat === '24h'}
                    className={`py-2 text-[12px] font-medium transition-colors cursor-pointer ${
                      hourFormat === '24h'
                        ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    24-hour
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeHourFormat('12h')}
                    aria-pressed={hourFormat === '12h'}
                    className={`py-2 text-[12px] font-medium transition-colors cursor-pointer ${
                      hourFormat === '12h'
                        ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    12-hour
                  </button>
                </div>
              </div>

              {/* Toggle options */}
              <div className="space-y-4 py-5">
                <span className="block text-[11px] font-medium tracking-[0.14em] text-[var(--text-muted)] uppercase">
                  Instrument Layers
                </span>

                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <span className="text-[13px] text-[var(--text-primary)]">Show seconds</span>
                  <input
                    type="checkbox"
                    checked={showSeconds}
                    onChange={onToggleSeconds}
                    className="h-4 w-4 accent-[#b8432e] cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <span className="text-[13px] text-[var(--text-primary)]">
                    Day and night layer
                  </span>
                  <input
                    type="checkbox"
                    checked={showTerminator}
                    onChange={onToggleTerminator}
                    className="h-4 w-4 accent-[#b8432e] cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <span className="text-[13px] text-[var(--text-primary)]">
                    Coordinate graticule
                  </span>
                  <input
                    type="checkbox"
                    checked={showGraticule}
                    onChange={onToggleGraticule}
                    className="h-4 w-4 accent-[#b8432e] cursor-pointer"
                  />
                </label>
              </div>

              {/* Server Synchronization */}
              <div className="py-5">
                <span className="text-[11px] font-medium tracking-[0.14em] text-[var(--text-muted)] uppercase">
                  Time Synchronization
                </span>
                <dl className="mt-3 space-y-2 text-[12px]">
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--text-secondary)]">Source</dt>
                    <dd className="font-medium text-[var(--text-primary)]">
                      {syncStatus === 'synchronized'
                        ? 'Server (/api/time)'
                        : syncStatus === 'syncing'
                        ? 'Synchronizing…'
                        : 'Device clock fallback'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--text-secondary)]">Round-trip delay</dt>
                    <dd className="font-[family-name:var(--font-ibm-plex-mono)] tabular-clock text-[var(--text-primary)]">
                      {syncSample ? `${syncSample.rttMs} ms` : 'Unmeasured'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--text-secondary)]">Clock offset</dt>
                    <dd className="font-[family-name:var(--font-ibm-plex-mono)] tabular-clock text-[var(--text-primary)]">
                      {syncSample ? formatOffsetMs(syncSample.offsetMs) : 'Unmeasured'}
                    </dd>
                  </div>
                </dl>
                <button
                  type="button"
                  onClick={onManualSync}
                  className="mt-4 inline-flex h-9 w-full items-center justify-center gap-2 border border-[var(--border-strong)] text-[12px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface)] cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                  <span>Resynchronize now</span>
                </button>
              </div>

              {/* Shortcuts & Reset */}
              <div className="py-5">
                <span className="text-[11px] font-medium tracking-[0.14em] text-[var(--text-muted)] uppercase">
                  Keyboard Shortcuts
                </span>
                <dl className="mt-3 space-y-1.5 text-[12px] text-[var(--text-secondary)]">
                  <div className="flex justify-between">
                    <dt>Search cities</dt>
                    <dd className="font-[family-name:var(--font-ibm-plex-mono)] text-[var(--text-primary)]">/</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Fullscreen mode</dt>
                    <dd className="font-[family-name:var(--font-ibm-plex-mono)] text-[var(--text-primary)]">F</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Toggle theme</dt>
                    <dd className="font-[family-name:var(--font-ibm-plex-mono)] text-[var(--text-primary)]">T</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Switch cities</dt>
                    <dd className="font-[family-name:var(--font-ibm-plex-mono)] text-[var(--text-primary)]">1–9</dd>
                  </div>
                </dl>

                <button
                  type="button"
                  onClick={onResetCities}
                  className="mt-5 inline-flex h-9 w-full items-center justify-center gap-2 border border-[var(--border-hairline)] text-[12px] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Restore default cities</span>
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
