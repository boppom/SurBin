import React, { useMemo, useState } from 'react';
import {
  Download,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  MultiScannerBacktestSummary,
  ScannerBacktestName,
  ScannerSixMonthReport,
} from '../types/screener';
import { CopyStrikeButton } from './CopyStrikeButton';
import { calcCapitalPct, formatSignedPct } from '../utils/screenerEngine';

interface BacktestDataMeta {
  sourceLabel: string;
  real15mCount: number;
  expanded60mCount: number;
  loading: boolean;
  error: string | null;
}

interface BtstBacktestMeta {
  sourceLabel: string;
  barCount: number;
  tradingDays: number;
  fromDate: string;
  toDate: string;
  loading: boolean;
  error: string | null;
}

interface BacktestViewProps {
  multiSummary: MultiScannerBacktestSummary;
  selectedScanner: ScannerBacktestName;
  onSelectScanner: (scanner: ScannerBacktestName) => void;
  applyRegimeGate: boolean;
  onToggleRegimeGate: () => void;
  dataMeta: BacktestDataMeta;
  btstMeta?: BtstBacktestMeta;
  onRefreshSixMonth: () => void;
}

function formatScannerDisplayName(name: ScannerBacktestName): string {
  if (name === 'BTST (3:15 PM)') return 'BTST (3:20 PM · 5m)';
  if (name === 'RSI(4)/WMA(21)') return 'RSI(4)/WMA(21) (1h)';
  return name;
}

const SCANNER_ORDER: ScannerBacktestName[] = [
  'RSI(4)/WMA(21)',
  'BTST (3:15 PM)',
  'Keltner (50,1)',
  'EMA+ST',
];

const SCANNER_META: Record<
  ScannerBacktestName,
  {
    color: string;
    badgeBg: string;
    borderActive: string;
    shortDescription: string;
  }
> = {
  'RSI(4)/WMA(21)': {
    color: '#7C3AED',
    badgeBg: 'bg-violet-50 text-violet-800 border-violet-200',
    borderActive: 'border-violet-600 ring-2 ring-violet-500/20',
    shortDescription: '1-hour spot armed candle → ATM+1 CE / ATM-1 PE Option VWAP (±₹2) touch entry [spot ignored].',
  },
  'BTST (3:15 PM)': {
    color: '#D97706',
    badgeBg: 'bg-amber-50 text-amber-800 border-amber-200',
    borderActive: 'border-amber-600 ring-2 ring-amber-500/20',
    shortDescription: '5m closing-window (after 3:20 PM IST) overnight momentum scanner for NIFTY ATM options.',
  },
  'Keltner (50,1)': {
    color: '#059669',
    badgeBg: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    borderActive: 'border-emerald-600 ring-2 ring-emerald-500/20',
    shortDescription: 'Intraday volatility-channel breakout scanner with volume confirmation.',
  },
  'EMA+ST': {
    color: '#2563EB',
    badgeBg: 'bg-blue-50 text-blue-800 border-blue-200',
    borderActive: 'border-blue-600 ring-2 ring-blue-500/20',
    shortDescription: 'Intraday moving-average & dual SuperTrend trend-following scanner.',
  },
};

function formatInrSigned(val: number): string {
  const abs = Math.abs(val).toLocaleString('en-IN', {
    maximumFractionDigits: 0,
  });
  return val >= 0 ? `+₹${abs}` : `-₹${abs}`;
}

function formatInrPlain(val: number): string {
  return `₹${Math.abs(val).toLocaleString('en-IN', {
    maximumFractionDigits: 0,
  })}`;
}

export const BacktestView: React.FC<BacktestViewProps> = ({
  multiSummary,
  selectedScanner,
  onSelectScanner,
  applyRegimeGate,
  onToggleRegimeGate,
  dataMeta,
  btstMeta,
  onRefreshSixMonth,
}) => {
  const [tradeFilter, setTradeFilter] = useState<'ALL' | 'WINS' | 'LOSSES' | 'CE' | 'PE'>('ALL');
  const [showAllTrades, setShowAllTrades] = useState(false);

  const activeReport: ScannerSixMonthReport = multiSummary.reports[selectedScanner];

  const { rankMap, sortedByPnl, profitableScanners } = useMemo(() => {
    const sorted = [...SCANNER_ORDER].sort(
      (a, b) => multiSummary.reports[b].netInr - multiSummary.reports[a].netInr
    );
    const map: Record<ScannerBacktestName, number> = {
      'RSI(4)/WMA(21)': 1,
      'BTST (3:15 PM)': 2,
      'Keltner (50,1)': 3,
      'EMA+ST': 4,
    };
    sorted.forEach((name, idx) => {
      map[name] = idx + 1;
    });
    const profitable = sorted.filter((n) => multiSummary.reports[n].netInr > 0);
    return { rankMap: map, sortedByPnl: sorted, profitableScanners: profitable };
  }, [multiSummary]);

  const rankedScanners = rankMap;

  const chartData = useMemo(() => {
    const width = 920;
    const height = 255;
    const padL = 68;
    const padR = 24;
    const padT = 22;
    const padB = 32;

    const allVals = SCANNER_ORDER.flatMap((name) =>
      multiSummary.reports[name].equityCurve.map((p) => p.equityInr)
    );
    const minV = Math.min(0, ...allVals);
    const maxV = Math.max(2000, ...allVals);
    const span = Math.max(2000, maxV - minV);
    const lo = minV - span * 0.1;
    const hi = maxV + span * 0.12;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const yScale = (v: number) => padT + ((hi - v) / (hi - lo)) * plotH;

    const series = SCANNER_ORDER.map((name) => {
      const curve = multiSummary.reports[name].equityCurve;
      const denom = Math.max(1, curve.length - 1);
      const pts = curve.map((pt, idx) => ({
        x: padL + (idx / denom) * plotW,
        y: yScale(pt.equityInr),
        equityInr: pt.equityInr,
        label: pt.label,
      }));
      const pathD = pts
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(' ');
      return {
        name,
        color: SCANNER_META[name].color,
        pathD,
        lastPt: pts[pts.length - 1] ?? null,
        finalInr: multiSummary.reports[name].netInr,
      };
    });

    const yTicks = [hi, (hi + 0) / 2, 0, lo < -500 ? lo : null].filter(
      (v): v is number => v !== null
    );

    return { width, height, padL, padR, padT, padB, lo, hi, yScale, series, yTicks };
  }, [multiSummary]);

  const filteredTrades = useMemo(() => {
    return activeReport.trades.filter((t) => {
      if (tradeFilter === 'WINS') return t.pnlPoints > 0;
      if (tradeFilter === 'LOSSES') return t.pnlPoints <= 0;
      if (tradeFilter === 'CE') return t.direction === 'CE';
      if (tradeFilter === 'PE') return t.direction === 'PE';
      return true;
    });
  }, [activeReport.trades, tradeFilter]);

  const displayedTrades = useMemo(() => {
    const rev = [...filteredTrades].reverse();
    return showAllTrades ? rev : rev.slice(0, 50);
  }, [filteredTrades, showAllTrades]);

  const handleExportBacktestCsv = () => {
    const headers = [
      'TradeNo',
      'Scanner',
      'EntryTime',
      'ExitTime',
      'Direction',
      'Strike',
      'Symbol',
      'Qty',
      'OptEntry',
      'OptInitialSL',
      'OptTSLExit',
      'OptTarget',
      'OptExit',
      'EntrySpot',
      'ExitSpot',
      'CapitalRequiredINR',
      'ExitReason',
      'TargetPctOfCap',
      'PnLPts',
      'PnLINR',
      'PnLPctOfCap',
    ];
    const rows = activeReport.trades.map((t) => {
      const targetPct = calcCapitalPct(t.optionTargetPrice - t.estPremium, t.estPremium);
      const pnlPct = calcCapitalPct(t.pnlInr, t.capitalRequired);
      return [
        t.tradeNo,
        formatScannerDisplayName(selectedScanner),
        `"${t.entryTime}"`,
        `"${t.exitTime}"`,
        t.direction,
        t.atmStrike,
        t.fyersSymbol,
        t.quantity,
        t.estPremium,
        t.optionInitialSl,
        t.optionTrailingSlExit,
        t.optionTargetPrice,
        t.optionExitPrice,
        t.entrySpot,
        t.exitSpot,
        t.capitalRequired,
        t.exitReason,
        targetPct.toFixed(1),
        t.pnlPoints,
        t.pnlInr,
        pnlPct.toFixed(1),
      ].join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nifty_1y_backtest_${selectedScanner.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const monthTotals = useMemo(() => {
    const rows = activeReport.monthlyBreakdown;
    const trades = rows.reduce((s, r) => s + r.trades, 0);
    const wins = rows.reduce((s, r) => s + r.wins, 0);
    const losses = rows.reduce((s, r) => s + r.losses, 0);
    const netPts = rows.reduce((s, r) => s + r.netPoints, 0);
    const netInr = rows.reduce((s, r) => s + r.netInr, 0);
    const worstDd = rows.reduce((m, r) => Math.max(m, r.maxDrawdownInr), 0);
    return {
      trades,
      wins,
      losses,
      winRate: trades > 0 ? Number(((wins / trades) * 100).toFixed(1)) : 0,
      netPts: Number(netPts.toFixed(1)),
      netInr: Number(netInr.toFixed(0)),
      worstDd,
    };
  }, [activeReport.monthlyBreakdown]);

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-slate-900">
              1-Year Multi-Scanner Backtest (All 4 Scanners)
            </h2>
            <span className="px-2.5 py-0.5 text-[11px] font-mono font-semibold rounded-md bg-slate-100 text-slate-700 border border-slate-200">
              {dataMeta.loading ? 'Syncing 1Y History...' : dataMeta.sourceLabel}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 font-mono tabular-nums">
            {multiSummary.fromDate || '—'} → {multiSummary.toDate || '—'} ·{' '}
            {multiSummary.tradingDays} Trading Days ·{' '}
            {multiSummary.totalBars.toLocaleString('en-IN')} × 15m Bars
            {dataMeta.real15mCount > 0 &&
              ` (${dataMeta.real15mCount.toLocaleString('en-IN')} real 15m + ${dataMeta.expanded60mCount.toLocaleString('en-IN')} 60m→15m)`}
          </p>
          {btstMeta && (btstMeta.loading || btstMeta.barCount > 0 || btstMeta.error) && (
            <p className="text-[11px] font-mono text-amber-800">
              {btstMeta.loading
                ? 'BTST 5m 1Y feed: syncing...'
                : btstMeta.barCount > 0
                  ? `BTST (3:20 PM · 5m): ${btstMeta.sourceLabel} · ${btstMeta.barCount.toLocaleString('en-IN')} × 5m bars (${btstMeta.tradingDays} days: ${btstMeta.fromDate} → ${btstMeta.toDate}) · No regime gate`
                  : `BTST 5m 1Y note: ${btstMeta.error}`}
            </p>
          )}
          {multiSummary.reports['RSI(4)/WMA(21)'].barsTested > 0 && (
            <p className="text-[11px] font-mono text-violet-800">
              RSI(4)/WMA(21) (1h): {multiSummary.reports['RSI(4)/WMA(21)'].barsTested.toLocaleString('en-IN')} × 1h bars (Yahoo 1Y + live merged) · ATM+1 CE / ATM-1 PE · Option VWAP (±₹2) touch · Live option pricing for today, Tuesday-expiry DTE for history
            </p>
          )}
          {dataMeta.error && (
            <p className="text-xs text-amber-700 font-medium">
              Note: {dataMeta.error} (showing 1-year fallback dataset)
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleRegimeGate}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
              applyRegimeGate
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                : 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
            }`}
          >
            {applyRegimeGate ? (
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-amber-700" />
            )}
            <span>
              Market Regime Gate: {applyRegimeGate ? 'ON (No Sideways)' : 'OFF (All Signals)'}
            </span>
          </button>

          <button
            type="button"
            onClick={onRefreshSixMonth}
            disabled={dataMeta.loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${dataMeta.loading ? 'animate-spin' : ''}`} />
            <span>{dataMeta.loading ? 'Fetching 1Y...' : 'Refresh 1Y Data'}</span>
          </button>
        </div>
      </div>

      {/* 1-Year Profitable vs Loss-Making Decision Scorecard */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              1-Year Scanner Decision Verdict — Profitable vs Loss-Making
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              {profitableScanners.length > 0 ? (
                <>
                  #1 Best Performer:{' '}
                  <span className="font-bold text-emerald-700">
                    {formatScannerDisplayName(sortedByPnl[0])}
                  </span> (
                  {formatInrSigned(multiSummary.reports[sortedByPnl[0]].netInr)}, Win{' '}
                  {multiSummary.reports[sortedByPnl[0]].winRate}%, PF{' '}
                  {multiSummary.reports[sortedByPnl[0]].profitFactor.toFixed(2)}) ·{' '}
                  {profitableScanners.length} of 4 screeners profitable over 1 year.
                </>
              ) : (
                <>
                  No scanner finished net positive over 1 year with current settings — compare Drawdown &amp; Profit Factor below or toggle Market Regime Gate.
                </>
              )}
            </p>
          </div>
          <span className="px-2.5 py-1 text-xs font-mono font-bold rounded-md bg-slate-900 text-white">
            {profitableScanners.length} Profitable / {4 - profitableScanners.length} Loss-Making
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {sortedByPnl.map((name, idx) => {
            const rep = multiSummary.reports[name];
            const isProfitable = rep.netInr > 0 && rep.totalTrades > 0;
            const verdictTag =
              rep.totalTrades === 0
                ? 'NO TRADES'
                : isProfitable
                  ? 'PROFITABLE'
                  : 'LOSS-MAKING';
            return (
              <button
                key={`verdict-${name}`}
                type="button"
                onClick={() => onSelectScanner(name)}
                className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                  isProfitable
                    ? 'bg-emerald-50/50 border-emerald-200 hover:border-emerald-400'
                    : 'bg-red-50/50 border-red-200 hover:border-red-400'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">
                    #{idx + 1} {formatScannerDisplayName(name)}
                  </span>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-mono font-bold rounded ${
                      isProfitable
                        ? 'bg-emerald-700 text-white'
                        : rep.totalTrades === 0
                          ? 'bg-slate-600 text-white'
                          : 'bg-red-700 text-white'
                    }`}
                  >
                    {verdictTag}
                  </span>
                </div>
                <div className="mt-1.5 flex items-baseline justify-between font-mono tabular-nums">
                  <span
                    className={`text-sm font-extrabold ${
                      rep.netInr >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatInrSigned(rep.netInr)}
                  </span>
                  <span className="text-[11px] text-slate-700 font-semibold">
                    Win {rep.winRate}% · PF {rep.profitFactor.toFixed(2)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4-Scanner Summary Comparison Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {SCANNER_ORDER.map((name) => {
          const rep = multiSummary.reports[name];
          const isSelected = selectedScanner === name;
          const meta = SCANNER_META[name];
          const rank = rankedScanners[name];
          const isProfit = rep.netInr > 0 && rep.totalTrades > 0;

          return (
            <button
              key={name}
              type="button"
              onClick={() => onSelectScanner(name)}
              className={`text-left bg-white rounded-xl border p-4 transition-all cursor-pointer space-y-3 ${
                isSelected
                  ? meta.borderActive
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className="text-sm font-bold text-slate-900">
                      {formatScannerDisplayName(name)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">{meta.shortDescription}</p>
                </div>
                <span
                  className={`px-2 py-0.5 text-[11px] font-mono font-bold rounded border shrink-0 ${
                    isProfit
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-red-50 text-red-800 border-red-200'
                  }`}
                >
                  #{rank} {isProfit ? 'PROFIT' : 'LOSS'}
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2 pt-1 border-t border-slate-100">
                <div>
                  <p className="text-[11px] text-slate-500">1-Year Net P&amp;L</p>
                  <p
                    className={`text-xl font-extrabold font-mono tabular-nums ${
                      rep.netInr >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatInrSigned(rep.netInr)}
                  </p>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <p
                    className={`text-xs font-bold ${
                      rep.netPoints >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {rep.netPoints >= 0 ? '+' : ''}
                    {rep.netPoints.toFixed(1)} pts
                  </p>
                  <p className="text-[11px] text-slate-500">
                    ROI {rep.roiPercent >= 0 ? '+' : ''}
                    {rep.roiPercent}%
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs font-mono tabular-nums">
                <div>
                  <p className="text-[10px] text-slate-500 uppercase">Win Rate</p>
                  <p className="font-bold text-slate-900">{rep.winRate}%</p>
                  <p className="text-[10px] text-slate-500">
                    {rep.wins}W / {rep.losses}L
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500 uppercase">Max DD</p>
                  <p className="font-bold text-red-700">-{formatInrPlain(rep.maxDrawdownInr)}</p>
                  <p className="text-[10px] text-slate-500">-{rep.maxDrawdownPoints.toFixed(0)}p</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500 uppercase">PF / Exp</p>
                  <p className="font-bold text-slate-900">PF {rep.profitFactor.toFixed(2)}</p>
                  <p
                    className={`text-[10px] ${
                      rep.expectancyInr >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatInrSigned(rep.expectancyInr)}/tr
                  </p>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* All-4 Comparison Matrix Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              1-Year Performance Matrix — All 4 Scanners
            </h3>
            <p className="text-xs text-slate-500">
              Click any scanner row to inspect its month-by-month table and full trade ledger
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">
            EMA+ST / KC (15m) · RSI/WMA (1h · ATM±1 Opt VWAP ±₹2) · BTST 15:20–15:30 (5m) → Next 09:30 Exit
          </span>
        </div>

        {/* Mobile Stacked Cards: 1-Year Performance Matrix */}
        <div className="md:hidden divide-y divide-slate-200">
          {SCANNER_ORDER.map((name) => {
            const rep = multiSummary.reports[name];
            const selected = selectedScanner === name;
            const avgWinPct = calcCapitalPct(rep.avgWinInr, rep.avgCapitalRequired);
            const avgLossPct = calcCapitalPct(-rep.avgLossInr, rep.avgCapitalRequired);
            return (
              <button
                key={`mob-matrix-${name}`}
                type="button"
                onClick={() => onSelectScanner(name)}
                className={`w-full text-left p-3.5 space-y-2.5 transition-colors cursor-pointer ${
                  selected ? 'bg-slate-100/80' : 'bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: SCANNER_META[name].color }}
                    />
                    <span>{formatScannerDisplayName(name)}</span>
                  </span>
                  <span
                    className={`font-mono tabular-nums text-sm font-extrabold ${
                      rep.netInr >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {formatInrSigned(rep.netInr)} ({rep.roiPercent >= 0 ? '+' : ''}{rep.roiPercent}%)
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
                  <div>
                    <p className="text-slate-500">Win Rate</p>
                    <p className="font-bold text-slate-900">
                      {rep.winRate}% ({rep.wins}W/{rep.losses}L)
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Avg W / L %</p>
                    <p className="font-semibold">
                      <span className="text-emerald-700">{formatSignedPct(avgWinPct)}</span> /{' '}
                      <span className="text-red-700">{formatSignedPct(avgLossPct)}</span>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-slate-500">PF / Max DD</p>
                    <p className="font-semibold text-slate-900">
                      {rep.profitFactor.toFixed(2)} / <span className="text-red-700">-{rep.maxDrawdownPct}%</span>
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                <th className="py-2.5 px-4">Scanner</th>
                <th className="py-2.5 px-3 text-right">Trades</th>
                <th className="py-2.5 px-3 text-right">Win Rate</th>
                <th className="py-2.5 px-3 text-right">CE / PE Win %</th>
                <th className="py-2.5 px-3 text-right">Net Pts</th>
                <th className="py-2.5 px-3 text-right">Net P&amp;L (₹)</th>
                <th className="py-2.5 px-3 text-right">ROI % (Cap)</th>
                <th className="py-2.5 px-3 text-right">Max Drawdown</th>
                <th className="py-2.5 px-3 text-right">Profit Factor</th>
                <th className="py-2.5 px-3 text-right">Avg Win / Loss (% Cap)</th>
                <th className="py-2.5 px-4 text-right">Expectancy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs font-mono tabular-nums">
              {SCANNER_ORDER.map((name) => {
                const rep = multiSummary.reports[name];
                const selected = selectedScanner === name;
                const avgWinPct = calcCapitalPct(rep.avgWinInr, rep.avgCapitalRequired);
                const avgLossPct = calcCapitalPct(-rep.avgLossInr, rep.avgCapitalRequired);
                return (
                  <tr
                    key={name}
                    onClick={() => onSelectScanner(name)}
                    className={`cursor-pointer transition-colors ${
                      selected ? 'bg-slate-100/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-3 px-4 font-sans font-semibold text-slate-900 whitespace-nowrap">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: SCANNER_META[name].color }}
                        />
                        <span>{formatScannerDisplayName(name)}</span>
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right text-slate-800 whitespace-nowrap">
                      {rep.totalTrades}{' '}
                      <span className="text-[11px] text-slate-500">
                        ({rep.wins}W/{rep.losses}L)
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-slate-900">
                      {rep.winRate}%
                    </td>
                    <td className="py-3 px-3 text-right text-slate-600 whitespace-nowrap">
                      {rep.ceWinRate}% / {rep.peWinRate}%
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-semibold ${
                        rep.netPoints >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {rep.netPoints >= 0 ? '+' : ''}
                      {rep.netPoints.toFixed(1)}p
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-bold whitespace-nowrap ${
                        rep.netInr >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatInrSigned(rep.netInr)}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-semibold ${
                        rep.roiPercent >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {rep.roiPercent >= 0 ? '+' : ''}
                      {rep.roiPercent}%
                    </td>
                    <td className="py-3 px-3 text-right text-red-700 whitespace-nowrap">
                      -{formatInrPlain(rep.maxDrawdownInr)}{' '}
                      <span className="text-[11px] text-slate-500">
                        (-{rep.maxDrawdownPct}%)
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-slate-900">
                      {rep.profitFactor.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right text-slate-700 whitespace-nowrap">
                      <span className="text-emerald-700">
                        +₹{rep.avgWinInr.toLocaleString('en-IN')} ({formatSignedPct(avgWinPct)})
                      </span>{' '}
                      /{' '}
                      <span className="text-red-700">
                        -₹{rep.avgLossInr.toLocaleString('en-IN')} ({formatSignedPct(avgLossPct)})
                      </span>
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-bold whitespace-nowrap ${
                        rep.expectancyInr >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatInrSigned(rep.expectancyInr)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Combined 3-Scanner Equity Curve */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              1-Year Cumulative Equity Curves (₹ INR)
            </h3>
            <p className="text-xs text-slate-500">
              Progression across all 4 scanners over 1 year (selected scanner highlighted)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
            {chartData.series.map((s) => (
              <button
                key={s.name}
                type="button"
                onClick={() => onSelectScanner(s.name)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border cursor-pointer transition-colors ${
                  selectedScanner === s.name
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: s.color }}
                />
                <span>
                  {formatScannerDisplayName(s.name)}: {formatInrSigned(s.finalInr)}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${chartData.width} ${chartData.height}`}
            className="w-full h-auto min-w-[580px]"
          >
            {/* Horizontal reference lines */}
            {chartData.yTicks.map((tickVal, idx) => {
              const y = chartData.yScale(tickVal);
              const isZero = Math.abs(tickVal) < 1;
              return (
                <g key={idx}>
                  <line
                    x1={chartData.padL}
                    y1={y}
                    x2={chartData.width - chartData.padR}
                    y2={y}
                    stroke={isZero ? '#94A3B8' : '#E2E8F0'}
                    strokeDasharray={isZero ? '4 4' : '2 3'}
                  />
                  <text
                    x={chartData.padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                    fill="#64748B"
                  >
                    {tickVal >= 0 ? '₹' : '-₹'}
                    {Math.abs(Math.round(tickVal)).toLocaleString('en-IN')}
                  </text>
                </g>
              );
            })}

            {chartData.series.map((s) => {
              const isActive = selectedScanner === s.name;
              return (
                <g key={s.name}>
                  <path
                    d={s.pathD}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={isActive ? 3 : 1.75}
                    strokeOpacity={isActive ? 1 : 0.55}
                    strokeLinejoin="round"
                  />
                  {s.lastPt && (
                    <circle
                      cx={s.lastPt.x}
                      cy={s.lastPt.y}
                      r={isActive ? 4.5 : 3}
                      fill={s.color}
                      stroke="#FFFFFF"
                      strokeWidth={1.5}
                    />
                  )}
                </g>
              );
            })}

            <text
              x={chartData.padL}
              y={chartData.height - 8}
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
              fill="#64748B"
            >
              Start ({multiSummary.fromDate || 'Month 1'})
            </text>
            <text
              x={chartData.width - chartData.padR}
              y={chartData.height - 8}
              textAnchor="end"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
              fill="#64748B"
            >
              End ({multiSummary.toDate || 'Month 12'})
            </text>
          </svg>
        </div>
      </div>

      {/* Selected Scanner Deep-Dive Header + KPIs */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-slate-900">
              Detailed Analytics: {formatScannerDisplayName(selectedScanner)}
            </h3>
            <span
              className={`px-2.5 py-0.5 text-[11px] font-mono font-semibold rounded border ${SCANNER_META[selectedScanner].badgeBg}`}
            >
              {activeReport.barsTested.toLocaleString('en-IN')}{' '}
              {selectedScanner === 'BTST (3:15 PM)' && btstMeta && btstMeta.barCount > 0
                ? '× 5m Bars Tested'
                : selectedScanner === 'RSI(4)/WMA(21)'
                  ? '× 1h Bars Tested'
                  : 'Bars Tested'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-full sm:w-auto">
            {SCANNER_ORDER.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => onSelectScanner(name)}
                className={`flex-1 sm:flex-initial px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  selectedScanner === name
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {formatScannerDisplayName(name)}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Total Trades &amp; Win Rate</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {activeReport.winRate}%{' '}
              <span className="text-sm font-semibold text-slate-500">
                ({activeReport.totalTrades} trades)
              </span>
            </p>
            <p className="text-xs font-mono tabular-nums text-slate-600 mt-1">
              CE {activeReport.ceTrades} ({activeReport.ceWinRate}% W) · PE{' '}
              {activeReport.peTrades} ({activeReport.peWinRate}% W)
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Net P&amp;L &amp; Return % of Capital</p>
            <p
              className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                activeReport.netInr >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {formatInrSigned(activeReport.netInr)}{' '}
              <span className="text-sm font-bold">
                ({activeReport.roiPercent >= 0 ? '+' : ''}{activeReport.roiPercent}% Cap)
              </span>
            </p>
            <p className="text-xs font-mono tabular-nums text-slate-600 mt-1">
              {activeReport.netPoints >= 0 ? '+' : ''}
              {activeReport.netPoints.toFixed(1)} pts · Avg Cap ₹
              {activeReport.avgCapitalRequired.toLocaleString('en-IN')}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Max Drawdown (Peak-to-Trough)</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-red-700 mt-1">
              -{formatInrPlain(activeReport.maxDrawdownInr)}
            </p>
            <p className="text-xs font-mono tabular-nums text-slate-600 mt-1">
              -{activeReport.maxDrawdownPoints.toFixed(1)} option pts · -
              {activeReport.maxDrawdownPct}% of capital
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-xs text-slate-500">Profit Factor &amp; Avg Win / Loss %</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              PF {activeReport.profitFactor.toFixed(2)}{' '}
              <span className="text-sm font-semibold text-blue-700">
                ({activeReport.avgRr.toFixed(2)}R)
              </span>
            </p>
            <p className="text-xs font-mono tabular-nums text-slate-600 mt-1">
              Avg W{' '}
              <span className="text-emerald-700 font-semibold">
                {formatSignedPct(calcCapitalPct(activeReport.avgWinInr, activeReport.avgCapitalRequired))}
              </span>{' '}
              · Avg L{' '}
              <span className="text-red-700 font-semibold">
                {formatSignedPct(calcCapitalPct(-activeReport.avgLossInr, activeReport.avgCapitalRequired))}
              </span>{' '}
              · Best {formatInrSigned(activeReport.bestTradeInr)}
            </p>
          </div>
        </div>
      </div>

      {/* Month-by-Month Breakdown Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Month-by-Month Performance — {formatScannerDisplayName(selectedScanner)}
            </h3>
            <p className="text-xs text-slate-500">
              Monthly trade frequency, win rate, net points, net P&amp;L (₹), and intra-month max drawdown
            </p>
          </div>
          {activeReport.netInr >= 0 ? (
            <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <TrendingDown className="w-4 h-4 text-red-600 shrink-0" />
          )}
        </div>

        {activeReport.monthlyBreakdown.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No trades triggered for {formatScannerDisplayName(selectedScanner)} in this 1-year window.
          </div>
        ) : (
          <>
            {/* Mobile Stacked Cards: Month-by-Month */}
            <div className="md:hidden divide-y divide-slate-200">
              {activeReport.monthlyBreakdown.map((m) => {
                const mCapPct = calcCapitalPct(m.netInr, activeReport.avgCapitalRequired);
                return (
                  <div key={`mob-m-${m.month}`} className="p-3.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">{m.month}</span>
                      <span
                        className={`font-mono tabular-nums font-bold ${
                          m.netInr >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {formatInrSigned(m.netInr)} ({formatSignedPct(mCapPct)})
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 font-mono tabular-nums text-[11px] text-slate-600">
                      <span>
                        {m.trades} tr · <span className="text-emerald-700">{m.wins}W</span>/
                        <span className="text-red-700">{m.losses}L</span> ({m.winRate}%)
                      </span>
                      <span>
                        {m.netPoints >= 0 ? '+' : ''}
                        {m.netPoints.toFixed(1)}p · DD{' '}
                        <span className="text-red-700">-{formatInrPlain(m.maxDrawdownInr)}</span>
                      </span>
                    </div>
                  </div>
                );
              })}
              <div className="p-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 text-xs font-mono tabular-nums font-bold">
                <span className="font-sans text-slate-900">1Y Total ({monthTotals.winRate}% W)</span>
                <span className={monthTotals.netInr >= 0 ? 'text-emerald-700' : 'text-red-700'}>
                  {formatInrSigned(monthTotals.netInr)} (
                  {formatSignedPct(calcCapitalPct(monthTotals.netInr, activeReport.avgCapitalRequired))})
                </span>
              </div>
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Month</th>
                    <th className="py-2.5 px-4 text-right">Trades</th>
                    <th className="py-2.5 px-4 text-right">Wins / Losses</th>
                    <th className="py-2.5 px-4 text-right">Win Rate</th>
                    <th className="py-2.5 px-4 text-right">Net Option Pts</th>
                    <th className="py-2.5 px-4 text-right">Net P&amp;L (₹)</th>
                    <th className="py-2.5 px-4 text-right">Return % (Cap)</th>
                    <th className="py-2.5 px-4 text-right">Monthly Max DD</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs font-mono tabular-nums">
                  {activeReport.monthlyBreakdown.map((m) => {
                    const mCapPct = calcCapitalPct(m.netInr, activeReport.avgCapitalRequired);
                    return (
                      <tr key={m.month} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-sans font-semibold text-slate-900">
                          {m.month}
                        </td>
                        <td className="py-2.5 px-4 text-right text-slate-700">{m.trades}</td>
                        <td className="py-2.5 px-4 text-right text-slate-700">
                          <span className="text-emerald-700">{m.wins}W</span> /{' '}
                          <span className="text-red-700">{m.losses}L</span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold text-slate-900">
                          {m.winRate}%
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-semibold ${
                            m.netPoints >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {m.netPoints >= 0 ? '+' : ''}
                          {m.netPoints.toFixed(1)}p
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-bold ${
                            m.netInr >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {formatInrSigned(m.netInr)}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-bold ${
                            mCapPct >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {formatSignedPct(mCapPct)}
                        </td>
                        <td className="py-2.5 px-4 text-right text-red-700">
                          -{formatInrPlain(m.maxDrawdownInr)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 bg-slate-50 text-xs font-mono tabular-nums font-bold">
                    <td className="py-2.5 px-4 font-sans text-slate-900">1-Year Total</td>
                    <td className="py-2.5 px-4 text-right text-slate-900">
                      {monthTotals.trades}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <span className="text-emerald-700">{monthTotals.wins}W</span> /{' '}
                      <span className="text-red-700">{monthTotals.losses}L</span>
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-900">
                      {monthTotals.winRate}%
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right ${
                        monthTotals.netPts >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {monthTotals.netPts >= 0 ? '+' : ''}
                      {monthTotals.netPts.toFixed(1)}p
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right ${
                        monthTotals.netInr >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatInrSigned(monthTotals.netInr)}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right ${
                        monthTotals.netInr >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatSignedPct(
                        calcCapitalPct(monthTotals.netInr, activeReport.avgCapitalRequired)
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right text-red-700">
                      Peak -₹{activeReport.maxDrawdownInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Selected Scanner Trade Ledger */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {formatScannerDisplayName(selectedScanner)} — 1-Year Trade Ledger ({filteredTrades.length} trades)
            </h3>
            <p className="text-xs text-slate-500">
              {selectedScanner === 'RSI(4)/WMA(21)'
                ? 'ATM+1 CE / ATM-1 PE Strike, Option VWAP (±₹2) Entry, SL/TSL, Target, Option Exit, and P&L [spot ignored]'
                : 'ATM Strike, Capital Required, Option Entry, SL/TSL, Target, Option Exit, and P&L'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg">
              {(['ALL', 'WINS', 'LOSSES', 'CE', 'PE'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setTradeFilter(f)}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors ${
                    tradeFilter === f
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            {filteredTrades.length > 50 && (
              <button
                type="button"
                onClick={() => setShowAllTrades((v) => !v)}
                className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                {showAllTrades ? 'Show Latest 50' : `Show All (${filteredTrades.length})`}
              </button>
            )}

            <button
              type="button"
              onClick={handleExportBacktestCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {displayedTrades.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-600">
            No trades match this filter in the 1-year window. Try toggling the Market Regime Gate or filter above.
          </div>
        ) : (
          <>
            {/* Mobile Stacked Trade Ledger Cards */}
            <div className="md:hidden divide-y divide-slate-200">
              {displayedTrades.map((t) => {
                const pnlPct = calcCapitalPct(t.pnlInr, t.capitalRequired);
                const tgtPct = calcCapitalPct(t.optionTargetPrice - t.estPremium, t.estPremium);
                const slPct = calcCapitalPct(t.optionInitialSl - t.estPremium, t.estPremium);
                return (
                  <div key={`mob-tr-${t.tradeNo}-${t.entryTime}`} className="p-3.5 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] text-slate-500">#{t.tradeNo}</span>
                          <span
                            className={`font-bold truncate ${
                              t.direction === 'CE' ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {t.fyersSymbol}
                          </span>
                          <CopyStrikeButton copyText={t.fyersSymbol} />
                        </div>
                        <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                          {t.entryTime} → {t.exitTime}
                        </p>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <p
                          className={`font-extrabold ${
                            t.pnlPoints >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {formatInrSigned(t.pnlInr)} ({formatSignedPct(pnlPct)})
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {t.pnlPoints >= 0 ? '+' : ''}{t.pnlPoints.toFixed(1)}p · {t.exitReason}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 font-mono tabular-nums text-[11px]">
                      <div>
                        <p className="text-slate-500">Entry / Exit</p>
                        <p className="font-semibold text-slate-900">
                          ₹{t.estPremium.toFixed(1)} → ₹{t.optionExitPrice.toFixed(1)}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">SL / Tgt (% Cap)</p>
                        <p className="font-semibold">
                          <span className="text-red-700">{formatSignedPct(slPct)}</span> /{' '}
                          <span className="text-emerald-700">{formatSignedPct(tgtPct)}</span>
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-slate-500">Cap Req</p>
                        <p className="font-semibold text-slate-900">
                          ₹{t.capitalRequired.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-3">#</th>
                    <th className="py-2.5 px-3">Entry Time</th>
                    <th className="py-2.5 px-3">Exit Time</th>
                    <th className="py-2.5 px-3">ATM Strike / Spot</th>
                    <th className="py-2.5 px-3 text-right">Capital Req.</th>
                    <th className="py-2.5 px-3 text-right">Opt Entry</th>
                    <th className="py-2.5 px-3 text-right">SL / Exit TSL</th>
                    <th className="py-2.5 px-3 text-right">Target (% Cap)</th>
                    <th className="py-2.5 px-3 text-right">Opt Exit</th>
                    <th className="py-2.5 px-3">Exit Reason</th>
                    <th className="py-2.5 px-3 text-right">P&amp;L (Pts / ₹ / % Cap)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {displayedTrades.map((t) => {
                    const pnlPct = calcCapitalPct(t.pnlInr, t.capitalRequired);
                    const tgtPct = calcCapitalPct(t.optionTargetPrice - t.estPremium, t.estPremium);
                    return (
                      <tr key={`${t.tradeNo}-${t.entryTime}`} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500">
                          {t.tradeNo}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums font-medium text-slate-800 whitespace-nowrap">
                          {t.entryTime}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {t.exitTime}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <span
                              className={`font-semibold ${
                                t.direction === 'CE' ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {t.fyersSymbol}
                            </span>
                            <CopyStrikeButton copyText={t.fyersSymbol} />
                          </div>
                          <span className="block font-mono text-[11px] text-slate-500 mt-0.5">
                            Spot {t.entrySpot.toFixed(0)} → {t.exitSpot.toFixed(0)}
                          </span>
                          {selectedScanner === 'RSI(4)/WMA(21)' && t.logicReason && (
                            <span className="block font-mono text-[10px] text-violet-700 mt-0.5 max-w-[260px] truncate" title={t.logicReason}>
                              {t.logicReason}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                          ₹{t.capitalRequired.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                          ₹{t.estPremium.toFixed(1)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          ₹{t.optionInitialSl.toFixed(1)} / ₹{t.optionTrailingSlExit.toFixed(1)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                          ₹{t.optionTargetPrice.toFixed(1)}{' '}
                          <span className="text-[11px]">({formatSignedPct(tgtPct)})</span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                          ₹{t.optionExitPrice.toFixed(1)}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                          {t.exitReason}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                            t.pnlPoints >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {formatInrSigned(t.pnlInr)} ({formatSignedPct(pnlPct)})
                          <span className="block text-[11px] font-normal">
                            {t.pnlPoints >= 0 ? '+' : ''}
                            {t.pnlPoints.toFixed(1)}p
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
