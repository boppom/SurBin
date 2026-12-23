import React, { useMemo, useState } from 'react';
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
  const [showTickLog, setShowTickLog] = useState<boolean>(false);
  const [tickFilter, setTickFilter] = useState<'DIVERSION' | 'ALL'>('DIVERSION');

  const selectedDay: IndexDiversionDaySummary | null = days[0] ?? null;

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
      aria-label="NIFTY 50 vs BANK NIFTY Current Day Spot Divergence Monitor"
      className={`rounded-lg border p-3 space-y-2.5 h-full flex flex-col justify-between ${containerTone}`}
    >
      <div className="space-y-2.5">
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
                    ? 'LOADING TODAY TICKS'
                    : 'INDEX DIVERSION'}
              </span>
            </span>

            <span className="text-xs font-semibold text-slate-900">
              Both Index &amp; Diversion
            </span>
            {data?.lastUpdatedIst && (
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                ({data.lastUpdatedIst})
              </span>
            )}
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

            {selectedDay && (
              <button
                type="button"
                onClick={() => setShowTickLog((v) => !v)}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>{showTickLog ? 'Hide Ticks' : 'Tick Log'}</span>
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
            <span>Unable to load today&apos;s NIFTY vs BANK NIFTY spot ticks: {error}</span>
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="h-20 rounded-md border border-slate-200 bg-white/90 animate-pulse"
              />
            ))}
          </div>
        )}

        {/* Both Indices Side-by-Side (NIFTY 50 + BANK NIFTY) */}
        {activeDaySummary && liveTick && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono tabular-nums">
            <div className="bg-white/90 border border-slate-200 rounded-md px-3 py-2">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span className="font-sans font-semibold text-slate-700">
                  NIFTY 50 ({liveTick.hhmm})
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-bold ${
                    liveTick.niftyColor === 'GREEN'
                      ? 'text-emerald-700'
                      : liveTick.niftyColor === 'RED'
                        ? 'text-red-700'
                        : 'text-slate-600'
                  }`}
                >
                  {liveTick.niftyColor === 'GREEN' ? (
                    <TrendingUp className="w-3 h-3" />
                  ) : liveTick.niftyColor === 'RED' ? (
                    <TrendingDown className="w-3 h-3" />
                  ) : null}
                  <span>{liveTick.niftyColor}</span>
                </span>
              </div>
              <p className="text-base font-extrabold text-slate-900 mt-0.5">
                ₹{liveTick.niftySpot.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <div className="flex items-center justify-between gap-2 text-[11px] mt-0.5">
                <span
                  className={`font-bold ${
                    liveTick.niftyColor === 'GREEN'
                      ? 'text-emerald-700'
                      : liveTick.niftyColor === 'RED'
                        ? 'text-red-700'
                        : 'text-slate-600'
                  }`}
                >
                  {formatSignedNumber(liveTick.niftyChange)} ({formatSignedPct(liveTick.niftyChangePct)})
                </span>
                <span className="text-slate-500">
                  Prev ₹{activeDaySummary.niftyPrevClose.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            <div className="bg-white/90 border border-slate-200 rounded-md px-3 py-2">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span className="font-sans font-semibold text-slate-700">
                  BANK NIFTY ({liveTick.hhmm})
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-bold ${
                    liveTick.bankNiftyColor === 'GREEN'
                      ? 'text-emerald-700'
                      : liveTick.bankNiftyColor === 'RED'
                        ? 'text-red-700'
                        : 'text-slate-600'
                  }`}
                >
                  {liveTick.bankNiftyColor === 'GREEN' ? (
                    <TrendingUp className="w-3 h-3" />
                  ) : liveTick.bankNiftyColor === 'RED' ? (
                    <TrendingDown className="w-3 h-3" />
                  ) : null}
                  <span>{liveTick.bankNiftyColor}</span>
                </span>
              </div>
              <p className="text-base font-extrabold text-slate-900 mt-0.5">
                ₹{liveTick.bankNiftySpot.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <div className="flex items-center justify-between gap-2 text-[11px] mt-0.5">
                <span
                  className={`font-bold ${
                    liveTick.bankNiftyColor === 'GREEN'
                      ? 'text-emerald-700'
                      : liveTick.bankNiftyColor === 'RED'
                        ? 'text-red-700'
                        : 'text-slate-600'
                  }`}
                >
                  {formatSignedNumber(liveTick.bankNiftyChange)} ({formatSignedPct(liveTick.bankNiftyChangePct)})
                </span>
                <span className="text-slate-500">
                  Prev ₹{activeDaySummary.bankNiftyPrevClose.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Current Day Diversion Status & Alert Windows */}
      {selectedDay && (
        <div className="bg-white/90 border border-slate-200 rounded-md px-3 py-2 text-xs space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-900">
              {selectedDay.label} Diversion Status
            </span>
            <span
              className={`font-mono tabular-nums font-bold text-[11px] ${
                selectedDay.hadDiversion ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {selectedDay.diversionTicks} / {selectedDay.totalTicks} ticks in Alert (N+/B-: {selectedDay.niftyGreenBnfRedTicks}m · N-/B+: {selectedDay.niftyRedBnfGreenTicks}m)
            </span>
          </div>

          {diversionSegments.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 font-mono tabular-nums text-[11px]">
              {diversionSegments.slice(0, 6).map((seg, idx) => (
                <span
                  key={`${seg.fromTime}-${seg.toTime}-${idx}`}
                  className="px-2 py-0.5 rounded border border-amber-300 bg-amber-50 text-amber-900"
                >
                  {seg.fromTime}–{seg.toTime} ({seg.tickCount}m ·{' '}
                  {seg.state === 'NIFTY_GREEN_BNF_RED' ? 'N+/B-' : 'N-/B+'})
                </span>
              ))}
              {diversionSegments.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowTickLog(true)}
                  className="px-2 py-0.5 text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  +{diversionSegments.length - 6} more
                </button>
              )}
            </div>
          ) : (
            <p className="text-[11px] text-slate-600 font-mono">
              {selectedDay.currentOrCloseState === 'BOTH_GREEN'
                ? 'Aligned since 09:15 IST — both indices are GREEN together.'
                : selectedDay.currentOrCloseState === 'BOTH_RED'
                  ? 'Aligned since 09:15 IST — both indices are RED together.'
                  : 'No diversion recorded since 09:15 IST.'}
            </p>
          )}
        </div>
      )}

      {/* Expandable 1-Minute Tick-by-Tick Spot Log */}
      {showTickLog && selectedDay && (
        <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 p-0.5 bg-slate-200/80 rounded-md">
              <button
                type="button"
                onClick={() => setTickFilter('DIVERSION')}
                className={`px-2 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                  tickFilter === 'DIVERSION'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Alerts ({selectedDay.diversionTicks})
              </button>
              <button
                type="button"
                onClick={() => setTickFilter('ALL')}
                className={`px-2 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                  tickFilter === 'ALL'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Ticks ({selectedDay.totalTicks})
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportDayCsv}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3 h-3" />
              <span>CSV</span>
            </button>
          </div>

          {filteredTicks.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-500">
              No diversion alert ticks recorded today. Switch to &ldquo;All Ticks&rdquo; to inspect minute-by-minute prices.
            </div>
          ) : (
            <>
              {/* Mobile & Compact Card List */}
              <div className="md:hidden max-h-64 overflow-y-auto divide-y divide-slate-100">
                {filteredTicks.map((t) => (
                  <div
                    key={`mob-tk-${t.dayKey}-${t.hhmm}`}
                    className={`p-2.5 space-y-1 text-xs ${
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
                        N ₹{t.niftySpot.toFixed(2)} ({formatSignedPct(t.niftyChangePct)})
                      </span>
                      <span className={t.bankNiftyColor === 'GREEN' ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
                        B ₹{t.bankNiftySpot.toFixed(2)} ({formatSignedPct(t.bankNiftyChangePct)})
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Compact Table */}
              <div className="hidden md:block max-h-64 overflow-y-auto overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                    <tr>
                      <th className="py-1.5 px-2.5">Time</th>
                      <th className="py-1.5 px-2.5 text-right">NIFTY 50</th>
                      <th className="py-1.5 px-2.5 text-right">BANK NIFTY</th>
                      <th className="py-1.5 px-2.5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-[11px] font-mono tabular-nums">
                    {filteredTicks.map((t) => (
                      <tr
                        key={`tk-${t.dayKey}-${t.hhmm}`}
                        className={t.isDivergent ? 'bg-amber-50/40' : 'hover:bg-slate-50/70'}
                      >
                        <td className="py-1.5 px-2.5 font-semibold text-slate-900 whitespace-nowrap">
                          {t.hhmm}
                        </td>
                        <td
                          className={`py-1.5 px-2.5 text-right font-semibold whitespace-nowrap ${
                            t.niftyColor === 'GREEN' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          ₹{t.niftySpot.toFixed(2)} ({formatSignedPct(t.niftyChangePct)})
                        </td>
                        <td
                          className={`py-1.5 px-2.5 text-right font-semibold whitespace-nowrap ${
                            t.bankNiftyColor === 'GREEN' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          ₹{t.bankNiftySpot.toFixed(2)} ({formatSignedPct(t.bankNiftyChangePct)})
                        </td>
                        <td
                          className={`py-1.5 px-2.5 text-right font-bold whitespace-nowrap ${
                            t.isDivergent
                              ? 'text-amber-700'
                              : t.diversionState === 'BOTH_GREEN'
                                ? 'text-emerald-700'
                                : 'text-red-700'
                          }`}
                        >
                          {t.diversionState === 'NIFTY_GREEN_BNF_RED'
                            ? 'DIV N+/B-'
                            : t.diversionState === 'NIFTY_RED_BNF_GREEN'
                              ? 'DIV N-/B+'
                              : t.diversionState === 'BOTH_GREEN'
                                ? 'BOTH GREEN'
                                : 'BOTH RED'}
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
