import React, { useMemo } from 'react';
import { BacktestSummary, MarketRegime } from '../types/screener';

interface BacktestViewProps {
  summary: BacktestSummary;
  regime: MarketRegime;
  onRegimeChange: (regime: MarketRegime) => void;
  slPoints: number;
  targetPoints: number;
  trailingSlPoints: number;
}

const REGIME_OPTIONS: Array<{ id: MarketRegime; label: string }> = [
  { id: 'LIVE_60', label: 'Live NSE (Last 60 Bars)' },
  { id: 'TWO_WAY_SWING', label: 'Two-Way Volatile (CE + PE)' },
  { id: 'SCREENSHOT_TREND', label: 'Rally Stress Test' },
  { id: 'BEAR_REVERSAL', label: 'Bearish Breakdown' },
];

export const BacktestView: React.FC<BacktestViewProps> = ({
  summary,
  regime,
  onRegimeChange,
  slPoints,
  targetPoints,
  trailingSlPoints,
}) => {
  const chartData = useMemo(() => {
    const pts = summary.equityCurve;
    const width = 880;
    const height = 210;
    const padL = 56;
    const padR = 24;
    const padT = 18;
    const padB = 28;
    const vals = pts.map((p) => p.equityInr);
    const minV = Math.min(0, ...vals);
    const maxV = Math.max(1000, ...vals);
    const span = Math.max(500, maxV - minV);
    const lo = minV - span * 0.1;
    const hi = maxV + span * 0.1;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const xScale = (i: number) =>
      padL + (i / Math.max(1, pts.length - 1)) * plotW;
    const yScale = (v: number) => padT + ((hi - v) / (hi - lo)) * plotH;

    const pathD = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(i).toFixed(1)} ${yScale(p.equityInr).toFixed(1)}`)
      .join(' ');

    return { width, height, padL, padR, padT, padB, lo, hi, xScale, yScale, pathD };
  }, [summary.equityCurve]);

  return (
    <div className="space-y-6">
      {/* Header & Regime Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            60-Candle Backtest ({summary.barsTested} × 15m Bars)
          </h2>
          <p className="text-sm text-slate-500">
            EMA 9/21 crossover + Dual SuperTrend (21,1 &amp; 14,2) · Option -{slPoints}p SL · +{trailingSlPoints}p Step TSL · +{targetPoints}p Target
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {REGIME_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onRegimeChange(opt.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                regime === opt.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Total Trades (60 Bars)</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {summary.totalTrades}
          </p>
          <p className="text-xs font-mono tabular-nums text-slate-500 mt-1">
            {summary.wins} Wins · {summary.losses} Losses · {summary.winRate}% Win Rate
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Net Option Points</p>
          <p
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              summary.netPoints >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {summary.netPoints >= 0 ? '+' : ''}
            {summary.netPoints.toFixed(1)} pts
          </p>
          <p className="text-xs font-mono tabular-nums text-slate-500 mt-1">
            Max Drawdown {summary.maxDrawdownPoints.toFixed(1)} pts
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Option Net P&amp;L (Lot 65)</p>
          <p
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              summary.netInr >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {summary.netInr >= 0 ? '+' : '-'}₹
            {Math.abs(summary.netInr).toLocaleString('en-IN', {
              maximumFractionDigits: 0,
            })}
          </p>
          <p className="text-xs font-mono tabular-nums text-slate-500 mt-1">
            ROI on Capital: {summary.roiPercent >= 0 ? '+' : ''}
            {summary.roiPercent}%
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Avg Capital Required / Trade</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1">
            ₹{summary.avgCapitalRequired.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </p>
          <p className="text-xs font-mono tabular-nums text-slate-500 mt-1">
            ATM Option Buying (1x Lot)
          </p>
        </div>
      </div>

      {/* Equity Curve */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between gap-4 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              60-Bar Cumulative Equity Curve (₹ INR)
            </h3>
            <p className="text-xs text-slate-500">
              Tracked on ATM Option Chart: -{slPoints}p Initial SL · +40p Breakeven · +{trailingSlPoints}p Step Trail · +{targetPoints}p Target (+100p Lock)
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-600">
            {summary.trades.length} executed signals
          </span>
        </div>

        <div className="w-full overflow-x-auto">
          <svg viewBox={`0 0 ${chartData.width} ${chartData.height}`} className="w-full h-auto min-w-[540px]">
            {/* Zero baseline */}
            <line
              x1={chartData.padL}
              y1={chartData.yScale(0)}
              x2={chartData.width - chartData.padR}
              y2={chartData.yScale(0)}
              stroke="#CBD5E1"
              strokeDasharray="4 4"
            />
            <text
              x={chartData.padL - 8}
              y={chartData.yScale(0) + 4}
              textAnchor="end"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
              fill="#64748B"
            >
              ₹0
            </text>
            <text
              x={chartData.padL - 8}
              y={chartData.padT + 8}
              textAnchor="end"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
              fill="#64748B"
            >
              ₹{Math.round(chartData.hi).toLocaleString('en-IN')}
            </text>

            <path
              d={chartData.pathD}
              fill="none"
              stroke={summary.netInr >= 0 ? '#16A34A' : '#DC2626'}
              strokeWidth={2.5}
              strokeLinejoin="round"
            />

            {summary.equityCurve.map((pt, idx) => (
              <g key={pt.label + idx}>
                <circle
                  cx={chartData.xScale(idx)}
                  cy={chartData.yScale(pt.equityInr)}
                  r={4}
                  fill={pt.equityInr >= 0 ? '#16A34A' : '#DC2626'}
                  stroke="#FFFFFF"
                  strokeWidth={1.5}
                />
                <text
                  x={chartData.xScale(idx)}
                  y={chartData.height - 6}
                  textAnchor="middle"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                  fill="#64748B"
                >
                  {pt.label}
                </text>
              </g>
            ))}
          </svg>
        </div>
      </div>

      {/* Backtest Trade Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            60-Candle Backtest Trade Ledger
          </h3>
          <p className="text-xs text-slate-500">
            Exact Option Chart entry, 40-pt SL, dynamic TSL exit, 120-pt target, and capital required
          </p>
        </div>

        {summary.trades.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-600">
            No crossovers aligned with dual SuperTrend within this 60-bar window. Switch market regime above to test other conditions.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">#</th>
                  <th className="py-2.5 px-4">Entry Time</th>
                  <th className="py-2.5 px-4">Exit Time</th>
                  <th className="py-2.5 px-4">ATM Strike / Symbol</th>
                  <th className="py-2.5 px-4 text-right">Capital Req.</th>
                  <th className="py-2.5 px-4 text-right">Opt Entry</th>
                  <th className="py-2.5 px-4 text-right">SL / Exit TSL</th>
                  <th className="py-2.5 px-4 text-right">Target (120p)</th>
                  <th className="py-2.5 px-4 text-right">Opt Exit</th>
                  <th className="py-2.5 px-4">Exit Reason</th>
                  <th className="py-2.5 px-4 text-right">P&amp;L (Pts / ₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {summary.trades.map((t) => (
                  <tr key={t.tradeNo} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-500">
                      {t.tradeNo}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums font-medium text-slate-800 whitespace-nowrap">
                      {t.entryTime}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {t.exitTime}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold ${
                          t.direction === 'CE' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        BUY {t.atmStrike} {t.direction}
                      </span>
                      <span className="block font-mono text-slate-500 mt-0.5">
                        {t.fyersSymbol} · Spot {t.entrySpot.toFixed(0)}→{t.exitSpot.toFixed(0)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      ₹{t.capitalRequired.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      ₹{t.estPremium.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      ₹{t.optionInitialSl.toFixed(1)} / ₹{t.optionTrailingSlExit.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                      ₹{t.optionTargetPrice.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      ₹{t.optionExitPrice.toFixed(1)}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                      {t.exitReason}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                        t.pnlPoints >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {t.pnlPoints >= 0 ? '+' : ''}
                      {t.pnlPoints.toFixed(1)}p (
                      {t.pnlInr >= 0 ? '+' : '-'}₹
                      {Math.abs(t.pnlInr).toLocaleString('en-IN', {
                        maximumFractionDigits: 0,
                      })}
                      )
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
