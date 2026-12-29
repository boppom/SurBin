import React, { useMemo, useState } from 'react';
import { BellRing, Check, Copy, RefreshCw } from 'lucide-react';
import {
  ComputedBar,
  SpotRegimeAssessment,
  StrategyConfig,
  TodayTradeEntry,
} from '../types/screener';
import {
  buildTodayTradesForScanner,
  calcCapitalPct,
  calculateKeltnerOptionRisk,
  checkTrendAlignment,
  computeOptionBars,
  formatFyersOptionSymbol,
  formatSignedPct,
  scanKeltnerScanner,
} from '../utils/screenerEngine';
import { CopyStrikeButton } from './CopyStrikeButton';
import { KeltnerChart } from './KeltnerChart';
import { OptionStrikeChart } from './OptionStrikeChart';
import { TodayTradesPnLCard } from './TodayTradesPnLCard';

interface LiveChainQuote {
  ceLtp: number | null;
  peLtp: number | null;
  ceSymbol: string | null;
  peSymbol: string | null;
}

interface KeltnerScannerViewProps {
  bars: ComputedBar[];
  config: StrategyConfig;
  onChangeConfig: (next: StrategyConfig) => void;
  liveChainByWeek: Record<number, Record<number, LiveChainQuote>>;
  liveExpiryByWeek: Record<number, string>;
  liveFeedActive: boolean;
  syncingLive: boolean;
  onSyncLiveMarket: (weekOffsetOverride?: number) => void;
  onLogKeltnerAlert: (params: {
    barClose: number;
    barTime: string;
    dir: 'CE' | 'PE';
    reason: string;
    optionEntry: number;
    optionSlValue: number;
    optionTargetValue: number;
    spotSl: number;
    spotTarget: number;
    symbol: string;
    displayName: string;
    strike: number;
    quantity: number;
    capitalRequired: number;
  }) => void;
  onSyncTodayToJournal?: (trades: TodayTradeEntry[]) => void;
  onOpenJournal?: () => void;
  spotRegime?: SpotRegimeAssessment;
  regimeGateEnabled?: boolean;
}

export const KeltnerScannerView: React.FC<KeltnerScannerViewProps> = ({
  bars,
  config,
  onChangeConfig,
  liveChainByWeek,
  liveExpiryByWeek,
  liveFeedActive,
  syncingLive,
  onSyncLiveMarket,
  onLogKeltnerAlert,
  onSyncTodayToJournal,
  onOpenJournal,
  spotRegime,
  regimeGateEnabled = true,
}) => {
  const [chartView, setChartView] = useState<'both' | 'option' | 'spot'>('both');
  const [copiedType, setCopiedType] = useState<'strike' | 'symbol' | null>(null);

  const scan = useMemo(() => scanKeltnerScanner(bars, config), [bars, config]);

  const activeSide: 'CE' | 'PE' = scan.direction;
  const signalAtm = Math.round(scan.entrySpot / config.strikeStep) * config.strikeStep;
  const targetStrike =
    activeSide === 'CE'
      ? signalAtm + config.strikeOffset * config.strikeStep
      : signalAtm - config.strikeOffset * config.strikeStep;

  const currQuote = liveChainByWeek[0]?.[targetStrike];
  const nextQuote = liveChainByWeek[1]?.[targetStrike];
  const currLiveLtp =
    activeSide === 'CE' ? currQuote?.ceLtp ?? null : currQuote?.peLtp ?? null;
  const nextLiveLtp =
    activeSide === 'CE' ? nextQuote?.ceLtp ?? null : nextQuote?.peLtp ?? null;
  const liveMatchedLtp = config.expiryWeekOffset === 0 ? currLiveLtp : nextLiveLtp;

  const contract = useMemo(
    () =>
      formatFyersOptionSymbol(
        scan.entrySpot,
        activeSide,
        config.strikeStep,
        config.strikeOffset,
        config.lotSize,
        config.lots,
        config.estimatedAtmPremium,
        liveMatchedLtp,
        config.expiryWeekOffset,
        config.impliedVolatility,
        liveExpiryByWeek[config.expiryWeekOffset]
      ),
    [
      scan.entrySpot,
      activeSide,
      config.strikeStep,
      config.strikeOffset,
      config.lotSize,
      config.lots,
      config.estimatedAtmPremium,
      liveMatchedLtp,
      config.expiryWeekOffset,
      config.impliedVolatility,
      liveExpiryByWeek,
    ]
  );

  const currPreview = useMemo(
    () =>
      formatFyersOptionSymbol(
        scan.entrySpot,
        activeSide,
        config.strikeStep,
        config.strikeOffset,
        config.lotSize,
        config.lots,
        config.estimatedAtmPremium,
        currLiveLtp,
        0,
        config.impliedVolatility,
        liveExpiryByWeek[0]
      ),
    [
      scan.entrySpot,
      activeSide,
      config.strikeStep,
      config.strikeOffset,
      config.lotSize,
      config.lots,
      config.estimatedAtmPremium,
      currLiveLtp,
      config.impliedVolatility,
      liveExpiryByWeek,
    ]
  );

  const nextPreview = useMemo(
    () =>
      formatFyersOptionSymbol(
        scan.entrySpot,
        activeSide,
        config.strikeStep,
        config.strikeOffset,
        config.lotSize,
        config.lots,
        config.estimatedAtmPremium,
        nextLiveLtp,
        1,
        config.impliedVolatility,
        liveExpiryByWeek[1]
      ),
    [
      scan.entrySpot,
      activeSide,
      config.strikeStep,
      config.strikeOffset,
      config.lotSize,
      config.lots,
      config.estimatedAtmPremium,
      nextLiveLtp,
      config.impliedVolatility,
      liveExpiryByWeek,
    ]
  );

  const kcRisk = useMemo(
    () =>
      calculateKeltnerOptionRisk({
        optionEntry: contract.estimatedPremium,
        entrySpot: scan.entrySpot,
        kcMiddleSpot: scan.spotSl,
        optionType: activeSide,
        optionDelta: config.optionDelta,
      }),
    [contract.estimatedPremium, scan.entrySpot, scan.spotSl, activeSide, config.optionDelta]
  );

  const optionBars = useMemo(
    () =>
      computeOptionBars(
        bars,
        contract.strike,
        activeSide,
        contract.expiryInfo.dteDays,
        liveMatchedLtp,
        config.optionDelta,
        config.impliedVolatility,
        config.rsiPeriod,
        config.rsiWmaPeriod
      ),
    [
      bars,
      contract.strike,
      activeSide,
      contract.expiryInfo.dteDays,
      liveMatchedLtp,
      config.optionDelta,
      config.impliedVolatility,
      config.rsiPeriod,
      config.rsiWmaPeriod,
    ]
  );

  const kcTrendCheck = useMemo(
    () => checkTrendAlignment(spotRegime?.regime, activeSide),
    [spotRegime?.regime, activeSide]
  );
  const blockedByTrend = Boolean(regimeGateEnabled && spotRegime && !kcTrendCheck.allowed);

  const todayTrades = useMemo(
    () =>
      buildTodayTradesForScanner({
        scannerName: 'Keltner (50,1)',
        bars,
        cfg: config,
        liveChain: liveChainByWeek[config.expiryWeekOffset],
        liveExpiryIso: liveExpiryByWeek[config.expiryWeekOffset],
        regimeGateEnabled,
      }),
    [bars, config, liveChainByWeek, liveExpiryByWeek, regimeGateEnabled]
  );

  const handleCopy = async (type: 'strike' | 'symbol', value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedType(type);
    setTimeout(() => setCopiedType(null), 1800);
  };

  const chartSwitcher = (
    <div className="inline-flex items-center p-0.5 bg-slate-200/80 rounded-lg">
      <button
        type="button"
        onClick={() => setChartView('both')}
        className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
          chartView === 'both'
            ? 'bg-white text-slate-900 shadow-sm'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        Spot + Option
      </button>
      <button
        type="button"
        onClick={() => setChartView('option')}
        className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
          chartView === 'option'
            ? 'bg-white text-blue-700 shadow-sm'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        Option ({contract.strike} {activeSide})
      </button>
      <button
        type="button"
        onClick={() => setChartView('spot')}
        className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
          chartView === 'spot'
            ? 'bg-white text-slate-900 shadow-sm'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        Spot
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* 1. TOP: Today's Keltner (50,1) Trading Day Timeline */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Keltner ({config.kcPeriod}, {config.kcMult}) Trading Day Timeline ({scan.dayPrefix})
            </h2>
            <p className="text-xs text-slate-500">
              Intraday volatility-channel breakout timeline for NIFTY 15m candles.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSyncLiveMarket()}
            disabled={syncingLive}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingLive ? 'animate-spin' : ''}`} />
            <span>{syncingLive ? 'Syncing...' : 'Sync Live Market'}</span>
          </button>
        </div>

        <div className="max-h-[250px] overflow-y-auto divide-y divide-slate-100 text-xs">
          {scan.dayBars
            .slice()
            .reverse()
            .map((b) => {
              const isTrig = b.kcBullTrigger || b.kcBearTrigger;
              const isSetup = b.kcBullSetup || b.kcBearSetup;
              const rowSide: 'CE' | 'PE' =
                b.kcBullTrigger || b.kcBullSetup ? 'CE' : 'PE';
              const rowSpot =
                b.kcBullTrigger && b.kcSetupHigh
                  ? Math.max(b.kcSetupHigh, b.open)
                  : b.kcBearTrigger && b.kcSetupLow
                    ? Math.min(b.kcSetupLow, b.open)
                    : rowSide === 'CE'
                      ? b.high
                      : b.low;
              const rowAtm = Math.round(rowSpot / config.strikeStep) * config.strikeStep;
              const rowStrike =
                rowSide === 'CE'
                  ? rowAtm + config.strikeOffset * config.strikeStep
                  : rowAtm - config.strikeOffset * config.strikeStep;
              const rowQuote = liveChainByWeek[config.expiryWeekOffset]?.[rowStrike];
              const rowChainLtp =
                rowSide === 'CE' ? rowQuote?.ceLtp ?? null : rowQuote?.peLtp ?? null;
              const rowContract =
                isTrig || isSetup
                  ? formatFyersOptionSymbol(
                      rowSpot,
                      rowSide,
                      config.strikeStep,
                      config.strikeOffset,
                      config.lotSize,
                      config.lots,
                      config.estimatedAtmPremium,
                      rowChainLtp,
                      config.expiryWeekOffset,
                      config.impliedVolatility,
                      liveExpiryByWeek[config.expiryWeekOffset]
                    )
                  : null;
              const rowRisk = rowContract
                ? calculateKeltnerOptionRisk({
                    optionEntry: rowContract.estimatedPremium,
                    entrySpot: rowSpot,
                    kcMiddleSpot: b.kcMiddle,
                    optionType: rowSide,
                    optionDelta: config.optionDelta,
                  })
                : null;
              const volRatio = b.volSma > 0 ? b.volume / b.volSma : 0;

              return (
                <div
                  key={b.time}
                  className={`px-4 py-2 flex items-center justify-between gap-3 ${
                    isTrig ? 'bg-blue-50/70' : isSetup ? 'bg-amber-50/50' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
                      <span className="font-semibold text-slate-900">{b.time}</span>
                      <span className="text-slate-600">Spot {b.close.toFixed(1)}</span>
                      <span className="text-slate-500">
                        KC [{b.kcLower.toFixed(0)} · {b.kcMiddle.toFixed(0)} · {b.kcUpper.toFixed(0)}]
                      </span>
                      <span className={b.kcGoodVolume ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                        Vol {b.volSma > 0 ? `${volRatio.toFixed(1)}x` : 'Range'}
                      </span>
                    </div>
                    <p className="text-slate-600 truncate mt-0.5">{b.kcReason}</p>
                    {rowContract && rowRisk && (
                      <div className="flex flex-wrap items-center gap-1.5 font-mono tabular-nums text-[11px] text-slate-700 mt-0.5">
                        <span>
                          {rowStrike} {rowSide}
                        </span>
                        <CopyStrikeButton copyText={rowContract.displayName} />
                        <span>
                          · Entry ₹{rowContract.estimatedPremium.toFixed(2)} ·{' '}
                          <span className="text-red-700 font-semibold">
                            SL(KC Mid) ₹{rowRisk.optionSlValue.toFixed(2)}
                          </span>{' '}
                          ·{' '}
                          <span className="text-emerald-700 font-semibold">
                            1:2 Tgt ₹{rowRisk.optionTargetValue.toFixed(2)}
                          </span>
                        </span>
                      </div>
                    )}
                  </div>
                  <span
                    className={`font-mono font-bold shrink-0 ${
                      b.kcBullTrigger
                        ? 'text-emerald-700'
                        : b.kcBearTrigger
                          ? 'text-red-700'
                          : b.kcBullSetup || b.kcBearSetup
                            ? 'text-blue-700'
                            : 'text-slate-400'
                    }`}
                  >
                    {b.kcBullTrigger
                      ? 'ALERT CE'
                      : b.kcBearTrigger
                        ? 'ALERT PE'
                        : b.kcBullSetup
                          ? 'ARMED CE'
                          : b.kcBearSetup
                            ? 'ARMED PE'
                            : 'WAIT'}
                  </span>
                </div>
              );
            })}
        </div>
      </section>

      {/* 2. Option Strike Information (Keltner 50,1 + KC Middle Band SL + 1:2 Target) */}
      <section
        className={`rounded-xl border p-4 space-y-3.5 ${
          activeSide === 'CE'
            ? 'bg-emerald-50/70 border-emerald-300'
            : 'bg-red-50/70 border-red-300'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-600">
              Keltner ({config.kcPeriod}, {config.kcMult}) Scanner · Status{' '}
              <span className="font-mono font-bold text-slate-900">{scan.status}</span> ·{' '}
              <span className="font-mono font-semibold text-slate-800">{scan.signalTime}</span>
              <span className="mx-1.5 text-slate-400">·</span>
              <span className="text-slate-700">{scan.reason}</span>
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-0.5">
              <h2
                className={`text-xl sm:text-2xl font-extrabold tracking-tight ${
                  scan.status === 'WAIT'
                    ? 'text-slate-900'
                    : activeSide === 'CE'
                      ? 'text-emerald-900'
                      : 'text-red-900'
                }`}
              >
                {scan.status === 'ARMED'
                  ? `ON ${activeSide === 'CE' ? 'HIGH >' : 'LOW <'} ${scan.setupTriggerLevel?.toFixed(1)} → BUY ${contract.displayName}`
                  : scan.status === 'TRIGGERED'
                    ? `BUY ${contract.displayName}`
                    : `WATCH ${contract.displayName}`}{' '}
                · {contract.expiryInfo.expiryLabel} ({contract.expiryInfo.dteLabel})
              </h2>
              <CopyStrikeButton
                copyText={contract.displayName}
                label={`Copy ${contract.displayName}`}
                variant="dark"
                size="sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopy('strike', contract.displayName)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedType === 'strike' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>
                {copiedType === 'strike'
                  ? `Copied ${contract.displayName}!`
                  : `Copy Strike: ${contract.displayName}`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleCopy('symbol', contract.symbol)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-mono font-bold text-blue-900 bg-white border border-blue-300 rounded-lg hover:bg-blue-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedType === 'symbol' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedType === 'symbol' ? 'Copied Symbol!' : contract.symbol}</span>
            </button>
          </div>
        </div>

        {blockedByTrend && scan.status !== 'WAIT' && spotRegime && (
          <div className="px-3.5 py-2 bg-amber-600 text-white rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            <span className="font-bold">
              ENTRY BLOCKED · TREND NOT MATCHING ({spotRegime.regime.replace(/_/g, ' ')})
            </span>
            <span>{kcTrendCheck.reason}</span>
          </div>
        )}

        {/* Aligned Current Expiry & Next Expiry Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              onChangeConfig({ ...config, expiryWeekOffset: 0 });
              if (!liveChainByWeek[0]) onSyncLiveMarket(0);
            }}
            className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
              config.expiryWeekOffset === 0
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <div>
              <p
                className={`text-[11px] font-semibold uppercase tracking-wide ${
                  config.expiryWeekOffset === 0 ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                Current Weekly Expiry
              </p>
              <p className="text-sm font-bold font-mono tabular-nums mt-0.5">
                {currPreview.expiryInfo.expiryLabel} · {currPreview.expiryInfo.dteLabel}
              </p>
            </div>
            <div className="text-right font-mono tabular-nums shrink-0">
              <p className="text-sm font-extrabold">₹{currPreview.estimatedPremium.toFixed(2)}</p>
              <p
                className={`text-[11px] ${
                  config.expiryWeekOffset === 0 ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                {currPreview.strike} {activeSide}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onChangeConfig({ ...config, expiryWeekOffset: 1 });
              if (!liveChainByWeek[1]) onSyncLiveMarket(1);
            }}
            className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
              config.expiryWeekOffset === 1
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <div>
              <p
                className={`text-[11px] font-semibold uppercase tracking-wide ${
                  config.expiryWeekOffset === 1 ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                Next Weekly Expiry
              </p>
              <p className="text-sm font-bold font-mono tabular-nums mt-0.5">
                {nextPreview.expiryInfo.expiryLabel} · {nextPreview.expiryInfo.dteLabel}
              </p>
            </div>
            <div className="text-right font-mono tabular-nums shrink-0">
              <p className="text-sm font-extrabold">₹{nextPreview.estimatedPremium.toFixed(2)}</p>
              <p
                className={`text-[11px] ${
                  config.expiryWeekOffset === 1 ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                {nextPreview.strike} {activeSide}
              </p>
            </div>
          </button>
        </div>

        {/* Read-Only KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
          <div className="bg-white border border-slate-200 rounded-lg p-2.5 sm:p-3">
            <p className="text-[11px] sm:text-xs font-medium text-slate-500">ATM Strike &amp; Trigger</p>
            <div className="flex flex-wrap items-center gap-2 mt-0.5">
              <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-blue-700">
                {contract.strike} {activeSide}
              </p>
              <CopyStrikeButton copyText={contract.displayName} />
            </div>
            <p className="text-[11px] font-mono text-slate-600">
              {activeSide === 'CE' ? 'High >' : 'Low <'} {scan.entrySpot.toFixed(1)}
            </p>
          </div>

          <div className="bg-white border border-blue-200 rounded-lg p-2.5 sm:p-3">
            <p className="text-[11px] sm:text-xs font-medium text-slate-500">Live Option LTP</p>
            <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-slate-900 mt-0.5">
              ₹{contract.estimatedPremium.toFixed(2)}
            </p>
            <p className="text-[11px] font-mono text-slate-500 truncate">
              {liveMatchedLtp
                ? `Live NSE Feed · ${contract.expiryInfo.expiryLabel}`
                : liveFeedActive
                  ? 'Weekly BS Fallback'
                  : 'Syncing live option LTP...'}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-2.5 sm:p-3">
            <p className="text-[11px] sm:text-xs font-medium text-slate-500">Capital Required</p>
            <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-slate-900 mt-0.5">
              ₹{contract.capitalRequired.toLocaleString('en-IN')}
            </p>
            <p className="text-[11px] sm:text-xs font-mono text-slate-600">
              {contract.quantity} Qty (Lot {config.lotSize})
            </p>
          </div>

          <div className="bg-white border border-red-200 rounded-lg p-2.5 sm:p-3">
            <p className="text-[11px] sm:text-xs font-semibold text-red-700">
              SL Value (KC Mid Band)
            </p>
            <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-red-700 mt-0.5">
              ₹{kcRisk.optionSlValue.toFixed(2)}{' '}
              <span className="text-xs font-bold">
                ({formatSignedPct(calcCapitalPct(-kcRisk.optionRiskPts, contract.estimatedPremium))})
              </span>
            </p>
            <p className="text-[11px] font-mono text-slate-600">
              KC Mid {scan.spotSl.toFixed(1)} · Risk -₹{Math.round(kcRisk.optionRiskPts * contract.quantity).toLocaleString('en-IN')}
            </p>
          </div>

          <div className="bg-white border border-emerald-200 rounded-lg p-2.5 sm:p-3 col-span-2 sm:col-span-2 lg:col-span-1">
            <p className="text-[11px] sm:text-xs font-semibold text-emerald-700">
              Target Value (1:2 R:R)
            </p>
            <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-emerald-700 mt-0.5">
              ₹{kcRisk.optionTargetValue.toFixed(2)}{' '}
              <span className="text-xs font-bold">
                ({formatSignedPct(calcCapitalPct(kcRisk.optionRewardPts, contract.estimatedPremium))})
              </span>
            </p>
            <p className="text-[11px] font-mono text-slate-600">
              Spot Tgt {scan.spotTarget.toFixed(1)} · Gain +₹{Math.round(kcRisk.optionRewardPts * contract.quantity).toLocaleString('en-IN')}
            </p>
          </div>
        </div>
      </section>

      {/* Today's Entries, Dynamic TSL & Live P&L Status */}
      <TodayTradesPnLCard
        scannerName="Keltner (50,1)"
        trades={todayTrades}
        armedSetup={{
          status: scan.status,
          direction: activeSide,
          signalTime: scan.signalTime,
          triggerLevel: scan.setupTriggerLevel,
          strikeLabel: contract.displayName,
          optionLtp: contract.estimatedPremium,
          capitalRequired: contract.capitalRequired,
          optionSl: kcRisk.optionSlValue,
          optionTarget: kcRisk.optionTargetValue,
          spotSl: scan.spotSl,
          blockedReason:
            blockedByTrend && spotRegime
              ? `${kcTrendCheck.reason} (${spotRegime.regime.replace(/_/g, ' ')})`
              : undefined,
        }}
        onSyncToJournal={
          onSyncTodayToJournal ? () => onSyncTodayToJournal(todayTrades) : undefined
        }
        onOpenSeparateJournal={onOpenJournal}
      />

      {/* 3. 3-TAB DESKTOP CHART VIEW (Spot + Option | Option | Spot) */}
      <div className="space-y-3">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-slate-900">Chart View:</span>
            {chartSwitcher}
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            Spot {scan.latestBar.close.toFixed(1)} · {contract.displayName} ₹
            {contract.estimatedPremium.toFixed(2)}
          </span>
        </div>

        {chartView === 'both' && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <KeltnerChart
              bars={bars}
              tradeLevels={{
                entryPrice: scan.entrySpot,
                slPrice: scan.spotSl,
                targetPrice: scan.spotTarget,
                side: activeSide,
              }}
              optionSummary={{
                strikeLabel: contract.displayName,
                entryPremium: contract.estimatedPremium,
                slValue: kcRisk.optionSlValue,
                targetValue: kcRisk.optionTargetValue,
                capitalRequired: contract.capitalRequired,
              }}
              kcPeriod={config.kcPeriod}
              kcMult={config.kcMult}
            />
            <OptionStrikeChart
              bars={optionBars}
              strikeLabel={contract.displayName}
              fyersSymbol={contract.symbol}
              optionType={activeSide}
              entryPremium={contract.estimatedPremium}
              slPremium={kcRisk.optionSlValue}
              trailingSlPremium={kcRisk.optionSlValue}
              targetPremium={kcRisk.optionTargetValue}
              capitalRequired={contract.capitalRequired}
              expiryBadge={`${contract.expiryInfo.expiryLabel} · ${contract.expiryInfo.dteLabel}`}
              strategyMode="keltner"
              rsiPeriod={config.rsiPeriod}
              rsiWmaPeriod={config.rsiWmaPeriod}
            />
          </div>
        )}

        {chartView === 'option' && (
          <OptionStrikeChart
            bars={optionBars}
            strikeLabel={contract.displayName}
            fyersSymbol={contract.symbol}
            optionType={activeSide}
            entryPremium={contract.estimatedPremium}
            slPremium={kcRisk.optionSlValue}
            trailingSlPremium={kcRisk.optionSlValue}
            targetPremium={kcRisk.optionTargetValue}
            capitalRequired={contract.capitalRequired}
            expiryBadge={`${contract.expiryInfo.expiryLabel} · ${contract.expiryInfo.dteLabel}`}
            strategyMode="keltner"
            rsiPeriod={config.rsiPeriod}
            rsiWmaPeriod={config.rsiWmaPeriod}
          />
        )}

        {chartView === 'spot' && (
          <KeltnerChart
            bars={bars}
            tradeLevels={{
              entryPrice: scan.entrySpot,
              slPrice: scan.spotSl,
              targetPrice: scan.spotTarget,
              side: activeSide,
            }}
            optionSummary={{
              strikeLabel: contract.displayName,
              entryPremium: contract.estimatedPremium,
              slValue: kcRisk.optionSlValue,
              targetValue: kcRisk.optionTargetValue,
              capitalRequired: contract.capitalRequired,
            }}
            kcPeriod={config.kcPeriod}
            kcMult={config.kcMult}
          />
        )}
      </div>

      {/* 4. Keltner (50,1) Scanner Overview */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Keltner ({config.kcPeriod}, {config.kcMult}) + Volume Scanner
          </h2>
          <p className="text-xs text-slate-500">
            Intraday volatility-channel breakout scanner with volume confirmation for NIFTY ATM options.
          </p>
        </div>
        <button
          type="button"
          disabled={blockedByTrend}
          onClick={() => {
            if (blockedByTrend) return;
            onLogKeltnerAlert({
              barClose: scan.entrySpot,
              barTime: scan.signalTime,
              dir: activeSide,
              reason: scan.reason,
              optionEntry: contract.estimatedPremium,
              optionSlValue: kcRisk.optionSlValue,
              optionTargetValue: kcRisk.optionTargetValue,
              spotSl: scan.spotSl,
              spotTarget: scan.spotTarget,
              symbol: contract.symbol,
              displayName: contract.displayName,
              strike: contract.strike,
              quantity: contract.quantity,
              capitalRequired: contract.capitalRequired,
            });
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
            blockedByTrend
              ? 'bg-amber-100 text-amber-900 border border-amber-300 cursor-not-allowed'
              : 'text-white bg-slate-900 hover:bg-slate-800 cursor-pointer'
          }`}
        >
          <BellRing className="w-3.5 h-3.5" />
          <span>{blockedByTrend ? 'Entry Blocked (Trend Mismatch)' : 'Log KC Alert'}</span>
        </button>
      </div>
    </div>
  );
};
