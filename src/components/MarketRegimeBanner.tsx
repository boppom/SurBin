import React from 'react';
import { BellRing, ShieldAlert, ShieldCheck, TrendingDown, TrendingUp } from 'lucide-react';
import { SpotRegimeAssessment, TrendTransitionEvent } from '../types/screener';

interface MarketRegimeBannerProps {
  assessment: SpotRegimeAssessment;
  gateEnabled: boolean;
  onToggleGate: () => void;
  trendTransitions?: TrendTransitionEvent[];
}

export const MarketRegimeBanner: React.FC<MarketRegimeBannerProps> = ({
  assessment,
  gateEnabled,
  onToggleGate,
  trendTransitions = [],
}) => {
  const isSideways = assessment.regime === 'SIDEWAYS_NO_TRADE';
  const isBull = assessment.regime === 'TRENDING_BULLISH';
  const latestShift =
    trendTransitions.length > 0
      ? trendTransitions[trendTransitions.length - 1]
      : null;

  const cardTone = isSideways
    ? 'bg-amber-50/90 border-amber-300'
    : isBull
      ? 'bg-emerald-50/70 border-emerald-300'
      : 'bg-red-50/70 border-red-300';

  const badgeTone = isSideways
    ? 'bg-amber-700 text-white'
    : isBull
      ? 'bg-emerald-700 text-white'
      : 'bg-red-700 text-white';

  const orbLabel =
    assessment.orbHigh !== null && assessment.orbLow !== null
      ? `${assessment.orbLow.toFixed(0)}–${assessment.orbHigh.toFixed(0)}`
      : 'Forming';

  const orbStateText =
    assessment.orbStatus === 'SUSTAINED_ABOVE_ORB'
      ? '> ORB High (Bull)'
      : assessment.orbStatus === 'SUSTAINED_BELOW_ORB'
        ? '< ORB Low (Bear)'
        : assessment.orbStatus === 'INSIDE_ORB_AFTER_10AM'
          ? 'Inside ORB (Chop)'
          : assessment.orbStatus.replace(/_/g, ' ');

  return (
    <div className={`rounded-lg border p-3 space-y-2.5 h-full flex flex-col justify-between ${cardTone}`}>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono font-bold whitespace-nowrap ${badgeTone}`}
            >
              {isSideways ? (
                <ShieldAlert className="w-3.5 h-3.5" />
              ) : isBull ? (
                <TrendingUp className="w-3.5 h-3.5" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5" />
              )}
              <span>
                {isSideways
                  ? 'SIDEWAYS · NO TRADE'
                  : isBull
                    ? 'TRENDING BULLISH'
                    : 'TRENDING BEARISH'}
              </span>
            </span>

            <span className="text-xs font-semibold text-slate-900">
              Trend ({assessment.candleTime})
            </span>

            <span className="text-[11px] font-mono tabular-nums text-slate-600">
              B {assessment.bullishScore} · S {assessment.bearishScore} · C {assessment.sidewaysScore}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleGate}
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
              gateEnabled
                ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
            title="When ON, blocks EMA+ST, Keltner (50,1), and RSI(4)/WMA(21) entries when trend is SIDEWAYS or does not match signal direction"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{gateEnabled ? 'Gate: ON' : 'Gate: OFF'}</span>
          </button>
        </div>

        <p
          className={`text-xs font-medium ${
            isSideways ? 'text-amber-950' : isBull ? 'text-emerald-950' : 'text-red-950'
          }`}
        >
          {assessment.reasonSummary}
        </p>

        {latestShift && (
          <div
            className={`rounded-md border px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
              latestShift.toRegime === 'TRENDING_BULLISH'
                ? 'bg-emerald-100/80 border-emerald-400 text-emerald-950'
                : latestShift.toRegime === 'TRENDING_BEARISH'
                  ? 'bg-red-100/80 border-red-400 text-red-950'
                  : 'bg-amber-100/90 border-amber-400 text-amber-950'
            }`}
          >
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <BellRing className="w-3.5 h-3.5 shrink-0" />
              <span className="font-mono font-bold uppercase text-[11px]">
                TREND SHIFT · {latestShift.transitionLabel}
              </span>
              <span className="font-mono tabular-nums text-[11px]">
                @ {latestShift.candleTime} (₹{latestShift.spotClose.toFixed(2)})
              </span>
            </div>
            {trendTransitions.length > 1 && (
              <span className="text-[11px] font-mono text-slate-700">
                Shifts ({trendTransitions.length})
              </span>
            )}
          </div>
        )}
      </div>

      {/* 5-Factor Live Regime Breakdown */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
        <div className="bg-white/90 border border-slate-200 rounded-md px-2.5 py-1.5">
          <p className="text-slate-500 font-sans font-semibold">1. ADX (14)</p>
          <p
            className={`font-bold mt-0.5 ${
              assessment.adx < 20 || assessment.adxSlopingDown
                ? 'text-amber-700'
                : assessment.adx >= 22 && assessment.adxRising
                  ? 'text-emerald-700'
                  : 'text-slate-800'
            }`}
          >
            {assessment.adx.toFixed(1)}{' '}
            {assessment.adxSlopingDown
              ? '↓ Falling'
              : assessment.adxRising
                ? '↑ Rising'
                : 'Flat'}
          </p>
          <p className="text-slate-500">
            +DI {assessment.dmp.toFixed(0)} / -DI {assessment.dmn.toFixed(0)}
          </p>
        </div>

        <div className="bg-white/90 border border-slate-200 rounded-md px-2.5 py-1.5">
          <p className="text-slate-500 font-sans font-semibold">2. 30m ORB</p>
          <p
            className={`font-bold mt-0.5 ${
              assessment.orbStatus === 'INSIDE_ORB_AFTER_10AM'
                ? 'text-amber-700'
                : assessment.orbStatus.startsWith('SUSTAINED')
                  ? 'text-emerald-700'
                  : 'text-slate-800'
            }`}
          >
            {orbStateText}
          </p>
          <p className="text-slate-500">Range {orbLabel}</p>
        </div>

        <div className="bg-white/90 border border-slate-200 rounded-md px-2.5 py-1.5">
          <p className="text-slate-500 font-sans font-semibold">3. EMA 9/21</p>
          <p
            className={`font-bold mt-0.5 ${
              assessment.emaCrossCount >= 2 || assessment.emaSpreadPct < 0.05
                ? 'text-amber-700'
                : 'text-emerald-700'
            }`}
          >
            {assessment.emaSpreadPct.toFixed(3)}% ({assessment.emaCrossCount}x)
          </p>
          <p className="text-slate-500">
            9:{assessment.ema9.toFixed(0)} · 21:{assessment.ema21.toFixed(0)}
          </p>
        </div>

        <div className="bg-white/90 border border-slate-200 rounded-md px-2.5 py-1.5">
          <p className="text-slate-500 font-sans font-semibold">4. CPR &amp; PDH/L</p>
          <p
            className={`font-bold mt-0.5 ${
              (assessment.cprWidthPct ?? 0) > 0.35 || assessment.insidePrevDayRange
                ? 'text-amber-700'
                : 'text-emerald-700'
            }`}
          >
            {assessment.cprWidthPct !== null
              ? `CPR ${assessment.cprWidthPct.toFixed(2)}%`
              : 'CPR —'}
          </p>
          <p className="text-slate-500">
            {assessment.insidePrevDayRange === true
              ? 'Inside PDH–PDL'
              : assessment.insidePrevDayRange === false
                ? 'Outside PDH–PDL'
                : 'Prev Day N/A'}
          </p>
        </div>

        <div className="bg-white/90 border border-slate-200 rounded-md px-2.5 py-1.5 col-span-2">
          <p className="text-slate-500 font-sans font-semibold">5. ATR(14) Volatility</p>
          <div className="flex items-center justify-between gap-2 mt-0.5">
            <p
              className={`font-bold ${
                assessment.atrExpanding ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {assessment.atrExpanding ? 'Expanding ↑' : 'Contracting ↓'}
            </p>
            <p className="text-slate-500">
              ATR {assessment.atr14.toFixed(1)} vs {assessment.atrSma20.toFixed(1)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
