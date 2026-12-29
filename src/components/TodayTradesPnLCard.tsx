import React from 'react';
import { BellRing, BookOpen, TrendingDown, TrendingUp } from 'lucide-react';
import { TodayTradeEntry } from '../types/screener';
import { calcCapitalPct, formatSignedPct } from '../utils/screenerEngine';
import { CopyStrikeButton } from './CopyStrikeButton';

interface ArmedSetupInfo {
  status: 'ARMED' | 'TRIGGERED' | 'WAIT';
  direction: 'CE' | 'PE';
  signalTime: string;
  triggerLevel: number | null;
  strikeLabel: string;
  optionLtp: number;
  capitalRequired: number;
  optionSl: number;
  optionTarget: number;
  spotSl: number;
  atmTag?: string;
  optVwap?: number | null;
  optVwapDiff?: number | null;
  isOptionLiveNearVwap?: boolean;
  blockedReason?: string;
}

interface TodayTradesPnLCardProps {
  scannerName: 'EMA+ST' | 'Keltner (50,1)' | 'RSI(4)/WMA(21)' | 'BTST (3:15 PM)';
  trades: TodayTradeEntry[];
  armedSetup?: ArmedSetupInfo;
  onSyncToJournal?: () => void;
  onOpenSeparateJournal?: () => void;
}

export const TodayTradesPnLCard: React.FC<TodayTradesPnLCardProps> = ({
  scannerName,
  trades,
  armedSetup,
  onSyncToJournal,
  onOpenSeparateJournal,
}) => {
  const closedWins = trades.filter((t) => t.pnlInr > 0).length;
  const closedLosses = trades.filter((t) => t.pnlInr < 0).length;
  const netPts = trades.reduce((s, t) => s + t.pnlPoints, 0);
  const netInr = trades.reduce((s, t) => s + t.pnlInr, 0);
  const totalRiskInr = trades.reduce((s, t) => s + t.riskInr, 0);
  const totalCapUsed = trades.reduce((s, t) => Math.max(s, t.capitalRequired), 0);
  const overallRr = totalRiskInr > 0 ? netInr / totalRiskInr : 0;
  const netCapPct = calcCapitalPct(netInr, totalCapUsed);
  const riskCapPct = calcCapitalPct(-totalRiskInr, totalCapUsed);
  const avgTargetPct =
    trades.length > 0
      ? Number(
          (
            trades.reduce(
              (s, t) => s + calcCapitalPct(t.rewardTargetInr, t.capitalRequired),
              0
            ) / trades.length
          ).toFixed(1)
        )
      : 0;

  const armedSlPct = armedSetup
    ? calcCapitalPct(armedSetup.optionSl - armedSetup.optionLtp, armedSetup.optionLtp)
    : 0;
  const armedTgtPct = armedSetup
    ? calcCapitalPct(armedSetup.optionTarget - armedSetup.optionLtp, armedSetup.optionLtp)
    : 0;

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-3.5 sm:px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Today&apos;s Entries, Dynamic TSL &amp; Live P&amp;L Status — {scannerName}
          </h2>
          <p className="text-xs text-slate-500">
            Tracks entries today with ATM strike, capital deployed, P&amp;L % of capital, SL/TSL/Target % &amp; R:R.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onSyncToJournal && trades.length > 0 && (
            <button
              type="button"
              onClick={onSyncToJournal}
              className="inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <BellRing className="w-3.5 h-3.5" />
              <span>Log All Today ({trades.length})</span>
            </button>
          )}
          {onOpenSeparateJournal && (
            <button
              type="button"
              onClick={onOpenSeparateJournal}
              className="inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Open Journal</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Armed / BTST 3:15 PM Alert Strip */}
      {armedSetup &&
        ((armedSetup.status === 'ARMED' &&
          (armedSetup.triggerLevel !== null || scannerName === 'RSI(4)/WMA(21)')) ||
          (scannerName === 'BTST (3:15 PM)' && armedSetup.status === 'TRIGGERED')) && (
        <div
          className={`px-3.5 sm:px-4 py-3 border-b flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 ${
            armedSetup.blockedReason
              ? 'bg-amber-50 border-amber-300'
              : scannerName === 'BTST (3:15 PM)' && armedSetup.status === 'TRIGGERED'
                ? armedSetup.direction === 'CE'
                  ? 'bg-emerald-50 border-emerald-300'
                  : 'bg-red-50 border-red-300'
                : scannerName === 'RSI(4)/WMA(21)' && armedSetup.isOptionLiveNearVwap
                  ? 'bg-emerald-50 border-emerald-300'
                  : 'bg-blue-50/80 border-blue-200'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <BellRing
              className={`w-4 h-4 shrink-0 mt-0.5 animate-pulse ${
                armedSetup.blockedReason
                  ? 'text-amber-700'
                  : scannerName === 'BTST (3:15 PM)' && armedSetup.status === 'TRIGGERED'
                    ? armedSetup.direction === 'CE'
                      ? 'text-emerald-700'
                      : 'text-red-700'
                    : scannerName === 'RSI(4)/WMA(21)' && armedSetup.isOptionLiveNearVwap
                      ? 'text-emerald-700'
                      : 'text-blue-700'
              }`}
            />
            <div className="text-xs min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-bold text-slate-950">
                  {armedSetup.blockedReason
                    ? `ENTRY BLOCKED · TREND NOT MATCHING (${armedSetup.signalTime}) · ${armedSetup.strikeLabel}`
                    : scannerName === 'BTST (3:15 PM)'
                      ? armedSetup.status === 'TRIGGERED'
                        ? `BTST 3:20 PM (5m) ALERT FORMED (${armedSetup.signalTime}) · ${armedSetup.strikeLabel}`
                        : `BTST 3:20 PM (5m) PRE-ALERT (${armedSetup.signalTime}) · ${armedSetup.strikeLabel}`
                      : scannerName === 'RSI(4)/WMA(21)'
                        ? armedSetup.isOptionLiveNearVwap
                          ? `ENTRY READY · OPTION VWAP TOUCH (${armedSetup.signalTime}) · ${armedSetup.strikeLabel}`
                          : `RSI/WMA ARMED (${armedSetup.signalTime}) · ${armedSetup.strikeLabel}`
                        : `ARMED CANDLE ALERT (${armedSetup.signalTime}) · ${armedSetup.strikeLabel}`}
                </p>
                <CopyStrikeButton copyText={armedSetup.strikeLabel} />
              </div>
              <p className="text-slate-800 mt-0.5">
                {armedSetup.blockedReason ? (
                  <>
                    {armedSetup.blockedReason} · No trade allowed on{' '}
                    <strong>{armedSetup.strikeLabel}</strong> while trend is sideways or mismatched.
                  </>
                ) : scannerName === 'BTST (3:15 PM)' ? (
                  <>
                    RSI(4) {armedSetup.direction === 'CE' ? '> 70 (ATM CE)' : '< 30 (ATM PE)'} condition formed ·{' '}
                    {armedSetup.status === 'TRIGGERED' ? 'Triggers BUY' : 'Ready for BUY'}{' '}
                    <strong>{armedSetup.strikeLabel}</strong> after 3:20 PM (5m) without waiting for H/L break · Spot SL {armedSetup.spotSl.toFixed(1)}
                  </>
                ) : scannerName === 'RSI(4)/WMA(21)' ? (
                  <>
                    Wait for BUY <strong>{armedSetup.strikeLabel}</strong>
                    {armedSetup.atmTag ? ` (${armedSetup.atmTag})` : ''} to touch Option VWAP{' '}
                    <span className="font-mono font-bold">
                      {armedSetup.optVwap != null ? `₹${armedSetup.optVwap.toFixed(2)}` : '—'}
                    </span>{' '}
                    (±₹2.00) [spot breakout ignored] · Option LTP{' '}
                    <span className="font-mono font-bold">₹{armedSetup.optionLtp.toFixed(2)}</span>
                    {armedSetup.optVwapDiff != null && (
                      <span className="font-mono">
                        {' '}
                        ({armedSetup.optVwapDiff >= 0 ? '+' : ''}₹{armedSetup.optVwapDiff.toFixed(2)} vs VWAP)
                      </span>
                    )}{' '}
                    · Spot SL {armedSetup.spotSl.toFixed(1)}
                  </>
                ) : (
                  <>
                    Ready for entry: Take BUY {armedSetup.strikeLabel} as soon as Spot breaks{' '}
                    <span className="font-mono font-bold">
                      {armedSetup.direction === 'CE' ? 'HIGH >' : 'LOW <'}{' '}
                      {armedSetup.triggerLevel?.toFixed(1)}
                    </span>{' '}
                    · Spot SL {armedSetup.spotSl.toFixed(1)}
                  </>
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums">
            <span className="text-slate-700">
              LTP <strong>₹{armedSetup.optionLtp.toFixed(2)}</strong>
            </span>
            <span className="text-slate-700">
              Cap <strong>₹{armedSetup.capitalRequired.toLocaleString('en-IN')}</strong>
            </span>
            <span className="text-red-700 font-semibold">
              SL ₹{armedSetup.optionSl.toFixed(2)} ({formatSignedPct(armedSlPct)})
            </span>
            <span className="text-emerald-700 font-semibold">
              {scannerName === 'RSI(4)/WMA(21)' ? '1:3 Tgt' : '1:2 Tgt'} ₹{armedSetup.optionTarget.toFixed(2)} ({formatSignedPct(armedTgtPct)})
            </span>
          </div>
        </div>
      )}

      {/* Today P&L & Risk-Reward Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3 p-3 sm:p-4 bg-slate-50/60 border-b border-slate-200">
        <div className="bg-white border border-slate-200 rounded-lg p-2.5 sm:p-3">
          <p className="text-[11px] font-medium text-slate-500">Entries Taken Today</p>
          <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-slate-900 mt-0.5">
            {trades.length}
          </p>
          <p className="text-[11px] font-mono text-slate-600">
            {closedWins}W / {closedLosses}L · {trades.filter((t) => t.isOpen).length} Open
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-2.5 sm:p-3">
          <p className="text-[11px] font-medium text-slate-500">Max Capital Required</p>
          <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-slate-900 mt-0.5">
            ₹{totalCapUsed.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </p>
          <p className="text-[11px] font-mono text-red-700">
            Risk ₹{totalRiskInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })} ({formatSignedPct(riskCapPct)})
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-2.5 sm:p-3">
          <p className="text-[11px] font-medium text-slate-500">Net Option Move &amp; Target</p>
          <p
            className={`text-base sm:text-lg font-extrabold font-mono tabular-nums mt-0.5 ${
              netPts >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {netPts >= 0 ? '+' : ''}
            {netPts.toFixed(1)} pts
          </p>
          <p className="text-[11px] font-mono text-slate-600">
            {trades.length > 0
              ? `Win ${((closedWins / trades.length) * 100).toFixed(0)}% · Tgt ${formatSignedPct(avgTargetPct)}`
              : 'No completed trades'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-2.5 sm:p-3">
          <p className="text-[11px] font-medium text-slate-500">Achieved Risk : Reward</p>
          <p
            className={`text-base sm:text-lg font-extrabold font-mono tabular-nums mt-0.5 ${
              overallRr >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {overallRr >= 0 ? `+${overallRr.toFixed(2)}R` : `${overallRr.toFixed(2)}R`}
          </p>
          <p className="text-[11px] font-mono text-slate-600">
            {netInr >= 0 ? 'Strategy Working' : 'In Drawdown'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-2.5 sm:p-3 col-span-2 lg:col-span-1">
          <p className="text-[11px] font-medium text-slate-500">Today&apos;s P&amp;L (% of Capital)</p>
          <div className="flex items-baseline justify-between lg:block gap-2 mt-0.5">
            <p
              className={`text-base sm:text-lg font-extrabold font-mono tabular-nums ${
                netInr >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {netInr >= 0 ? '+' : '-'}₹
              {Math.abs(netInr).toLocaleString('en-IN', { maximumFractionDigits: 0 })}{' '}
              <span className="text-xs sm:text-sm font-bold">
                ({formatSignedPct(netCapPct)})
              </span>
            </p>
            <p className="text-[11px] font-mono text-slate-600">
              {trades.some((t) => t.isOpen) ? 'Open Live Trade' : 'Realized on Cap'}
            </p>
          </div>
        </div>
      </div>

      {/* Detailed Entries: Mobile Cards + Desktop Table */}
      {trades.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-500">
          {scannerName === 'RSI(4)/WMA(21)'
            ? 'No Option VWAP (±₹2) touch entries triggered yet today for RSI(4)/WMA(21). Entries trigger on locked ATM+1 CE / ATM-1 PE once option price touches Option VWAP (spot breakout ignored).'
            : `No armed-candle breakout entries triggered yet today for ${scannerName}. Entries will appear automatically as soon as an armed candle's High/Low breaks.`}
        </div>
      ) : (
        <>
          {/* Mobile Stacked Trade Cards (< md) */}
          <div className="md:hidden divide-y divide-slate-200">
            {trades
              .slice()
              .reverse()
              .map((t) => {
                const pnlCapPct = calcCapitalPct(t.pnlInr, t.capitalRequired);
                const slPct = calcCapitalPct(t.optionSlValue - t.optionEntry, t.optionEntry);
                const tslPct = calcCapitalPct(t.optionTslValue - t.optionEntry, t.optionEntry);
                const tgtPct = calcCapitalPct(t.optionTargetValue - t.optionEntry, t.optionEntry);

                return (
                  <div
                    key={`mob-${t.tradeNo}-${t.entryTime}`}
                    className={`p-3.5 space-y-2.5 text-xs ${
                      t.isOpen ? 'bg-blue-50/40' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-bold text-slate-900">
                            #{t.tradeNo} · {t.entryTime}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 font-bold ${
                              t.direction === 'CE' ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {t.direction === 'CE' ? (
                              <TrendingUp className="w-3.5 h-3.5" />
                            ) : (
                              <TrendingDown className="w-3.5 h-3.5" />
                            )}
                            {t.strike} {t.direction}
                          </span>
                          <CopyStrikeButton copyText={t.displayName} />
                        </div>
                        <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                          Armed {t.armedTime} · Exit {t.exitTime} · {t.quantity} Qty · Cap ₹
                          {t.capitalRequired.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                        </p>
                      </div>

                      <div className="text-right font-mono tabular-nums shrink-0">
                        <p
                          className={`text-sm font-extrabold ${
                            t.pnlInr >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {t.pnlInr >= 0 ? '+' : '-'}₹
                          {Math.abs(t.pnlInr).toLocaleString('en-IN', {
                            maximumFractionDigits: 0,
                          })}
                        </p>
                        <p
                          className={`text-[11px] font-bold ${
                            pnlCapPct >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {formatSignedPct(pnlCapPct)} Cap ({t.pnlPoints >= 0 ? '+' : ''}
                          {t.pnlPoints.toFixed(1)}p)
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 font-mono tabular-nums text-[11px]">
                      <div>
                        <p className="text-slate-500">SL (Risk)</p>
                        <p className="font-semibold text-red-700">
                          ₹{t.optionSlValue.toFixed(1)} ({formatSignedPct(slPct)})
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Active TSL</p>
                        <p className="font-semibold text-amber-700">
                          ₹{t.optionTslValue.toFixed(1)} ({formatSignedPct(tslPct)})
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Target</p>
                        <p className="font-semibold text-emerald-700">
                          ₹{t.optionTargetValue.toFixed(1)} ({formatSignedPct(tgtPct)})
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-600">
                      <span>
                        Opt ₹{t.optionEntry.toFixed(1)} → ₹{t.optionCurrent.toFixed(1)} (Pk +{t.peakOptionPts.toFixed(1)}p)
                      </span>
                      <span
                        className={`font-bold ${
                          t.status === 'OPEN (LIVE)'
                            ? 'text-blue-700'
                            : t.pnlInr >= 0
                              ? 'text-emerald-700'
                              : 'text-red-700'
                        }`}
                      >
                        {t.status} · {t.rrAchieved >= 0 ? `+${t.rrAchieved.toFixed(2)}R` : `${t.rrAchieved.toFixed(2)}R`}
                      </span>
                    </div>
                  </div>
                );
              })}
          </div>

          {/* Desktop Table (>= md) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                  <th className="py-2.5 px-3"># / Entry → Exit</th>
                  <th className="py-2.5 px-3">ATM Strike</th>
                  <th className="py-2.5 px-3 text-right">Spot Move</th>
                  <th className="py-2.5 px-3 text-right">Option Move &amp; Peak</th>
                  <th className="py-2.5 px-3 text-right">Capital Req.</th>
                  <th className="py-2.5 px-3 text-right">SL / TSL / Target (% Cap)</th>
                  <th className="py-2.5 px-3 text-right">Risk vs Reward</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">P&amp;L (% of Cap)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {trades
                  .slice()
                  .reverse()
                  .map((t) => {
                    const pnlCapPct = calcCapitalPct(t.pnlInr, t.capitalRequired);
                    const slPct = calcCapitalPct(t.optionSlValue - t.optionEntry, t.optionEntry);
                    const tslPct = calcCapitalPct(t.optionTslValue - t.optionEntry, t.optionEntry);
                    const tgtPct = calcCapitalPct(t.optionTargetValue - t.optionEntry, t.optionEntry);

                    return (
                      <tr
                        key={`${t.tradeNo}-${t.entryTime}`}
                        className={t.isOpen ? 'bg-blue-50/50' : 'hover:bg-slate-50/70'}
                      >
                        <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                          <span className="font-bold text-slate-900">#{t.tradeNo}</span>{' '}
                          <span className="text-slate-700">{t.entryTime}</span>
                          <span className="block text-[11px] text-slate-500">
                            Armed {t.armedTime} · Exit {t.exitTime}
                          </span>
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 font-bold ${
                                t.direction === 'CE' ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {t.direction === 'CE' ? (
                                <TrendingUp className="w-3.5 h-3.5" />
                              ) : (
                                <TrendingDown className="w-3.5 h-3.5" />
                              )}
                              {t.strike} {t.direction}
                            </span>
                            <CopyStrikeButton copyText={t.displayName} />
                          </div>
                          <span className="block text-[11px] font-mono text-slate-500">
                            {t.quantity} Qty
                          </span>
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              t.spotMovedPts >= 0 ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {t.spotMovedPts >= 0 ? '+' : ''}
                            {t.spotMovedPts.toFixed(1)}p
                          </span>
                          <span className="block text-[11px] text-slate-500">
                            {t.entrySpot.toFixed(1)} → {t.currentSpot.toFixed(1)}
                          </span>
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              t.optionMovedPts >= 0 ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {t.optionMovedPts >= 0 ? '+' : ''}
                            {t.optionMovedPts.toFixed(1)}p
                          </span>
                          <span className="block text-[11px] text-slate-500">
                            ₹{t.optionEntry.toFixed(1)} → ₹{t.optionCurrent.toFixed(1)} (Pk +{t.peakOptionPts.toFixed(1)}p)
                          </span>
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          ₹{t.capitalRequired.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="text-red-700 font-semibold">
                            SL ₹{t.optionSlValue.toFixed(1)} ({formatSignedPct(slPct)})
                          </span>{' '}
                          /{' '}
                          <span className="text-amber-700 font-semibold">
                            TSL ₹{t.optionTslValue.toFixed(1)} ({formatSignedPct(tslPct)})
                          </span>{' '}
                          /{' '}
                          <span className="text-emerald-700 font-semibold">
                            Tgt ₹{t.optionTargetValue.toFixed(1)} ({formatSignedPct(tgtPct)})
                          </span>
                          <span className="block text-[11px] text-slate-500">
                            Spot SL {t.spotSl.toFixed(1)} · Tgt {t.spotTarget.toFixed(1)}
                          </span>
                        </td>

                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span
                            className={`font-bold ${
                              t.rrAchieved >= 0 ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {t.rrAchieved >= 0 ? `+${t.rrAchieved.toFixed(2)}R` : `${t.rrAchieved.toFixed(2)}R`}
                          </span>
                          <span className="block text-[11px] text-slate-500">
                            Risk ₹{t.riskInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })} / Tgt +₹{t.rewardTargetInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                          </span>
                        </td>

                        <td className="py-2.5 px-3 font-mono font-semibold whitespace-nowrap">
                          <span
                            className={
                              t.status === 'OPEN (LIVE)'
                                ? 'text-blue-700'
                                : t.pnlInr >= 0
                                  ? 'text-emerald-700'
                                  : 'text-red-700'
                            }
                          >
                            {t.status}
                          </span>
                        </td>

                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                            t.pnlInr >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {t.pnlInr >= 0 ? '+' : '-'}₹
                          {Math.abs(t.pnlInr).toLocaleString('en-IN', { maximumFractionDigits: 0 })}{' '}
                          <span className="text-[11px] font-extrabold">
                            ({formatSignedPct(pnlCapPct)})
                          </span>
                          <span className="block text-[11px] font-medium">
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
    </section>
  );
};

