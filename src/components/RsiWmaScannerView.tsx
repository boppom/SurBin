import React, { useMemo, useState } from 'react';
import { BellRing, RefreshCw } from 'lucide-react';
import {
  Candle,
  ComputedBar,
  SpotRegimeAssessment,
  StrategyConfig,
  TodayTradeEntry,
} from '../types/screener';
import {
  aggregateCandlesTo1h,
  buildTodayTradesForScanner,
  calcCapitalPct,
  calculateRsiWmaOptionRisk,
  checkTrendAlignment,
  computeOptionBars,
  doesBarTouchLevel,
  formatFyersOptionSymbol,
  formatSignedPct,
  RSI_OPTION_VWAP_TOLERANCE,
  RSI_STRIKE_OFFSET,
  scanRsiWmaScanner,
} from '../utils/screenerEngine';
import { CopyStrikeButton } from './CopyStrikeButton';
import { OptionStrikeChart } from './OptionStrikeChart';
import { RsiWmaChart } from './RsiWmaChart';
import { TodayTradesPnLCard } from './TodayTradesPnLCard';
import { FyersConnectionCard, FyersSessionStatus } from './FyersConnectionCard';

interface LiveChainQuote {
  ceLtp: number | null;
  peLtp: number | null;
  ceSymbol: string | null;
  peSymbol: string | null;
}

interface RsiWmaScannerViewProps {
  bars: ComputedBar[];
  config: StrategyConfig;
  onChangeConfig: (next: StrategyConfig) => void;
  liveChainByWeek: Record<number, Record<number, LiveChainQuote>>;
  liveExpiryByWeek: Record<number, string>;
  liveOptionCandlesBySymbol?: Record<string, Candle[]>;
  liveFeedActive: boolean;
  syncingLive: boolean;
  onSyncLiveMarket: (weekOffsetOverride?: number) => void;
  onLogRsiAlert: (params: {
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
  fyersStatus?: FyersSessionStatus;
  onRefreshFyersStatus?: () => void;
  onLogoutFyers?: () => Promise<void>;
  spotRegime?: SpotRegimeAssessment;
  spotRegimeBars?: ComputedBar[];
  regimeGateEnabled?: boolean;
}

export const RsiWmaScannerView: React.FC<RsiWmaScannerViewProps> = ({
  bars,
  config,
  onChangeConfig,
  liveChainByWeek,
  liveExpiryByWeek,
  liveOptionCandlesBySymbol,
  syncingLive,
  onSyncLiveMarket,
  onLogRsiAlert,
  onSyncTodayToJournal,
  onOpenJournal,
  fyersStatus,
  onRefreshFyersStatus,
  onLogoutFyers,
  spotRegime,
  spotRegimeBars,
  regimeGateEnabled = true,
}) => {
  const [chartView, setChartView] = useState<'both' | 'option' | 'spot'>('both');

  const scan = useMemo(() => scanRsiWmaScanner(bars, config), [bars, config]);

  const activeSide: 'CE' | 'PE' = scan.direction;
  const signalAtm = Math.round(scan.entrySpot / config.strikeStep) * config.strikeStep;
  const atmTag = activeSide === 'CE' ? `ATM+${RSI_STRIKE_OFFSET}` : `ATM-${RSI_STRIKE_OFFSET}`;
  const targetStrike =
    activeSide === 'CE'
      ? signalAtm + RSI_STRIKE_OFFSET * config.strikeStep
      : signalAtm - RSI_STRIKE_OFFSET * config.strikeStep;

  const currQuote = liveChainByWeek[0]?.[targetStrike];
  const nextQuote = liveChainByWeek[1]?.[targetStrike];
  const currLiveLtp =
    activeSide === 'CE' ? currQuote?.ceLtp ?? null : currQuote?.peLtp ?? null;
  const nextLiveLtp =
    activeSide === 'CE' ? nextQuote?.ceLtp ?? null : nextQuote?.peLtp ?? null;
  const liveMatchedLtp = config.expiryWeekOffset === 0 ? currLiveLtp : nextLiveLtp;
  const activeChainQuote = config.expiryWeekOffset === 0 ? currQuote : nextQuote;
  const activeContractSymbol =
    activeSide === 'CE'
      ? activeChainQuote?.ceSymbol ?? null
      : activeChainQuote?.peSymbol ?? null;
  const hourlyOptionCandlesBySymbol = useMemo(() => {
    if (!liveOptionCandlesBySymbol) return undefined;
    const out: Record<string, Candle[]> = {};
    for (const [sym, rows] of Object.entries(liveOptionCandlesBySymbol)) {
      if (Array.isArray(rows) && rows.length > 0) {
        out[sym] = aggregateCandlesTo1h(rows);
      }
    }
    return out;
  }, [liveOptionCandlesBySymbol]);
  const realOptionCandles = activeContractSymbol
    ? hourlyOptionCandlesBySymbol?.[activeContractSymbol]
    : undefined;

  const contract = useMemo(
    () =>
      formatFyersOptionSymbol(
        scan.entrySpot,
        activeSide,
        config.strikeStep,
        RSI_STRIKE_OFFSET,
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
        RSI_STRIKE_OFFSET,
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
        RSI_STRIKE_OFFSET,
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
      config.lotSize,
      config.lots,
      config.estimatedAtmPremium,
      nextLiveLtp,
      config.impliedVolatility,
      liveExpiryByWeek,
    ]
  );

  const todayTrades = useMemo(
    () =>
      buildTodayTradesForScanner({
        scannerName: 'RSI(4)/WMA(21)',
        bars,
        cfg: config,
        liveChain: liveChainByWeek[config.expiryWeekOffset],
        liveExpiryIso: liveExpiryByWeek[config.expiryWeekOffset],
        realOptionCandlesBySymbol: hourlyOptionCandlesBySymbol,
        regimeGateEnabled,
        spotRegimeBars,
      }),
    [
      bars,
      config,
      liveChainByWeek,
      liveExpiryByWeek,
      hourlyOptionCandlesBySymbol,
      regimeGateEnabled,
      spotRegimeBars,
    ]
  );

  const latestOpenTrade = useMemo(
    () => [...todayTrades].reverse().find((t) => t.isOpen) ?? null,
    [todayTrades]
  );

  const matchedTriggeredTrade = useMemo(() => {
    if (scan.status !== 'TRIGGERED') return null;
    if (latestOpenTrade) return latestOpenTrade;
    return (
      [...todayTrades]
        .reverse()
        .find((t) => t.entryTime === scan.signalTime && t.direction === activeSide) ??
      null
    );
  }, [scan.status, scan.signalTime, activeSide, latestOpenTrade, todayTrades]);

  const effectiveEntryPremium =
    matchedTriggeredTrade?.optionEntry ?? contract.estimatedPremium;
  const liveChainDisplayLtp =
    liveMatchedLtp && liveMatchedLtp > 0 ? liveMatchedLtp : contract.estimatedPremium;

  const rsiRisk = useMemo(
    () =>
      calculateRsiWmaOptionRisk({
        optionEntry: effectiveEntryPremium,
        entrySpot: scan.entrySpot,
        candleSlSpot: scan.spotSl,
        optionType: activeSide,
        optionDelta: config.optionDelta,
        mode: 'rsi_wma',
      }),
    [effectiveEntryPremium, scan.entrySpot, scan.spotSl, activeSide, config.optionDelta]
  );

  const spotOneToOne = Number(
    (activeSide === 'CE'
      ? scan.entrySpot + rsiRisk.spotRiskPts
      : scan.entrySpot - rsiRisk.spotRiskPts
    ).toFixed(1)
  );
  const spotTwoToOne = Number(
    (activeSide === 'CE'
      ? scan.entrySpot + rsiRisk.spotRiskPts * 2
      : scan.entrySpot - rsiRisk.spotRiskPts * 2
    ).toFixed(1)
  );
  const spotTslAt1R = Number(scan.entrySpot.toFixed(1));
  const spotTslAt2R = Number(
    (activeSide === 'CE'
      ? scan.entrySpot + rsiRisk.spotRiskPts * 1.5
      : scan.entrySpot - rsiRisk.spotRiskPts * 1.5
    ).toFixed(1)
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
        config.rsiWmaPeriod,
        realOptionCandles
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
      realOptionCandles,
    ]
  );

  const latestOptBar = optionBars[optionBars.length - 1] ?? null;
  const latestOptVwap =
    latestOptBar &&
    typeof latestOptBar.vwap === 'number' &&
    Number.isFinite(latestOptBar.vwap)
      ? latestOptBar.vwap
      : null;
  const optVwapDiff =
    latestOptVwap !== null
      ? Number((liveChainDisplayLtp - latestOptVwap).toFixed(2))
      : null;
  const optVwapAbsDiff = optVwapDiff !== null ? Math.abs(optVwapDiff) : null;
  const isOptionLiveNearVwap =
    optVwapAbsDiff !== null && optVwapAbsDiff <= RSI_OPTION_VWAP_TOLERANCE;
  const isLatestOptBarTouchingVwap = Boolean(
    latestOptBar &&
      doesBarTouchLevel(latestOptBar, latestOptBar.vwap, RSI_OPTION_VWAP_TOLERANCE)
  );
  const rsiTrendCheck = useMemo(
    () => checkTrendAlignment(spotRegime?.regime, activeSide),
    [spotRegime?.regime, activeSide]
  );
  const blockedByTrend = Boolean(regimeGateEnabled && spotRegime && !rsiTrendCheck.allowed);
  const hasArmedSetup = scan.status === 'ARMED' || scan.status === 'TRIGGERED';
  const isRsiEntryReady = hasArmedSetup && isOptionLiveNearVwap && !blockedByTrend;

  const rsiBullishBias = scan.latestBar.rsi4 >= scan.latestBar.rsiWma21;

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
      {fyersStatus && onRefreshFyersStatus && onLogoutFyers && (
        <FyersConnectionCard
          compact
          status={fyersStatus}
          onRefreshStatus={onRefreshFyersStatus}
          onLogout={onLogoutFyers}
          orderDraft={{
            symbol: activeContractSymbol ?? contract.symbol,
            displayName: contract.displayName,
            qty: contract.quantity,
            side: 1,
            estPrice: effectiveEntryPremium,
            scannerTag: 'RSIWMA1H',
          }}
          orderBlockedReason={
            blockedByTrend && spotRegime
              ? `${rsiTrendCheck.reason} — ${spotRegime.regime.replace(/_/g, ' ')}.`
              : isRsiEntryReady
                ? undefined
                : hasArmedSetup
                  ? latestOptVwap !== null && optVwapDiff !== null
                    ? `Spot ${activeSide} armed (${scan.setupTime}) — waiting for ${contract.strike} ${activeSide} (${atmTag}) LTP ₹${liveChainDisplayLtp.toFixed(2)} to touch Option VWAP ₹${latestOptVwap.toFixed(2)} (±₹${RSI_OPTION_VWAP_TOLERANCE.toFixed(2)}; currently ${optVwapDiff >= 0 ? '+' : ''}₹${optVwapDiff.toFixed(2)} away).`
                    : `Spot ${activeSide} armed — waiting for ${contract.strike} ${activeSide} (${atmTag}) Option VWAP data.`
                  : `Waiting for Spot RSI/WMA armed candle — once formed, tracks ${atmTag} strike for Option VWAP touch (±₹${RSI_OPTION_VWAP_TOLERANCE}).`
          }
        />
      )}

      {/* 1. TOP: RSI(4) / WMA(21) Day Timeline */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              RSI({config.rsiPeriod}) / WMA({config.rsiWmaPeriod}) Day Timeline (
              {scan.dayPrefix})
            </h2>
            <p className="text-xs text-slate-500">
              Intraday 1h oscillator swing timeline for NIFTY spot &amp; ATM options.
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
              const isTrig = b.rsiBullTrigger || b.rsiBearTrigger;
              const isArmed = !isTrig && (b.rsiCrossUp || b.rsiCrossDown);

              return (
                <div
                  key={b.time}
                  className={`px-4 py-2 flex items-center justify-between gap-3 ${
                    isTrig
                      ? 'bg-blue-50/70'
                      : isArmed
                        ? 'bg-amber-50/50'
                        : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
                      <span className="font-semibold text-slate-900">{b.time}</span>
                      <span className="text-slate-700">Spot {b.close.toFixed(1)}</span>
                      <span className="text-violet-700 font-semibold">
                        RSI {b.rsi4.toFixed(1)}
                      </span>
                      <span className="text-emerald-700 font-semibold">
                        WMA {b.rsiWma21.toFixed(1)}
                      </span>
                    </div>
                    <p className="text-slate-600 truncate mt-0.5">{b.rsiReason}</p>
                  </div>
                  <span
                    className={`font-mono font-bold shrink-0 ${
                      b.rsiBullTrigger
                        ? 'text-emerald-700'
                        : b.rsiBearTrigger
                          ? 'text-red-700'
                          : isArmed
                            ? 'text-blue-700'
                            : 'text-slate-400'
                    }`}
                  >
                    {b.rsiBullTrigger
                      ? 'BUY CE'
                      : b.rsiBearTrigger
                        ? 'BUY PE'
                        : isArmed
                          ? b.rsiCrossUp
                            ? 'ARMED CE'
                            : 'ARMED PE'
                          : 'WAIT'}
                  </span>
                </div>
              );
            })}
        </div>
      </section>

      {/* 2. CLEAN ABOVE-CHART TRADE LEVELS CARD (NO OPTION CHAIN, CLEAR SL / TSL / TARGET VALUES) */}
      <section
        className={`rounded-xl border p-4 space-y-3 ${
          activeSide === 'CE'
            ? 'bg-emerald-50/50 border-emerald-300'
            : 'bg-red-50/50 border-red-300'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
              <span
                className={`px-2 py-0.5 rounded font-bold text-white ${
                  scan.status === 'WAIT'
                    ? 'bg-slate-600'
                    : activeSide === 'CE'
                      ? 'bg-emerald-700'
                      : 'bg-red-700'
                }`}
              >
                {scan.status === 'TRIGGERED'
                  ? `BUY ${activeSide}`
                  : scan.status === 'ARMED'
                    ? `ARMED ${activeSide}`
                    : 'WAIT'}
              </span>
              <span className="font-semibold text-slate-800">{scan.signalTime}</span>
              <span className="text-slate-400">·</span>
              <span
                className={`font-semibold ${
                  rsiBullishBias ? 'text-emerald-800' : 'text-red-800'
                }`}
              >
                RSI({config.rsiPeriod}) {scan.latestBar.rsi4.toFixed(1)} {rsiBullishBias ? '≥' : '<'}{' '}
                WMA({config.rsiWmaPeriod}) {scan.latestBar.rsiWma21.toFixed(1)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">
                {contract.displayName} · {contract.expiryInfo.expiryLabel} (
                {contract.expiryInfo.dteLabel})
              </h2>
              <CopyStrikeButton
                copyText={contract.displayName}
                label={`Copy ${contract.displayName}`}
                variant="dark"
                size="sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {/* Compact Aligned Weekly Expiry Switcher */}
            <div className="grid grid-cols-2 sm:inline-flex items-center p-0.5 bg-white border border-slate-300 rounded-lg font-mono tabular-nums text-xs w-full sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  onChangeConfig({ ...config, expiryWeekOffset: 0 });
                  if (!liveChainByWeek[0]) onSyncLiveMarket(0);
                }}
                className={`px-2.5 py-2 sm:py-1.5 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap text-center ${
                  config.expiryWeekOffset === 0
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {currPreview.expiryInfo.expiryLabel} · ₹
                {currPreview.estimatedPremium.toFixed(1)}
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeConfig({ ...config, expiryWeekOffset: 1 });
                  if (!liveChainByWeek[1]) onSyncLiveMarket(1);
                }}
                className={`px-2.5 py-2 sm:py-1.5 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap text-center ${
                  config.expiryWeekOffset === 1
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {nextPreview.expiryInfo.expiryLabel} · ₹
                {nextPreview.estimatedPremium.toFixed(1)}
              </button>
            </div>

            <CopyStrikeButton
              copyText={contract.symbol}
              label={contract.symbol}
              variant="subtle"
              size="sm"
            />

            <button
              type="button"
              onClick={() => onSyncLiveMarket()}
              disabled={syncingLive}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncingLive ? 'animate-spin' : ''}`}
              />
              <span>{syncingLive ? 'Syncing...' : 'Sync'}</span>
            </button>
          </div>
        </div>

        {/* Armed / Option VWAP Entry Strip (spot breakout ignored, ATM+1 strike) */}
        {blockedByTrend && hasArmedSetup && spotRegime ? (
          <div className="px-3.5 py-2 bg-amber-600 text-white rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">
                ENTRY BLOCKED · TREND NOT MATCHING ({spotRegime.regime.replace(/_/g, ' ')}) · {contract.displayName} ({atmTag})
              </span>
              <CopyStrikeButton copyText={contract.displayName} />
            </div>
            <span>{rsiTrendCheck.reason}</span>
          </div>
        ) : hasArmedSetup ? (
          <div
            className={`px-3.5 py-2 text-white rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums ${
              isOptionLiveNearVwap ? 'bg-emerald-700' : 'bg-blue-600'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">
                {isOptionLiveNearVwap
                  ? `ENTRY READY · ${contract.displayName} (${atmTag}) AT OPTION VWAP (±₹${RSI_OPTION_VWAP_TOLERANCE})`
                  : `ARMED ${activeSide} (${scan.setupTime}) · WATCH ${contract.displayName} (${atmTag}) FOR VWAP TOUCH (±₹${RSI_OPTION_VWAP_TOLERANCE})`}
              </span>
              <CopyStrikeButton copyText={contract.displayName} />
            </div>
            <span>
              Opt LTP ₹{liveChainDisplayLtp.toFixed(2)}
              {latestOptVwap !== null && optVwapDiff !== null
                ? ` vs Opt VWAP ₹${latestOptVwap.toFixed(2)} (${optVwapDiff >= 0 ? '+' : ''}₹${optVwapDiff.toFixed(2)})`
                : ' · Opt VWAP syncing...'}
              {!isOptionLiveNearVwap && isLatestOptBarTouchingVwap ? ' · Bar touched VWAP' : ''}
            </span>
          </div>
        ) : null}

        {/* Clear Numeric SL / TSL / Target Value Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <div className="bg-white border border-slate-200 rounded-lg p-2.5 sm:p-3">
            <p className="text-[11px] font-medium text-slate-500">
              {liveMatchedLtp && liveMatchedLtp > 0
                ? 'Live Option Chain LTP'
                : 'Option Entry Value'}{' '}
              (Lot {config.lotSize})
            </p>
            <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-blue-700 mt-0.5">
              ₹{liveChainDisplayLtp.toFixed(2)}
            </p>
            <p className="text-[11px] font-mono text-slate-600">
              {latestOptVwap !== null && optVwapDiff !== null ? (
                <span className={isOptionLiveNearVwap ? 'text-emerald-700 font-bold' : 'text-fuchsia-700 font-semibold'}>
                  VWAP ₹{latestOptVwap.toFixed(2)} ({optVwapDiff >= 0 ? '+' : ''}₹{optVwapDiff.toFixed(2)})
                </span>
              ) : matchedTriggeredTrade ? (
                `Entry ₹${effectiveEntryPremium.toFixed(2)} · Cap ₹${Math.round(
                  effectiveEntryPremium * contract.quantity
                ).toLocaleString('en-IN')}`
              ) : (
                `Spot ${scan.entrySpot.toFixed(1)} · Cap ₹${contract.capitalRequired.toLocaleString('en-IN')}`
              )}
            </p>
          </div>

          <div className="bg-white border border-red-200 rounded-lg p-2.5 sm:p-3">
            <p className="text-[11px] font-semibold text-red-700">
              Initial SL (Candle {activeSide === 'CE' ? 'Low' : 'High'})
            </p>
            <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-red-700 mt-0.5">
              ₹{rsiRisk.optionSlValue.toFixed(2)}{' '}
              <span className="text-xs font-bold">
                ({formatSignedPct(calcCapitalPct(-rsiRisk.optionRiskPts, effectiveEntryPremium))})
              </span>
            </p>
            <p className="text-[11px] font-mono text-slate-600">
              Spot SL {scan.spotSl.toFixed(1)} (-₹
              {Math.round(rsiRisk.optionRiskPts * contract.quantity).toLocaleString(
                'en-IN'
              )}
              )
            </p>
          </div>

          <div className="bg-white border border-amber-200 rounded-lg p-2.5 sm:p-3">
            <p className="text-[11px] font-semibold text-amber-800">
              Target 1 (1:1) → TSL Entry
            </p>
            <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-amber-700 mt-0.5">
              ₹{rsiRisk.optionTslAt1R.toFixed(2)}{' '}
              <span className="text-xs font-bold">(0.0%)</span>
            </p>
            <p className="text-[11px] font-mono text-slate-600">
              T1 ₹{rsiRisk.optionTarget1Value.toFixed(1)} ({formatSignedPct(calcCapitalPct(rsiRisk.optionRiskPts, effectiveEntryPremium))}) · {spotTslAt1R}
            </p>
          </div>

          <div className="bg-white border border-amber-300 rounded-lg p-2.5 sm:p-3">
            <p className="text-[11px] font-semibold text-amber-900">
              Target 2 (1:2) → TSL (1.5R)
            </p>
            <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-amber-800 mt-0.5">
              ₹{rsiRisk.optionTslAt2R.toFixed(2)}{' '}
              <span className="text-xs font-bold">
                ({formatSignedPct(calcCapitalPct(rsiRisk.optionRiskPts * 1.5, effectiveEntryPremium))})
              </span>
            </p>
            <p className="text-[11px] font-mono text-slate-600">
              T2 ₹{rsiRisk.optionTarget2Value.toFixed(1)} ({formatSignedPct(calcCapitalPct(rsiRisk.optionRiskPts * 2, effectiveEntryPremium))}) · +₹
              {Math.round(
                rsiRisk.optionRiskPts * 1.5 * contract.quantity
              ).toLocaleString('en-IN')}
            </p>
          </div>

          <div className="bg-white border border-emerald-200 rounded-lg p-2.5 sm:p-3 col-span-2 sm:col-span-2 lg:col-span-1">
            <p className="text-[11px] font-semibold text-emerald-700">
              Target 3 (1:3) → TSL 2.5R
            </p>
            <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-emerald-700 mt-0.5">
              ₹{rsiRisk.optionTarget3Value.toFixed(2)}{' '}
              <span className="text-xs font-bold">
                ({formatSignedPct(calcCapitalPct(rsiRisk.optionRewardPts, effectiveEntryPremium))})
              </span>
            </p>
            <p className="text-[11px] font-mono text-slate-600">
              TSL ₹{rsiRisk.optionTslAt3R.toFixed(1)} ({formatSignedPct(calcCapitalPct(rsiRisk.optionRiskPts * 2.5, effectiveEntryPremium))}) · +₹
              {Math.round(rsiRisk.optionRewardPts * contract.quantity).toLocaleString(
                'en-IN'
              )}
            </p>
          </div>
        </div>
      </section>

      {/* 2. CHARTS DIRECTLY ABOVE THE FOLD (Spot + Option | Option | Spot) */}
      <div className="space-y-3">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-slate-900">Chart View:</span>
            {chartSwitcher}
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-600">
            Spot {scan.latestBar.close.toFixed(1)} · RSI({config.rsiPeriod}){' '}
            {scan.latestBar.rsi4.toFixed(1)} · WMA({config.rsiWmaPeriod}){' '}
            {scan.latestBar.rsiWma21.toFixed(1)}
          </span>
        </div>

        {chartView === 'both' && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <RsiWmaChart
              bars={bars}
              tradeLevels={{
                entryPrice: scan.entrySpot,
                slPrice: scan.spotSl,
                targetPrice: scan.spotTarget,
                side: activeSide,
              }}
              optionSummary={{
                strikeLabel: contract.displayName,
                entryPremium: effectiveEntryPremium,
                slValue: rsiRisk.optionSlValue,
                targetValue: rsiRisk.optionTargetValue,
                capitalRequired: Math.round(effectiveEntryPremium * contract.quantity),
              }}
              rsiPeriod={config.rsiPeriod}
              rsiWmaPeriod={config.rsiWmaPeriod}
              timeframeLabel="1h"
            />
            <OptionStrikeChart
              bars={optionBars}
              strikeLabel={contract.displayName}
              fyersSymbol={activeContractSymbol ?? contract.symbol}
              optionType={activeSide}
              entryPremium={effectiveEntryPremium}
              slPremium={rsiRisk.optionSlValue}
              trailingSlPremium={
                latestOpenTrade ? latestOpenTrade.optionTslValue : rsiRisk.optionSlValue
              }
              target1Premium={rsiRisk.optionTarget1Value}
              target1Label="T1 1:1 (TSL→BE)"
              target2Premium={rsiRisk.optionTarget2Value}
              target2Label="T2 1:2 (TSL 1.5R)"
              targetPremium={rsiRisk.optionTargetValue}
              targetLabel="TARGET 3 (1:3)"
              capitalRequired={Math.round(effectiveEntryPremium * contract.quantity)}
              expiryBadge={`${contract.expiryInfo.expiryLabel} · ${contract.expiryInfo.dteLabel}`}
              strategyMode="rsi_wma"
              showRsiOscillator={true}
              rsiPeriod={config.rsiPeriod}
              rsiWmaPeriod={config.rsiWmaPeriod}
              timeframeLabel="1h"
            />
          </div>
        )}

        {chartView === 'option' && (
          <OptionStrikeChart
            bars={optionBars}
            strikeLabel={contract.displayName}
            fyersSymbol={activeContractSymbol ?? contract.symbol}
            optionType={activeSide}
            entryPremium={effectiveEntryPremium}
            slPremium={rsiRisk.optionSlValue}
            trailingSlPremium={
              latestOpenTrade ? latestOpenTrade.optionTslValue : rsiRisk.optionSlValue
            }
            target1Premium={rsiRisk.optionTarget1Value}
            target1Label="T1 1:1 (TSL→BE)"
            target2Premium={rsiRisk.optionTarget2Value}
            target2Label="T2 1:2 (TSL 1.5R)"
            targetPremium={rsiRisk.optionTargetValue}
            targetLabel="TARGET 3 (1:3)"
            capitalRequired={Math.round(effectiveEntryPremium * contract.quantity)}
            expiryBadge={`${contract.expiryInfo.expiryLabel} · ${contract.expiryInfo.dteLabel}`}
            strategyMode="rsi_wma"
            showRsiOscillator={true}
            rsiPeriod={config.rsiPeriod}
            rsiWmaPeriod={config.rsiWmaPeriod}
            timeframeLabel="1h"
          />
        )}

        {chartView === 'spot' && (
          <RsiWmaChart
            bars={bars}
            tradeLevels={{
              entryPrice: scan.entrySpot,
              slPrice: scan.spotSl,
              targetPrice: scan.spotTarget,
              side: activeSide,
            }}
            optionSummary={{
              strikeLabel: contract.displayName,
              entryPremium: effectiveEntryPremium,
              slValue: rsiRisk.optionSlValue,
              targetValue: rsiRisk.optionTargetValue,
              capitalRequired: Math.round(effectiveEntryPremium * contract.quantity),
            }}
            rsiPeriod={config.rsiPeriod}
            rsiWmaPeriod={config.rsiWmaPeriod}
            timeframeLabel="1h"
          />
        )}
      </div>

      {/* 3. Today's Entries, Dynamic TSL & Live P&L Status */}
      <TodayTradesPnLCard
        scannerName="RSI(4)/WMA(21)"
        trades={todayTrades}
        armedSetup={{
          status: scan.status,
          direction: activeSide,
          signalTime: scan.signalTime,
          triggerLevel: scan.setupTriggerLevel,
          strikeLabel: contract.displayName,
          optionLtp: liveChainDisplayLtp,
          capitalRequired: contract.capitalRequired,
          optionSl: rsiRisk.optionSlValue,
          optionTarget: rsiRisk.optionTargetValue,
          spotSl: scan.spotSl,
          atmTag,
          optVwap: latestOptVwap,
          optVwapDiff,
          isOptionLiveNearVwap,
          blockedReason:
            blockedByTrend && spotRegime
              ? `${rsiTrendCheck.reason} (${spotRegime.regime.replace(/_/g, ' ')})`
              : undefined,
        }}
        onSyncToJournal={
          onSyncTodayToJournal ? () => onSyncTodayToJournal(todayTrades) : undefined
        }
        onOpenSeparateJournal={onOpenJournal}
      />

      {/* 5. BELOW CHARTS: Oscillator Scanner Card */}
      <section className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            RSI({config.rsiPeriod}) + WMA({config.rsiWmaPeriod}) (1h) Oscillator Scanner
          </h2>
          <p className="text-xs text-slate-500">
            1-hour intraday momentum oscillator scanner tracking NIFTY ATM option swings.
          </p>
        </div>
        <button
          type="button"
          disabled={blockedByTrend}
          onClick={() => {
            if (blockedByTrend) return;
            onLogRsiAlert({
              barClose: scan.entrySpot,
              barTime: scan.signalTime,
              dir: activeSide,
              reason: scan.reason,
              optionEntry: effectiveEntryPremium,
              optionSlValue: rsiRisk.optionSlValue,
              optionTargetValue: rsiRisk.optionTargetValue,
              spotSl: scan.spotSl,
              spotTarget: scan.spotTarget,
              symbol: activeContractSymbol ?? contract.symbol,
              displayName: contract.displayName,
              strike: contract.strike,
              quantity: contract.quantity,
              capitalRequired: Math.round(effectiveEntryPremium * contract.quantity),
            });
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
            blockedByTrend
              ? 'bg-amber-100 text-amber-900 border border-amber-300 cursor-not-allowed'
              : 'text-white bg-slate-900 hover:bg-slate-800 cursor-pointer'
          }`}
        >
          <BellRing className="w-3.5 h-3.5" />
          <span>{blockedByTrend ? 'Entry Blocked (Trend Mismatch)' : 'Log RSI Alert'}</span>
        </button>
      </section>
    </div>
  );
};
