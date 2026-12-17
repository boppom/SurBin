import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  DiversionState,
  IndexDiversionDaySummary,
  IndexDivergencePayload,
} from '../types/screener';

interface IndexDivergenceCardProps {
  data: IndexDivergencePayload | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

function formatDiversionLabel(state: DiversionState): string {
  switch (state) {
    case 'NIFTY_GREEN_BNF_RED':
      return 'DIVERSION · NIFTY GREEN / BNF RED';
    case 'NIFTY_RED_BNF_GREEN':
      return 'DIVERSION · NIFTY RED / BNF GREEN';
    case 'BOTH_GREEN':
      return 'ALIGNED · BOTH GREEN';
    case 'BOTH_RED':
      return 'ALIGNED · BOTH RED';
    default:
      return 'FLAT · NEUTRAL';
  }
}

function formatSignedNumber(val: number, decimals = 2): string {
  const abs = Math.abs(val).toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  if (val > 0) return `+${abs}`;
  if (val < 0) return `-${abs}`;
  return abs;
}

function formatSignedPct(val: number): string {
  const abs = Math.abs(val).toFixed(2);
  if (val > 0) return `+${abs}%`;
  if (val < 0) return `-${abs}%`;
  return `0.00%`;
}

export const IndexDivergenceCard: React.FC<IndexDivergenceCardProps> = ({
  data,
  loading,
  error,
  onRefresh,
}) => {
  const days = data?.days ?? [];
  const [selectedDayKey, setSelectedDayKey] = useState<string>('');
  const [showTickLog, setShowTickLog] = useState<boolean>(false);
  const [tickFilter, setTickFilter] = useState<'DIVERSION' | 'ALL'>('DIVERSION');

  useEffect(() => {
    if (days.length > 0 && !days.some((d) => d.dayKey === selectedDayKey)) {
      setSelectedDayKey(days[0].dayKey);
    }
  }, [days, selectedDayKey]);

  const selectedDay: IndexDiversionDaySummary | null = useMemo(() => {
    if (days.length === 0) return null;
    return days.find((d) => d.dayKey === selectedDayKey) ?? days[0];
  }, [days, selectedDayKey]);

  const activeDaySummary = days[0] ?? null;
  const liveTick = data?.latestTick ?? null;
  const isLiveDivergent = Boolean(liveTick?.isDivergent);

  const diversionSegments = useMemo(() => {
    if (!selectedDay) return [];
    return selectedDay.segments.filter((s) => s.isDivergent);
  }, [selectedDay]);

  const filteredTicks = useMemo(() => {
    if (!selectedDay) return [];
    const base =
      tickFilter === 'DIVERSION'
        ? selectedDay.ticks.filter((t) => t.isDivergent)
        : selectedDay.ticks;
    return [...base].reverse();
  }, [selectedDay, tickFilter]);

  const handleExportDayCsv = () => {
    if (!selectedDay) return;
    const headers = [
      'Date',
      'TimeIST',
      'NiftySpot',
      'NiftyPrevClose',
      'NiftyChange',
      'NiftyChangePct',
      'NiftyColor',
      'BankNiftySpot',
      'BankNiftyPrevClose',
      'BankNiftyChange',
      'BankNiftyChangePct',
      'BankNiftyColor',
      'DiversionAlert',
    ];
    const rows = selectedDay.ticks.map((t) =>
      [
        selectedDay.dayKey,
        t.hhmm,
        t.niftySpot.toFixed(2),
        selectedDay.niftyPrevClose.toFixed(2),
        t.niftyChange.toFixed(2),
        t.niftyChangePct.toFixed(2),
        t.niftyColor,
        t.bankNiftySpot.toFixed(2),
        selectedDay.bankNiftyPrevClose.toFixed(2),
        t.bankNiftyChange.toFixed(2),
        t.bankNiftyChangePct.toFixed(2),
        t.bankNiftyColor,
        t.diversionState,
      ].join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nifty_banknifty_ticks_${selectedDay.dayKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const containerTone = isLiveDivergent
    ? 'bg-amber-50/70 border-amber-300'
    : 'bg-white border-slate-200';

  return (
    <section
      aria-label="NIFTY 50 vs BANK NIFTY 5-Day Spot Divergence Monitor"
      className={`rounded-lg border p-3 sm:p-4 space-y-3 ${containerTone}`}
    >
      {/* Top Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono font-bold whitespace-nowrap ${
              isLiveDivergent
                ? 'bg-amber-700 text-white'
                : liveTick?.diversionState === 'BOTH_GREEN'
                  ? 'bg-emerald-700 text-white'
                  : liveTick?.diversionState === 'BOTH_RED'
                    ? 'bg-red-700 text-white'
                    : 'bg-slate-700 text-white'
            }`}
          >
            {isLiveDivergent ? (
              <AlertTriangle className="w-3.5 h-3.5" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            <span>
              {liveTick
                ? formatDiversionLabel(liveTick.diversionState)
                : loading
                  ? 'LOADING 5D TICKS'
                  : 'INDEX DIVERSION'}
            </span>
          </span>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-semibold text-slate-900">
              NIFTY 50 vs BANK NIFTY Diversion
            </span>
            <span className="text-slate-400" aria-hidden="true">
              ·
            </span>
            <span className="font-mono tabular-nums text-slate-600">
              Today + Last 4 Days (1m Spot vs Prev Close till 15:30)
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? 'Syncing...' : 'Refresh Ticks'}</span>
          </button>

          {selectedDay && (
            <button
              type="button"
              onClick={() => setShowTickLog((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>{showTickLog ? 'Hide Tick Spot Log' : 'Tick-by-Tick Spot Log'}</span>
              {showTickLog ? (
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
          <span>Unable to load 5-day NIFTY vs BANK NIFTY spot ticks: {error}</span>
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
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-20 rounded-md border border-slate-200 bg-white/90 animate-pulse"
            />
          ))}
        </div>
      )}

      {/* Live / Latest Index Comparison Row */}
      {activeDaySummary && liveTick && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 font-mono tabular-nums">
          <div className="bg-white/90 border border-slate-200 rounded-md px-3 py-2">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span className="font-sans font-semibold text-slate-700">
                NIFTY 50 Spot ({liveTick.hhmm} IST)
              </span>
              <span
                className={`inline-flex items-center gap-1 font-bold ${
                  liveTick.niftyColor === 'GREEN' ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {liveTick.niftyColor === 'GREEN' ? (
                  <TrendingUp className="w-3 h-3" />
                ) : (
                  <TrendingDown className="w-3 h-3" />
                )}
                <span>{liveTick.niftyColor}</span>
              </span>
            </div>
            <p className="text-base sm:text-lg font-extrabold text-slate-900 mt-0.5">
              ₹{liveTick.niftySpot.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              <span
                className={`ml-2 text-xs font-bold ${
                  liveTick.niftyColor === 'GREEN' ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {formatSignedNumber(liveTick.niftyChange)} ({formatSignedPct(liveTick.niftyChangePct)})
              </span>
            </p>
            <p className="text-[11px] text-slate-500">
              Prev Close ₹{activeDaySummary.niftyPrevClose.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>

          <div className="bg-white/90 border border-slate-200 rounded-md px-3 py-2">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span className="font-sans font-semibold text-slate-700">
                BANK NIFTY Spot ({liveTick.hhmm} IST)
              </span>
              <span
                className={`inline-flex items-center gap-1 font-bold ${
                  liveTick.bankNiftyColor === 'GREEN' ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {liveTick.bankNiftyColor === 'GREEN' ? (
                  <TrendingUp className="w-3 h-3" />
                ) : (
                  <TrendingDown className="w-3 h-3" />
                )}
                <span>{liveTick.bankNiftyColor}</span>
              </span>
            </div>
            <p className="text-base sm:text-lg font-extrabold text-slate-900 mt-0.5">
              ₹{liveTick.bankNiftySpot.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              <span
                className={`ml-2 text-xs font-bold ${
                  liveTick.bankNiftyColor === 'GREEN' ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {formatSignedNumber(liveTick.bankNiftyChange)} ({formatSignedPct(liveTick.bankNiftyChangePct)})
              </span>
            </p>
            <p className="text-[11px] text-slate-500">
              Prev Close ₹{activeDaySummary.bankNiftyPrevClose.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>

          <div className="bg-white/90 border border-slate-200 rounded-md px-3 py-2">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span className="font-sans font-semibold text-slate-700">
                {activeDaySummary.label} Diversion Alert
              </span>
              <span className="text-slate-500">{data?.lastUpdatedIst}</span>
            </div>
            <p
              className={`text-sm sm:text-base font-extrabold mt-0.5 ${
                isLiveDivergent ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {activeDaySummary.diversionTicks} / {activeDaySummary.totalTicks} ticks in Alert
            </p>
            <p className="text-[11px] text-slate-600">
              N+ / B-: {activeDaySummary.niftyGreenBnfRedTicks}m · N- / B+: {activeDaySummary.niftyRedBnfGreenTicks}m
            </p>
          </div>
        </div>
      )}

      {/* 5-Day Selector Strip (Today + Last 4 Days) */}
      {days.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {days.map((day) => {
            const isSelected = selectedDay?.dayKey === day.dayKey;
            const nGreen = day.niftyColor === 'GREEN';
            const bGreen = day.bankNiftyColor === 'GREEN';
            return (
              <button
                key={day.dayKey}
                type="button"
                onClick={() => {
                  setSelectedDayKey(day.dayKey);
                  setShowTickLog(true);
                }}
                className={`text-left rounded-md border px-2.5 py-2 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-slate-900 text-white border-slate-900'
                    : day.hadDiversion
                      ? 'bg-white/90 border-amber-300 hover:bg-amber-50/70 text-slate-900'
                      : 'bg-white/90 border-slate-200 hover:bg-slate-50 text-slate-900'
                }`}
              >
                <div className="flex items-center justify-between gap-1 text-[11px]">
                  <span className="font-semibold truncate">{day.label}</span>
                  <span
                    className={`font-mono font-bold shrink-0 ${
                      day.hadDiversion
                        ? isSelected
                          ? 'text-amber-300'
                          : 'text-amber-700'
                        : isSelected
                          ? 'text-emerald-300'
                          : 'text-slate-500'
                    }`}
                  >
                    {day.hadDiversion
                      ? `${day.diversionTicks}m Alert`
                      : '0m Alert'}
                  </span>
                </div>

                <div className="mt-1 flex items-center justify-between gap-1 text-[11px] font-mono tabular-nums">
                  <span
                    className={
                      isSelected
                        ? nGreen
                          ? 'text-emerald-300'
                          : 'text-red-300'
                        : nGreen
                          ? 'text-emerald-700 font-semibold'
                          : 'text-red-700 font-semibold'
                    }
                  >
                    N {formatSignedPct(day.niftyChangePct)}
                  </span>
                  <span
                    className={
                      isSelected
                        ? bGreen
                          ? 'text-emerald-300'
                          : 'text-red-300'
                        : bGreen
                          ? 'text-emerald-700 font-semibold'
                          : 'text-red-700 font-semibold'
                    }
                  >
                    B {formatSignedPct(day.bankNiftyChangePct)}
                  </span>
                </div>

                <p
                  className={`mt-1 text-[10px] font-mono truncate ${
                    isSelected ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {day.closedInDiversion
                    ? day.isToday
                      ? 'Live: IN DIVERSION'
                      : 'Close: IN DIVERSION'
                    : day.hadDiversion
                      ? 'Intraday Diversion'
                      : 'Aligned All Day'}
                </p>
              </button>
            );
          })}
        </div>
      )}

      {/* Selected Day Alert Summary Bar (Always Visible) */}
      {selectedDay && (
        <div className="bg-white/90 border border-slate-200 rounded-md px-3 py-2 text-xs space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-900">
                {selectedDay.label} ({selectedDay.dayKey}) Alert Windows:
              </span>
              <span className="font-mono tabular-nums text-[11px] text-slate-600">
                NIFTY {selectedDay.niftyCloseOrLive.toLocaleString('en-IN', { minimumFractionDigits: 2 })} ({formatSignedPct(selectedDay.niftyChangePct)}) · BANK NIFTY {selectedDay.bankNiftyCloseOrLive.toLocaleString('en-IN', { minimumFractionDigits: 2 })} ({formatSignedPct(selectedDay.bankNiftyChangePct)})
              </span>
            </div>
            <span
              className={`font-mono font-bold text-[11px] ${
                selectedDay.hadDiversion ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {selectedDay.hadDiversion
                ? `${diversionSegments.length} Alert Window${diversionSegments.length > 1 ? 's' : ''} · ${selectedDay.diversionTicks}/${selectedDay.totalTicks} ticks`
                : `Aligned (${selectedDay.totalTicks}/${selectedDay.totalTicks} ticks)`}
            </span>
          </div>

          {diversionSegments.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 font-mono tabular-nums text-[11px]">
              {diversionSegments.slice(0, 8).map((seg, idx) => (
                <span
                  key={`${seg.fromTime}-${seg.toTime}-${idx}`}
                  className="px-2 py-0.5 rounded border border-amber-300 bg-amber-50 text-amber-900"
                >
                  {seg.fromTime}–{seg.toTime} ({seg.tickCount}m ·{' '}
                  {seg.state === 'NIFTY_GREEN_BNF_RED' ? 'N+ / B-' : 'N- / B+'})
                </span>
              ))}
              {diversionSegments.length > 8 && (
                <button
                  type="button"
                  onClick={() => setShowTickLog(true)}
                  className="px-2 py-0.5 text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  +{diversionSegments.length - 8} more windows
                </button>
              )}
            </div>
          ) : (
            <p className="text-[11px] text-slate-600 font-mono">
              No divergence occurred between 09:15 and 15:30 IST — both indices stayed {selectedDay.currentOrCloseState === 'BOTH_GREEN' ? 'GREEN' : 'RED'} together.
            </p>
          )}
        </div>
      )}

      {/* Expandable 1-Minute Tick-by-Tick Spot Log */}
      {showTickLog && selectedDay && (
        <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-3 py-2.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 p-0.5 bg-slate-200/80 rounded-md">
              <button
                type="button"
                onClick={() => setTickFilter('DIVERSION')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                  tickFilter === 'DIVERSION'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Diversion Alerts Only ({selectedDay.diversionTicks})
              </button>
              <button
                type="button"
                onClick={() => setTickFilter('ALL')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                  tickFilter === 'ALL'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All 1m Ticks ({selectedDay.totalTicks})
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportDayCsv}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3 h-3" />
              <span>Export {selectedDay.dayKey} CSV</span>
            </button>
          </div>

          {filteredTicks.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-500">
              No diversion alert ticks recorded on {selectedDay.label}. Switch to &ldquo;All 1m Ticks&rdquo; to inspect minute-by-minute prices.
            </div>
          ) : (
            <>
              {/* Mobile Stacked Tick Cards */}
              <div className="md:hidden max-h-80 overflow-y-auto divide-y divide-slate-100">
                {filteredTicks.map((t) => (
                  <div
                    key={`mob-tk-${t.dayKey}-${t.hhmm}`}
                    className={`p-3 space-y-1.5 text-xs ${
                      t.isDivergent ? 'bg-amber-50/40' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-900">{t.hhmm} IST</span>
                      <span
                        className={`font-mono font-bold text-[11px] ${
                          t.isDivergent
                            ? 'text-amber-700'
                            : t.diversionState === 'BOTH_GREEN'
                              ? 'text-emerald-700'
                              : 'text-red-700'
                        }`}
                      >
                        {formatDiversionLabel(t.diversionState)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 font-mono tabular-nums text-[11px]">
                      <span className={t.niftyColor === 'GREEN' ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
                        NIFTY ₹{t.niftySpot.toFixed(2)} ({formatSignedPct(t.niftyChangePct)})
                      </span>
                      <span className={t.bankNiftyColor === 'GREEN' ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
                        BNF ₹{t.bankNiftySpot.toFixed(2)} ({formatSignedPct(t.bankNiftyChangePct)})
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Dense Tick Table */}
              <div className="hidden md:block max-h-80 overflow-y-auto overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                    <tr>
                      <th className="py-2 px-3">Time (IST)</th>
                      <th className="py-2 px-3 text-right">NIFTY 50 Spot</th>
                      <th className="py-2 px-3 text-right">NIFTY vs Prev Close</th>
                      <th className="py-2 px-3 text-right">BANK NIFTY Spot</th>
                      <th className="py-2 px-3 text-right">BNF vs Prev Close</th>
                      <th className="py-2 px-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs font-mono tabular-nums">
                    {filteredTicks.map((t) => (
                      <tr
                        key={`tk-${t.dayKey}-${t.hhmm}`}
                        className={t.isDivergent ? 'bg-amber-50/40' : 'hover:bg-slate-50/70'}
                      >
                        <td className="py-1.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                          {t.hhmm}
                        </td>
                        <td className="py-1.5 px-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                          ₹{t.niftySpot.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td
                          className={`py-1.5 px-3 text-right font-semibold whitespace-nowrap ${
                            t.niftyColor === 'GREEN' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {formatSignedNumber(t.niftyChange)} ({formatSignedPct(t.niftyChangePct)}) {t.niftyColor}
                        </td>
                        <td className="py-1.5 px-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                          ₹{t.bankNiftySpot.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td
                          className={`py-1.5 px-3 text-right font-semibold whitespace-nowrap ${
                            t.bankNiftyColor === 'GREEN' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {formatSignedNumber(t.bankNiftyChange)} ({formatSignedPct(t.bankNiftyChangePct)}) {t.bankNiftyColor}
                        </td>
                        <td
                          className={`py-1.5 px-3 text-right font-bold whitespace-nowrap ${
                            t.isDivergent
                              ? 'text-amber-700'
                              : t.diversionState === 'BOTH_GREEN'
                                ? 'text-emerald-700'
                                : 'text-red-700'
                          }`}
                        >
                          {formatDiversionLabel(t.diversionState)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
};
