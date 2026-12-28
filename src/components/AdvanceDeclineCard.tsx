import React, { useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { AdvanceDeclinePayload, BreadthIndexEntry } from '../types/screener';

interface AdvanceDeclineCardProps {
  data: AdvanceDeclinePayload | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

function formatRatio(entry: BreadthIndexEntry): string {
  if (entry.adRatio === null) return 'ALL ▲';
  return entry.adRatio.toFixed(2);
}

function formatSignedPct(val: number): string {
  const abs = Math.abs(val).toFixed(2);
  if (val > 0) return `+${abs}%`;
  if (val < 0) return `-${abs}%`;
  return '0.00%';
}

const BreadthTile: React.FC<{ entry: BreadthIndexEntry; compact?: boolean }> = ({
  entry,
  compact = false,
}) => {
  const unchPct = Math.max(0, 100 - entry.advancePct - entry.declinePct);
  const net = entry.advances - entry.declines;

  return (
    <div className="bg-white/95 border border-slate-200 rounded-md px-2.5 py-2 space-y-1.5 font-mono tabular-nums">
      <div className="flex items-center justify-between gap-1 text-[10.5px]">
        <span className="font-sans font-bold text-slate-800 truncate">{entry.label}</span>
        <span
          className={`font-bold whitespace-nowrap ${
            entry.percentChange > 0
              ? 'text-emerald-700'
              : entry.percentChange < 0
                ? 'text-red-700'
                : 'text-slate-600'
          }`}
        >
          {formatSignedPct(entry.percentChange)}
        </span>
      </div>

      <div className="flex items-baseline justify-between gap-1">
        <div className={`flex items-baseline gap-1 font-extrabold ${compact ? 'text-xs' : 'text-sm'}`}>
          <span className="text-emerald-700">{entry.advances}</span>
          <span className="text-slate-400 font-normal">/</span>
          <span className="text-red-700">{entry.declines}</span>
        </div>
        <span
          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
            entry.sentiment === 'BULLISH'
              ? 'bg-emerald-50 text-emerald-700'
              : entry.sentiment === 'BEARISH'
                ? 'bg-red-50 text-red-700'
                : 'bg-slate-100 text-slate-700'
          }`}
        >
          {formatRatio(entry)}x
        </span>
      </div>

      {/* Stacked Advance / Unchanged / Decline Bar */}
      <div
        className="w-full h-1.5 rounded-full overflow-hidden flex bg-slate-100"
        aria-label={`${entry.label}: ${entry.advances} advances, ${entry.unchanged} unchanged, ${entry.declines} declines`}
      >
        <div
          className="bg-emerald-500 h-full transition-all duration-300"
          style={{ width: `${entry.advancePct}%` }}
        />
        {unchPct > 0 && (
          <div
            className="bg-slate-300 h-full transition-all duration-300"
            style={{ width: `${unchPct}%` }}
          />
        )}
        <div
          className="bg-red-500 h-full transition-all duration-300"
          style={{ width: `${entry.declinePct}%` }}
        />
      </div>

      <div className="flex items-center justify-between text-[10px] text-slate-500">
        <span>
          Net:{' '}
          <strong className={net > 0 ? 'text-emerald-700' : net < 0 ? 'text-red-700' : 'text-slate-700'}>
            {net > 0 ? `+${net}` : net}
          </strong>
        </span>
        <span>Unch {entry.unchanged}</span>
      </div>
    </div>
  );
};

export const AdvanceDeclineCard: React.FC<AdvanceDeclineCardProps> = ({
  data,
  loading,
  error,
  onRefresh,
}) => {
  const [showSectors, setShowSectors] = useState(false);

  const indices = data?.indices ?? [];
  const sectors = data?.sectors ?? [];
  const primaryBreadth =
    indices.find((i) => i.key === 'NIFTY_TOTAL') ??
    indices.find((i) => i.key === 'NIFTY_500') ??
    indices[0] ??
    null;

  const badgeLabel = primaryBreadth
    ? primaryBreadth.sentiment === 'BULLISH'
      ? `POSITIVE BREADTH · ${primaryBreadth.label}`
      : primaryBreadth.sentiment === 'BEARISH'
        ? `WEAK BREADTH · ${primaryBreadth.label}`
        : `MIXED BREADTH · ${primaryBreadth.label}`
    : loading
      ? 'LOADING BREADTH'
      : 'ADVANCE / DECLINE';

  return (
    <section
      aria-label="Live NSE Advance Decline Market Breadth"
      className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono font-bold whitespace-nowrap ${
              primaryBreadth?.sentiment === 'BULLISH'
                ? 'bg-emerald-700 text-white'
                : primaryBreadth?.sentiment === 'BEARISH'
                  ? 'bg-red-700 text-white'
                  : 'bg-slate-700 text-white'
            }`}
          >
            {primaryBreadth?.sentiment === 'BULLISH' ? (
              <TrendingUp className="w-3.5 h-3.5" />
            ) : primaryBreadth?.sentiment === 'BEARISH' ? (
              <TrendingDown className="w-3.5 h-3.5" />
            ) : (
              <Activity className="w-3.5 h-3.5" />
            )}
            <span>{badgeLabel}</span>
          </span>

          <span className="text-xs font-semibold text-slate-900">
            Live Advance / Decline
          </span>

          {data?.exchangeTimestamp ? (
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              (NSE {data.exchangeTimestamp})
            </span>
          ) : data?.lastUpdatedIst ? (
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              ({data.lastUpdatedIst})
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Syncing' : 'Refresh'}</span>
          </button>

          {sectors.length > 0 && (
            <button
              type="button"
              onClick={() => setShowSectors((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>{showSectors ? 'Hide Sectors' : `Sectors (${sectors.length})`}</span>
              {showSectors ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {error && !data && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 flex items-center justify-between gap-2">
          <span>Unable to load live Advance / Decline breadth: {error}</span>
          <button
            type="button"
            onClick={onRefresh}
            className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-red-300 rounded hover:bg-red-100 cursor-pointer whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !data && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-20 rounded-md border border-slate-200 bg-slate-50 animate-pulse"
            />
          ))}
        </div>
      )}

      {indices.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {indices.map((entry) => (
            <BreadthTile key={entry.key} entry={entry} />
          ))}
        </div>
      )}

      {showSectors && sectors.length > 0 && (
        <div className="pt-2 border-t border-slate-200 space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-600">
            Sectoral Advance / Decline Breakdown
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            {sectors.map((entry) => (
              <BreadthTile key={entry.key} entry={entry} compact />
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
