'use client';

import React, { useMemo, useRef, useState, useCallback, useEffect } from 'react';
import { Plus, Minus, RotateCcw, Sun, Moon, Grid2X2 } from 'lucide-react';
import type { City } from '@/lib/cities';
import { formatCoordinates } from '@/lib/cities';
import {
  DEFAULT_VIEWPORT,
  MAP_HEIGHT,
  MAP_WIDTH,
  type MapViewport,
  clampViewport,
  getGraticuleLines,
  lonLatToXY,
  xyToLonLat,
  zoomViewport,
} from '@/lib/geo';
import { getWorldMapGeometry } from '@/lib/map-geometry';
import { buildNightPolygonPath, getSubsolarPoint } from '@/lib/solar';
import {
  type HourFormat,
  formatCityTime,
  formatSolarTimeAtLongitude,
} from '@/lib/timezone';

interface WorldMapProps {
  cities: City[];
  primaryCityId: string;
  onSelectCity: (cityId: string) => void;
  utcMs: number;
  hourFormat: HourFormat;
  showTerminator: boolean;
  onToggleTerminator: () => void;
  showGraticule: boolean;
  onToggleGraticule: () => void;
  ambientMode?: boolean;
  onInteract?: () => void;
}

interface LabelOffset {
  dx: number;
  dy: number;
  anchor: 'start' | 'middle' | 'end';
}

/**
 * Hand-tuned label placement offsets for dense clusters (Western Europe,
 * Southeast Asia, East Asia, US coasts) so marker typography stays crisp and legible.
 */
const LABEL_OFFSETS: Record<string, LabelOffset> = {
  london: { dx: -8, dy: -8, anchor: 'end' },
  utc: { dx: -8, dy: 12, anchor: 'end' },
  frankfurt: { dx: 8, dy: -9, anchor: 'start' },
  zurich: { dx: 8, dy: 12, anchor: 'start' },
  paris: { dx: -8, dy: 4, anchor: 'end' },
  berlin: { dx: 8, dy: -6, anchor: 'start' },
  amsterdam: { dx: -8, dy: -13, anchor: 'end' },
  madrid: { dx: -8, dy: 10, anchor: 'end' },
  rome: { dx: 8, dy: 13, anchor: 'start' },
  dubai: { dx: 8, dy: -4, anchor: 'start' },
  mumbai: { dx: -8, dy: 4, anchor: 'end' },
  jakarta: { dx: 8, dy: 11, anchor: 'start' },
  singapore: { dx: -8, dy: -5, anchor: 'end' },
  'kuala-lumpur': { dx: -8, dy: 5, anchor: 'end' },
  bangkok: { dx: -8, dy: -6, anchor: 'end' },
  'hong-kong': { dx: -8, dy: 6, anchor: 'end' },
  shanghai: { dx: -8, dy: -5, anchor: 'end' },
  seoul: { dx: -8, dy: -10, anchor: 'end' },
  tokyo: { dx: 8, dy: 3, anchor: 'start' },
  osaka: { dx: 8, dy: 12, anchor: 'start' },
  sydney: { dx: -8, dy: 4, anchor: 'end' },
  'new-york': { dx: 8, dy: 8, anchor: 'start' },
  toronto: { dx: 6, dy: -9, anchor: 'start' },
  chicago: { dx: -8, dy: -3, anchor: 'end' },
  'los-angeles': { dx: -8, dy: 8, anchor: 'end' },
  'san-francisco': { dx: -8, dy: -5, anchor: 'end' },
  'sao-paulo': { dx: 8, dy: 5, anchor: 'start' },
};

export function WorldMap({
  cities,
  primaryCityId,
  onSelectCity,
  utcMs,
  hourFormat,
  showTerminator,
  onToggleTerminator,
  showGraticule,
  onToggleGraticule,
  ambientMode = false,
}: WorldMapProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [viewport, setViewport] = useState<MapViewport>(DEFAULT_VIEWPORT);
  const [hoveredCityId, setHoveredCityId] = useState<string | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [inspectedPoint, setInspectedPoint] = useState<{ lon: number; lat: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startClientX: number;
    startClientY: number;
    startViewport: MapViewport;
  }>({
    active: false,
    moved: false,
    startClientX: 0,
    startClientY: 0,
    startViewport: DEFAULT_VIEWPORT,
  });

  // Static Natural Earth vector paths (memoized once per app session)
  const mapGeometry = useMemo(() => getWorldMapGeometry(), []);
  const graticule = useMemo(() => getGraticuleLines(), []);

  // Recalculate astronomical terminator every 30 seconds (smooth, zero jitter, minimal CPU)
  const terminatorBucketMs = Math.floor(utcMs / 30000) * 30000;
  const solarData = useMemo(() => {
    const subsolar = getSubsolarPoint(terminatorBucketMs);
    const [subX, subY] = lonLatToXY(subsolar.lon, subsolar.lat);
    const thresholds = [
      { deg: 2, opacityScale: 0.72 },
      { deg: -1, opacityScale: 0.85 },
      { deg: -4, opacityScale: 0.95 },
      { deg: -7, opacityScale: 1.0 },
      { deg: -11, opacityScale: 1.1 },
      { deg: -15, opacityScale: 1.2 },
    ];
    return {
      subsolar,
      subX,
      subY,
      bands: thresholds.map((t) => ({
        deg: t.deg,
        opacityScale: t.opacityScale,
        d: buildNightPolygonPath(terminatorBucketMs, t.deg, 2),
      })),
    };
  }, [terminatorBucketMs]);

  const zoomScale = MAP_WIDTH / viewport.width;
  const isZoomed = zoomScale > 1.03;

  // Keep hairline stroke crisp regardless of zoom level
  const borderStroke = Number((0.45 / Math.sqrt(zoomScale)).toFixed(3));
  const coastStroke = Number((0.6 / Math.sqrt(zoomScale)).toFixed(3));
  const graticuleStroke = Number((0.45 / Math.sqrt(zoomScale)).toFixed(3));
  const markerRadius = Number((3.1 / Math.pow(zoomScale, 0.45)).toFixed(2));
  const primaryRadius = Number((4.4 / Math.pow(zoomScale, 0.45)).toFixed(2));
  const baseLabelSize = cities.length >= 14 ? 8.3 : 9.4;
  const labelFontSize = Number((baseLabelSize / Math.pow(zoomScale, 0.55)).toFixed(2));

  const primaryCity = useMemo(
    () => cities.find((c) => c.id === primaryCityId) ?? cities[0],
    [cities, primaryCityId]
  );

  // Compute live marker positions and solar states
  const markers = useMemo(() => {
    const refTz = primaryCity?.timeZone ?? 'UTC';
    return cities.map((city) => {
      const [x, y] = lonLatToXY(city.lon, city.lat);
      const time = formatCityTime(utcMs, city.timeZone, city.lat, city.lon, hourFormat, refTz, false);
      const offset: LabelOffset = LABEL_OFFSETS[city.id] ?? {
        dx: 7,
        dy: -4,
        anchor: 'start',
      };
      return {
        city,
        x,
        y,
        time,
        offset,
        isPrimary: city.id === primaryCityId,
      };
    });
  }, [cities, primaryCityId, primaryCity?.timeZone, utcMs, hourFormat]);

  const hoveredMarker = useMemo(
    () => markers.find((m) => m.city.id === hoveredCityId) ?? null,
    [markers, hoveredCityId]
  );

  const clientToSvgCoords = useCallback(
    (clientX: number, clientY: number): [number, number] | null => {
      const svg = svgRef.current;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      const relX = (clientX - rect.left) / rect.width;
      const relY = (clientY - rect.top) / rect.height;
      return [
        viewport.x + relX * viewport.width,
        viewport.y + relY * viewport.height,
      ];
    },
    [viewport]
  );

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    if ((e.target as Element).closest('[data-city-marker="true"]')) return;
    dragRef.current = {
      active: true,
      moved: false,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startViewport: viewport,
    };
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const container = containerRef.current;
    if (container && hoveredCityId) {
      const rect = container.getBoundingClientRect();
      setTooltipPos({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        w: rect.width,
        h: rect.height,
      });
    }

    if (!dragRef.current.active) return;
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const dxPx = e.clientX - dragRef.current.startClientX;
    const dyPx = e.clientY - dragRef.current.startClientY;

    if (Math.hypot(dxPx, dyPx) > 4) {
      dragRef.current.moved = true;
    }

    if (!dragRef.current.moved || zoomScale <= 1.01) return;

    const dxSvg = (dxPx / rect.width) * dragRef.current.startViewport.width;
    const dySvg = (dyPx / rect.height) * dragRef.current.startViewport.height;

    setViewport(
      clampViewport({
        x: dragRef.current.startViewport.x - dxSvg,
        y: dragRef.current.startViewport.y - dySvg,
        width: dragRef.current.startViewport.width,
        height: dragRef.current.startViewport.height,
      })
    );
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current.active) return;
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    setIsDragging(false);

    if (!wasMoved) {
      const target = e.target as Element;
      if (!target.closest('[data-city-marker="true"]')) {
        const coords = clientToSvgCoords(e.clientX, e.clientY);
        if (coords) {
          const [lon, lat] = xyToLonLat(coords[0], coords[1]);
          setInspectedPoint({ lon, lat });
        }
      }
    }
  };

  // Allow wheel zoom with Ctrl/Meta (or while already zoomed in) so normal page scrolling stays natural
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey && zoomScale <= 1.03 && !ambientMode) {
        return;
      }
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / rect.width;
      const relY = (e.clientY - rect.top) / rect.height;
      const anchorX = viewport.x + relX * viewport.width;
      const anchorY = viewport.y + relY * viewport.height;
      const factor = e.deltaY < 0 ? 1.2 : 0.84;
      setViewport((prev) => zoomViewport(prev, factor, anchorX, anchorY));
    };

    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [viewport, zoomScale, ambientMode]);

  const handleZoomIn = () => setViewport((prev) => zoomViewport(prev, 1.45));
  const handleZoomOut = () => setViewport((prev) => zoomViewport(prev, 1 / 1.45));
  const handleReset = () => {
    setViewport(DEFAULT_VIEWPORT);
    setInspectedPoint(null);
  };

  const inspectedSolar = useMemo(() => {
    if (!inspectedPoint) return null;
    return formatSolarTimeAtLongitude(utcMs, inspectedPoint.lon, hourFormat);
  }, [inspectedPoint, utcMs, hourFormat]);

  // Compute safe tooltip placement inside container bounds
  const tooltipStyle = useMemo<React.CSSProperties>(() => {
    if (!tooltipPos) return { opacity: 0 };
    const tooltipW = 210;
    const tooltipH = 88;
    const flipX = tooltipPos.x + tooltipW + 18 > tooltipPos.w;
    const flipY = tooltipPos.y - tooltipH - 12 < 0;

    return {
      transform: `translate3d(${flipX ? Math.max(8, tooltipPos.x - tooltipW - 14) : tooltipPos.x + 14}px, ${
        flipY ? Math.min(tooltipPos.h - tooltipH - 8, tooltipPos.y + 14) : Math.max(8, tooltipPos.y - tooltipH - 8)
      }px, 0)`,
    };
  }, [tooltipPos]);

  return (
    <div
      ref={containerRef}
      data-testid="ora-world-map"
      className={`relative w-full select-none overflow-hidden transition-colors duration-300 ${
        ambientMode
          ? 'bg-transparent'
          : 'border-y border-[var(--border-hairline)] bg-[var(--bg-ocean)]'
      }`}
    >
      {/* Signature SVG Cartographic Canvas */}
      <svg
        ref={svgRef}
        viewBox={`${viewport.x} ${viewport.y} ${viewport.width} ${viewport.height}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Interactive world map with real-time solar terminator and city time markers"
        className={`block w-full h-auto ${
          ambientMode ? 'max-h-[46vh]' : 'max-h-[50vh]'
        } ${
          isZoomed ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-crosshair'
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          setHoveredCityId(null);
          setTooltipPos(null);
          if (dragRef.current.active) {
            dragRef.current.active = false;
            setIsDragging(false);
          }
        }}
      >
        <defs>
          <clipPath id="ora-map-clip">
            <rect x={0} y={0} width={MAP_WIDTH} height={MAP_HEIGHT} />
          </clipPath>
        </defs>

        <g clipPath="url(#ora-map-clip)">
          {/* Subtle graticule grid (meridians every 30°, tropics, equator, prime meridian) */}
          {showGraticule && (
            <g aria-hidden="true">
              {graticule.meridians.map((m) => (
                <line
                  key={`lon-${m.lon}`}
                  x1={m.x}
                  y1={0}
                  x2={m.x}
                  y2={MAP_HEIGHT}
                  stroke="var(--map-graticule)"
                  strokeWidth={m.isPrime ? graticuleStroke * 1.45 : graticuleStroke}
                  strokeDasharray={m.isPrime ? '2,3' : undefined}
                />
              ))}
              {graticule.parallels.map((p) => (
                <line
                  key={`lat-${p.lat}`}
                  x1={0}
                  y1={p.y}
                  x2={MAP_WIDTH}
                  y2={p.y}
                  stroke="var(--map-graticule)"
                  strokeWidth={p.isEquator ? graticuleStroke * 1.5 : graticuleStroke}
                  strokeDasharray={p.isTropic ? '2,4' : undefined}
                  opacity={p.isTropic ? 0.65 : 1}
                />
              ))}
            </g>
          )}

          {/* Continuous landmass silhouettes (Natural Earth 110m, Antarctica cropped cleanly) */}
          <path
            d={mapGeometry.landPath}
            fill="var(--bg-land)"
            stroke="var(--map-coast)"
            strokeWidth={coastStroke}
            strokeLinejoin="round"
          />

          {/* Razor-thin single-pass interior country boundaries */}
          <path
            d={mapGeometry.bordersPath}
            fill="none"
            stroke="var(--map-border)"
            strokeWidth={borderStroke}
            strokeLinejoin="round"
          />

          {/* Live astronomical day/night solar terminator (6-band feathered vector twilight, zero blur cost) */}
          {showTerminator && (
            <g aria-hidden="true" style={{ pointerEvents: 'none' }}>
              {solarData.bands.map((band) => (
                <path
                  key={`twilight-${band.deg}`}
                  d={band.d}
                  fill="var(--map-night-step)"
                  fillOpacity={band.opacityScale}
                />
              ))}
              {/* Whisper-thin astronomical horizon line (0° altitude) */}
              <path
                d={solarData.bands[1].d}
                fill="none"
                stroke="var(--map-terminator-line)"
                strokeWidth={Number((0.7 / Math.sqrt(zoomScale)).toFixed(3))}
              />
            </g>
          )}

          {/* Minimalist subsolar point reticle (solar noon position) */}
          {showTerminator && (
            <g
              aria-hidden="true"
              transform={`translate(${solarData.subX}, ${solarData.subY})`}
              style={{ pointerEvents: 'none' }}
              opacity={0.72}
            >
              <circle
                r={Number((5.5 / Math.pow(zoomScale, 0.45)).toFixed(2))}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={Number((0.7 / Math.pow(zoomScale, 0.45)).toFixed(2))}
                strokeDasharray="1.5,1.5"
              />
              <circle
                r={Number((1.6 / Math.pow(zoomScale, 0.45)).toFixed(2))}
                fill="var(--accent)"
              />
            </g>
          )}

          {/* Subtle meridian drop-line for selected primary city */}
          {!ambientMode && primaryCity && (
            <g aria-hidden="true" style={{ pointerEvents: 'none' }}>
              {(() => {
                const [px] = lonLatToXY(primaryCity.lon, primaryCity.lat);
                return (
                  <line
                    x1={px}
                    y1={0}
                    x2={px}
                    y2={MAP_HEIGHT}
                    stroke="var(--accent)"
                    strokeWidth={Number((0.55 / Math.sqrt(zoomScale)).toFixed(3))}
                    opacity={0.28}
                    strokeDasharray="2,3"
                  />
                );
              })()}
            </g>
          )}

          {/* City markers */}
          {markers.map(({ city, x, y, time, offset, isPrimary }) => {
            const isHovered = hoveredCityId === city.id;
            const showLabel =
              !ambientMode || isPrimary || isHovered || isZoomed;
            const r = isPrimary ? primaryRadius : markerRadius;

            return (
              <g
                key={city.id}
                data-city-marker="true"
                role="button"
                tabIndex={0}
                aria-label={`${city.name}, ${city.country}: ${time.timeString} ${time.period}, ${time.dayPhaseLabel}. Select as primary clock.`}
                transform={`translate(${x}, ${y})`}
                className="cursor-pointer focus:outline-none"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectCity(city.id);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectCity(city.id);
                  }
                }}
                onPointerEnter={(e) => {
                  setHoveredCityId(city.id);
                  if (containerRef.current) {
                    const rect = containerRef.current.getBoundingClientRect();
                    setTooltipPos({
                      x: e.clientX - rect.left,
                      y: e.clientY - rect.top,
                      w: rect.width,
                      h: rect.height,
                    });
                  }
                }}
                onPointerMove={(e) => {
                  if (containerRef.current) {
                    const rect = containerRef.current.getBoundingClientRect();
                    setTooltipPos({
                      x: e.clientX - rect.left,
                      y: e.clientY - rect.top,
                      w: rect.width,
                      h: rect.height,
                    });
                  }
                }}
                onPointerLeave={() => {
                  setHoveredCityId(null);
                  setTooltipPos(null);
                }}
              >
                {/* Invisible generous hit target for effortless clicking/touching */}
                <circle r={Math.max(10, 12 / Math.pow(zoomScale, 0.5))} fill="transparent" />

                {/* Selection ring */}
                {isPrimary && (
                  <circle
                    r={r * 2.15}
                    fill="var(--accent)"
                    fillOpacity={0.14}
                    stroke="var(--accent)"
                    strokeWidth={Number((0.75 / Math.pow(zoomScale, 0.45)).toFixed(2))}
                    strokeOpacity={0.65}
                  />
                )}

                {/* Hover ring */}
                {isHovered && !isPrimary && (
                  <circle
                    r={r * 1.9}
                    fill="none"
                    stroke="var(--text-primary)"
                    strokeWidth={Number((0.7 / Math.pow(zoomScale, 0.45)).toFixed(2))}
                    strokeOpacity={0.45}
                  />
                )}

                {/* Marker core: solid for day, half/ringed for twilight/night */}
                <circle
                  r={r}
                  fill={
                    isPrimary
                      ? 'var(--accent)'
                      : time.dayPhase === 'night'
                      ? 'var(--bg-land)'
                      : 'var(--text-primary)'
                  }
                  stroke={
                    isPrimary
                      ? 'var(--bg-canvas)'
                      : time.dayPhase === 'night'
                      ? 'var(--text-primary)'
                      : 'var(--bg-canvas)'
                  }
                  strokeWidth={Number((0.9 / Math.pow(zoomScale, 0.45)).toFixed(2))}
                />

                {/* Minimal editorial label */}
                {showLabel && (
                  <text
                    x={offset.dx / Math.pow(zoomScale, 0.45)}
                    y={offset.dy / Math.pow(zoomScale, 0.45)}
                    textAnchor={offset.anchor}
                    fill={isPrimary ? 'var(--accent-text)' : 'var(--text-primary)'}
                    fontSize={isPrimary ? labelFontSize * 1.05 : labelFontSize}
                    fontWeight={isPrimary ? 600 : 500}
                    letterSpacing="0.04em"
                    className="pointer-events-none"
                    style={{
                      paintOrder: 'stroke',
                      stroke: 'var(--bg-land)',
                      strokeWidth: Number((2.2 / Math.pow(zoomScale, 0.45)).toFixed(2)),
                      strokeLinejoin: 'round',
                      opacity: isPrimary || isHovered ? 1 : 0.78,
                    }}
                  >
                    {city.name}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      {/* Restrained editorial hover tooltip */}
      {hoveredMarker && tooltipPos && !ambientMode && (
        <div
          style={tooltipStyle}
          className="pointer-events-none absolute top-0 left-0 z-20 w-[210px] border border-[var(--border-strong)] bg-[var(--bg-elevated)]/95 px-3.5 py-2.5 backdrop-blur-sm transition-opacity duration-150"
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate text-[13px] font-semibold tracking-tight text-[var(--text-primary)]">
              {hoveredMarker.city.name}
            </span>
            <span className="font-[family-name:var(--font-ibm-plex-mono)] text-[11px] tabular-clock text-[var(--text-muted)] shrink-0">
              {hoveredMarker.time.offsetString}
            </span>
          </div>
          <div className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
            {hoveredMarker.city.country}
          </div>
          <div className="mt-2 flex items-baseline justify-between border-t border-[var(--border-hairline)] pt-2">
            <span className="font-[family-name:var(--font-ibm-plex-mono)] text-[15px] font-medium tabular-clock text-[var(--text-primary)]">
              {hoveredMarker.time.hours}:{hoveredMarker.time.minutes}
              <span className="text-[var(--text-muted)]">:{hoveredMarker.time.seconds}</span>
              {hoveredMarker.time.period && (
                <span className="ml-1 text-[10px] text-[var(--text-secondary)]">
                  {hoveredMarker.time.period}
                </span>
              )}
            </span>
            <span className="text-[11px] text-[var(--text-secondary)]">
              {hoveredMarker.time.dayPhaseLabel}
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
            {hoveredMarker.time.shortDate} · {hoveredMarker.time.dayDeltaLabel}
          </div>
        </div>
      )}

      {/* Discreet bottom bar inside map frame: legend + explored coordinate + zoom controls */}
      {!ambientMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2 text-[11px] text-[var(--text-muted)] sm:px-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {inspectedPoint && inspectedSolar ? (
              <div className="flex flex-wrap items-center gap-2 text-[var(--text-secondary)]">
                <span className="font-[family-name:var(--font-ibm-plex-mono)] tabular-clock">
                  {formatCoordinates(inspectedPoint.lat, inspectedPoint.lon)}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Approx. solar time{' '}
                  <span className="font-[family-name:var(--font-ibm-plex-mono)] tabular-clock text-[var(--text-primary)]">
                    {inspectedSolar.time}
                  </span>{' '}
                  ({inspectedSolar.offsetString})
                </span>
                <button
                  type="button"
                  onClick={() => setInspectedPoint(null)}
                  className="ml-1 underline underline-offset-2 hover:text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  Solar noon at{' '}
                  <span className="font-[family-name:var(--font-ibm-plex-mono)] tabular-clock text-[var(--text-secondary)]">
                    {formatCoordinates(solarData.subsolar.lat, solarData.subsolar.lon)}
                  </span>
                </span>
                <span aria-hidden="true" className="hidden sm:inline">
                  ·
                </span>
                <span className="hidden sm:inline">
                  Click any city marker or coordinate to inspect
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onToggleTerminator}
              aria-pressed={showTerminator}
              aria-label={showTerminator ? 'Hide day and night layer' : 'Show day and night layer'}
              title={showTerminator ? 'Hide day and night layer' : 'Show day and night layer'}
              className={`inline-flex h-8 w-8 items-center justify-center border border-transparent transition-colors cursor-pointer ${
                showTerminator
                  ? 'text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]'
              }`}
            >
              {showTerminator ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={onToggleGraticule}
              aria-pressed={showGraticule}
              aria-label={showGraticule ? 'Hide coordinate grid' : 'Show coordinate grid'}
              title={showGraticule ? 'Hide coordinate grid' : 'Show coordinate grid'}
              className={`inline-flex h-8 w-8 items-center justify-center border border-transparent transition-colors cursor-pointer ${
                showGraticule
                  ? 'text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Grid2X2 className="h-3.5 w-3.5" />
            </button>
            <span className="mx-1 h-4 w-px bg-[var(--border-hairline)]" aria-hidden="true" />
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={zoomScale <= 1.01}
              aria-label="Zoom out world map"
              title="Zoom out"
              className="inline-flex h-8 w-8 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="w-10 text-center font-[family-name:var(--font-ibm-plex-mono)] text-[11px] tabular-clock text-[var(--text-secondary)]">
              {zoomScale.toFixed(1)}×
            </span>
            <button
              type="button"
              onClick={handleZoomIn}
              disabled={zoomScale >= 4.95}
              aria-label="Zoom in world map"
              title="Zoom in"
              className="inline-flex h-8 w-8 items-center justify-center text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            {isZoomed && (
              <button
                type="button"
                onClick={handleReset}
                aria-label="Reset world map view"
                title="Reset world view"
                className="ml-1 inline-flex h-8 items-center gap-1 px-2 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
