import { MapPin, ExternalLink, Navigation, Square } from 'lucide-react';
import type { LocationPayload } from '../types';
import { formatRelativeTime } from '../types';

export function LocationCard({
  location,
  isMine,
  onStopLive,
}: {
  location: LocationPayload;
  isMine: boolean;
  onStopLive?: () => void;
}) {
  const latStr = location.lat.toFixed(5);
  const lngStr = location.lng.toFixed(5);
  const mapUrl = `https://www.openstreetmap.org/?mlat=${location.lat}&mlon=${location.lng}#map=15/${location.lat}/${location.lng}`;

  // Derive deterministic subtle road/contour lines from coordinates so each location looks distinct
  const seed = Math.abs(Math.sin(location.lat * 12.9898 + location.lng * 78.233));
  const offsetX = Math.round((seed - 0.5) * 40);
  const offsetY = Math.round(((seed * 3.17) % 1 - 0.5) * 24);

  return (
    <div className="w-[260px] sm:w-[290px] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]">
      {/* Custom SVG Topographic Map Preview (zero fragile external tiles) */}
      <div className="relative h-[132px] w-full overflow-hidden bg-gradient-to-br from-emerald-50 to-sky-100 dark:from-[#0e2629] dark:to-[#0d2233]">
        <svg viewBox="0 0 300 140" className="w-full h-full" aria-hidden="true">
          <defs>
            <pattern id={`grid_${latStr.replace('.', '')}`} width="24" height="24" patternUnits="userSpaceOnUse">
              <path d="M 24 0 L 0 0 0 24" fill="none" stroke="currentColor" strokeOpacity="0.09" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="300" height="140" fill={`url(#grid_${latStr.replace('.', '')})`} className="text-sky-700 dark:text-sky-300" />
          {/* Stylised water/park contours */}
          <path
            d={`M -10 ${95 + offsetY} Q 80 ${60 - offsetY} 165 ${105 + offsetY} T 315 ${80 - offsetY} L 315 150 L -10 150 Z`}
            fill="currentColor"
            className="text-sky-300/35 dark:text-sky-500/20"
          />
          <path
            d={`M ${20 + offsetX} 0 Q ${120 + offsetX} 75 ${95 - offsetX} 145`}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            className="text-white/75 dark:text-emerald-200/25"
          />
          <path
            d={`M 0 ${58 - offsetY / 2} Q 150 ${42 + offsetY} 300 ${66 - offsetY / 2}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="text-white/70 dark:text-sky-200/25"
          />
          {/* Accuracy circle */}
          <circle
            cx="150"
            cy="68"
            r={location.isLive ? 32 : 20}
            fill="var(--accent-blue)"
            fillOpacity="0.14"
            stroke="var(--accent-blue)"
            strokeOpacity="0.45"
            strokeWidth="1.2"
          />
          {location.isLive && (
            <circle
              cx="150"
              cy="68"
              r="18"
              fill="var(--accent-green)"
              fillOpacity="0.18"
              stroke="var(--accent-green)"
              strokeOpacity="0.55"
              strokeWidth="1.2"
            />
          )}
        </svg>

        {/* Pin Marker */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="flex flex-col items-center -mt-3">
            <div className="w-8 h-8 rounded-full accent-gradient-bg text-white flex items-center justify-center shadow-md ring-4 ring-white/80 dark:ring-[#0e1a24]/80">
              {location.isLive ? <Navigation className="w-4 h-4" /> : <MapPin className="w-4 h-4" />}
            </div>
          </div>
        </div>

        {/* Live indicator only when actively streaming */}
        <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-[var(--bg-surface)]/92 backdrop-blur-sm border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-primary)] flex items-center gap-1.5">
          {location.isLive && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />}
          <span>{location.isLive ? 'Live location' : 'Location snapshot'}</span>
        </div>
      </div>

      <div className="p-3 space-y-2">
        <div>
          <p className="text-sm font-semibold truncate">{location.label || 'Shared Location'}</p>
          <p className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] mt-0.5">
            {latStr}, {lngStr}
            {location.accuracy ? ` · ±${Math.round(location.accuracy)}m` : ''}
            {' · '}
            {formatRelativeTime(location.updatedAt)}
          </p>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <a
            href={mapUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 min-h-[34px] px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface-muted)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <span>Open map</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          {isMine && location.isLive && onStopLive && (
            <button
              type="button"
              onClick={onStopLive}
              className="min-h-[34px] px-2.5 rounded-lg border border-rose-300 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/35 text-xs font-medium text-rose-700 dark:text-rose-200 inline-flex items-center justify-center gap-1 hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>Stop</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
