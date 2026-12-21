import React, { useMemo, useState } from 'react';
import { BellRing, Clock, RefreshCw } from 'lucide-react';
import { Candle, ComputedBar, StrategyConfig, TodayTradeEntry } from '../types/screener';
import {
  buildTodayTradesForScanner,
  calcCapitalPct,
  calculateRsiWmaOptionRisk,
  computeOptionBars,
  formatFyersOptionSymbol,
  formatSignedPct,
  scanBtstScanner,
} from '../utils/screenerEngine';
import { CopyStrikeButton } from './CopyStrikeButton';
import { OptionStrikeChart } from './OptionStrikeChart';
import { RsiWmaChart } from './RsiWmaChart';
import { TodayTradesPnLCard } from './TodayTradesPnLCard';

interface LiveChainQuote {
  ceLtp: number | null;
  peLtp: number | null;
  ceSymbol: string | null;
  peSymbol: string | null;
}

interface BtstScannerViewProps {
  bars: ComputedBar[];
  config: StrategyConfig;
  onChangeConfig: (next: StrategyConfig) => void;
  liveChainByWeek: Record<number, Record<number, LiveChainQuote>>;
  liveExpiryByWeek: Record<number, string>;
  liveOptionCandlesBySymbol?: Record<string, Candle[]>;
  liveFeedActive: boolean;
  syncingLive: boolean;
  onSyncLiveMarket: (weekOffsetOverride?: number) => void;
  onLogBtstAlert: (params: {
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
}

export const BtstScannerView: React.FC<BtstScannerViewProps> = ({
  bars,
  config,
  onChangeConfig,
  liveChainByWeek,
  liveExpiryByWeek,
  liveOptionCandlesBySymbol,
  syncingLive,
  onSyncLiveMarket,
  onLogBtstAlert,
  onSyncTodayToJournal,
  onOpenJournal,
}) => {
  const [chartView, setChartView] = useState<'both' | 'option' | 'spot'>('both');

  const scan = useMemo(() => scanBtstScanner(bars, config), [bars, config]);

  const btstOffset = 0; // ATM strike (CE = ATM, PE = ATM)
  const activeSide: 'CE' | 'PE' = scan.direction;
  const signalAtm = Math.round(scan.entrySpot / config.strikeStep) * config.strikeStep;
  const targetStrike = signalAtm;

  const currQuote = liveChainByWeek[0]?.[targetStrike];
  const nextQuote = liveChainByWeek[1]?.[targetStrike];
  const currLiveLtp =
    activeSide === 'CE' ? currQuote?.ceLtp ?? null : currQuote?.peLtp ?? null;
  const nextLiveLtp =
    activeSide === 'CE' ? nextQuote?.ceLtp ?? null : nextQuote?.peLtp ?? null;
  const liveMatchedLtp = config.expiryWeekOffset === 0 ? currLiveLtp : nextLiveLtp;
  const activeQuote = config.expiryWeekOffset === 0 ? currQuote : nextQuote;
  const activeContractSymbol =
    activeSide === 'CE' ? activeQuote?.ceSymbol ?? null : activeQuote?.peSymbol ?? null;
  const realOptionCandles = activeContractSymbol
    ? liveOptionCandlesBySymbol?.[activeContractSymbol]
    : undefined;

  const contract = useMemo(
    () =>
      formatFyersOptionSymbol(
        scan.entrySpot,
        activeSide,
        config.strikeStep,
        btstOffset,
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
        btstOffset,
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
        btstOffset,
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

  const btstRisk = useMemo(
    () =>
      calculateRsiWmaOptionRisk({
        optionEntry: contract.estimatedPremium,
        entrySpot: scan.entrySpot,
        candleSlSpot: scan.spotSl,
        optionType: activeSide,
        optionDelta: config.optionDelta,
        mode: 'btst',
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

  const todayTrades = useMemo(
    () =>
      buildTodayTradesForScanner({
        scannerName: 'BTST (3:15 PM)',
        bars,
        cfg: config,
        liveChain: liveChainByWeek[config.expiryWeekOffset],
        liveExpiryIso: liveExpiryByWeek[config.expiryWeekOffset],
        realOptionCandlesBySymbol: liveOptionCandlesBySymbol,
      }),
    [bars, config, liveChainByWeek, liveExpiryByWeek, liveOptionCandlesBySymbol]
  );

  const latestOpenTrade = useMemo(
    () => [...todayTrades].reverse().find((t) => t.isOpen) ?? null,
    [todayTrades]
  );

  const closingWindowBars = useMemo(() => {
    return bars
      .filter((b) => {
        const parts = b.time.trim().split(/\s+/);
        const hhmm = parts[parts.length - 1] ?? '';
        return hhmm >= '15:10' && hhmm <= '15:30';
      })
      .slice(-24)
      .reverse();
  }, [bars]);

  const spotOneToOne = Number(
    (activeSide === 'CE'
      ? scan.entrySpot + btstRisk.spotRiskPts
      : scan.entrySpot - btstRisk.spotRiskPts
    ).toFixed(1)
  );
  const spotTslAt1R = Number(
    (activeSide === 'CE'
      ? scan.entrySpot + btstRisk.spotRiskPts * 0.5
      : scan.entrySpot - btstRisk.spotRiskPts * 0.5
    ).toFixed(1)
  );
  const spotTslAt2R = Number(
    (activeSide === 'CE'
      ? scan.entrySpot + btstRisk.spotRiskPts * 1.5
      : scan.entrySpot - btstRisk.spotRiskPts * 1.5
    ).toFixed(1)
  );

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
        Option (ATM: {contract.strike} {activeSide})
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
      {/* 1. BTST (3:15 PM) Entry & ATM Trade Levels Card */}
      <section
        className={`rounded-xl border p-4 space-y-3 ${
          scan.status === 'TRIGGERED'
            ? activeSide === 'CE'
              ? 'bg-emerald-50/60 border-emerald-300'
              : 'bg-red-50/60 border-red-300'
            : 'bg-amber-50/40 border-amber-200'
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
                  ? `BTST BUY ATM ${activeSide}`
                  : scan.status === 'ARMED'
                    ? `PRE-ARMED ATM ${activeSide}`
                    : 'WAIT'}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold bg-amber-100 text-amber-900 border border-amber-300">
                <Clock className="w-3 h-3" />
                {scan.windowLabel}
              </span>
              <span className="font-semibold text-slate-800">{scan.signalTime}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">
                ATM ({contract.displayName}) · {contract.expiryInfo.expiryLabel} (
                {contract.expiryInfo.dteLabel})
              </h2>
              <CopyStrikeButton
                copyText={contract.displayName}
                label={`Copy ${contract.displayName}`}
                variant="dark"
                size="sm"
              />
            </div>
            <p className="text-xs text-slate-600">{scan.reason}</p>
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

        {/* Armed / Triggered RSI Alert Strip for 3:20 PM (5m) BTST Window */}
        {scan.status === 'TRIGGERED' && (
          <div
            className={`px-3.5 py-2.5 text-white rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums ${
              activeSide === 'CE' ? 'bg-emerald-700' : 'bg-red-700'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <BellRing className="w-4 h-4 shrink-0 animate-pulse" />
              <span className="font-bold">
                BTST 3:20 PM (5m) ALERT FORMED ({scan.signalTime}) · RSI({config.rsiPeriod}){' '}
                {scan.latestBar.rsi4.toFixed(1)} {activeSide === 'CE' ? '> 70' : '< 30'} → BUY ATM{' '}
                {contract.displayName} (No H/L wait)
              </span>
              <CopyStrikeButton copyText={contract.displayName} />
            </div>
            <span>
              SL ₹{btstRisk.optionSlValue.toFixed(2)} ({formatSignedPct(calcCapitalPct(-btstRisk.optionRiskPts, contract.estimatedPremium))}) · 1:2 Tgt ₹
              {btstRisk.optionTargetValue.toFixed(2)} ({formatSignedPct(calcCapitalPct(btstRisk.optionRewardPts, contract.estimatedPremium))})
            </span>
          </div>
        )}

        {scan.status === 'ARMED' && scan.setupTriggerLevel !== null && (
          <div className="px-3.5 py-2.5 bg-amber-600 text-white rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
            <div className="flex flex-wrap items-center gap-2">
              <BellRing className="w-4 h-4 shrink-0 animate-pulse" />
              <span className="font-bold">
                3:20 PM (5m) BTST PRE-ALERT ({scan.signalTime}) · RSI({config.rsiPeriod}){' '}
                {scan.latestBar.rsi4.toFixed(1)} {activeSide === 'CE' ? '> 70' : '< 30'} → ATM{' '}
                {contract.displayName} ready after 3:20 PM
              </span>
              <CopyStrikeButton copyText={contract.displayName} />
            </div>
            <span>
              SL ₹{btstRisk.optionSlValue.toFixed(2)} ({formatSignedPct(calcCapitalPct(-btstRisk.optionRiskPts, contract.estimatedPremium))}) · 1:2 Tgt ₹
              {btstRisk.optionTargetValue.toFixed(2)} ({formatSignedPct(calcCapitalPct(btstRisk.optionRewardPts, contract.estimatedPremium))})
            </span>
          </div>
        )}

        {/* Numeric Trade Levels Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          <div className="bg-white border border-slate-200 rounded-lg p-2.5 sm:p-3">
            <p className="text-[11px] font-medium text-slate-500">
              ATM Entry &amp; Cap (Lot {config.lotSize})
            </p>
            <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-blue-700 mt-0.5">
              ₹{contract.estimatedPremium.toFixed(2)}
            </p>
            <p className="text-[11px] font-mono text-slate-600">
              Spot {scan.entrySpot.toFixed(1)} · Cap ₹
              {contract.capitalRequired.toLocaleString('en-IN')}
            </p>
          </div>

          <div className="bg-white border border-red-200 rounded-lg p-2.5 sm:p-3">
            <p className="text-[11px] font-semibold text-red-700">
              BTST SL (Candle {activeSide === 'CE' ? 'Low' : 'High'})
            </p>
            <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-red-700 mt-0.5">
              ₹{btstRisk.optionSlValue.toFixed(2)}{' '}
              <span className="text-xs font-bold">
                ({formatSignedPct(calcCapitalPct(-btstRisk.optionRiskPts, contract.estimatedPremium))})
              </span>
            </p>
            <p className="text-[11px] font-mono text-slate-600">
              Spot SL {scan.spotSl.toFixed(1)} (-₹
              {Math.round(btstRisk.optionRiskPts * contract.quantity).toLocaleString(
                'en-IN'
              )}
              )
            </p>
          </div>

          <div className="bg-white border border-amber-200 rounded-lg p-2.5 sm:p-3">
            <p className="text-[11px] font-semibold text-amber-800">
              1:1 Cross → TSL (0.5R)
            </p>
            <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-amber-700 mt-0.5">
              ₹{btstRisk.optionTslAt1R.toFixed(2)}{' '}
              <span className="text-xs font-bold">
                ({formatSignedPct(calcCapitalPct(btstRisk.optionRiskPts * 0.5, contract.estimatedPremium))})
              </span>
            </p>
            <p className="text-[11px] font-mono text-slate-600">
              At 1:1 ₹{btstRisk.optionOneToOneValue.toFixed(1)} ({formatSignedPct(calcCapitalPct(btstRisk.optionRiskPts, contract.estimatedPremium))}) · {spotTslAt1R}
            </p>
          </div>

          <div className="bg-white border border-amber-300 rounded-lg p-2.5 sm:p-3">
            <p className="text-[11px] font-semibold text-amber-900">
              1:2 Reached → TSL (1.5R)
            </p>
            <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-amber-800 mt-0.5">
              ₹{btstRisk.optionTslAt2R.toFixed(2)}{' '}
              <span className="text-xs font-bold">
                ({formatSignedPct(calcCapitalPct(btstRisk.optionRiskPts * 1.5, contract.estimatedPremium))})
              </span>
            </p>
            <p className="text-[11px] font-mono text-slate-600">
              Spot {spotTslAt2R} · Locks +₹
              {Math.round(
                btstRisk.optionRiskPts * 1.5 * contract.quantity
              ).toLocaleString('en-IN')}
            </p>
          </div>

          <div className="bg-white border border-emerald-200 rounded-lg p-2.5 sm:p-3 col-span-2 sm:col-span-2 lg:col-span-1">
            <p className="text-[11px] font-semibold text-emerald-700">
              Target (1:2 R:R / Morning)
            </p>
            <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-emerald-700 mt-0.5">
              ₹{btstRisk.optionTargetValue.toFixed(2)}{' '}
              <span className="text-xs font-bold">
                ({formatSignedPct(calcCapitalPct(btstRisk.optionRewardPts, contract.estimatedPremium))})
              </span>
            </p>
            <p className="text-[11px] font-mono text-slate-600">
              Spot {scan.spotTarget.toFixed(1)} (+₹
              {Math.round(btstRisk.optionRewardPts * contract.quantity).toLocaleString(
                'en-IN'
              )}
              )
            </p>
          </div>
        </div>
      </section>

      {/* 2. Spot & ATM Option Charts */}
      <div className="space-y-3">
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-slate-900">Chart View:</span>
            {chartSwitcher}
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-600">
            BTST 3:20 PM (5m) · ATM ({contract.displayName}) · RSI({config.rsiPeriod}){' '}
            {scan.latestBar.rsi4.toFixed(1)} (&gt;70 CE / &lt;30 PE)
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
                entryPremium: contract.estimatedPremium,
                slValue: btstRisk.optionSlValue,
                targetValue: btstRisk.optionTargetValue,
                capitalRequired: contract.capitalRequired,
              }}
              rsiPeriod={config.rsiPeriod}
              rsiWmaPeriod={config.rsiWmaPeriod}
            />
            <OptionStrikeChart
              bars={optionBars}
              strikeLabel={contract.displayName}
              fyersSymbol={contract.symbol}
              optionType={activeSide}
              entryPremium={contract.estimatedPremium}
              slPremium={btstRisk.optionSlValue}
              trailingSlPremium={
                latestOpenTrade ? latestOpenTrade.optionTslValue : btstRisk.optionSlValue
              }
              targetPremium={btstRisk.optionTargetValue}
              capitalRequired={contract.capitalRequired}
              expiryBadge={`${contract.expiryInfo.expiryLabel} · ATM BTST`}
              strategyMode="rsi_wma"
              showRsiOscillator={true}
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
            slPremium={btstRisk.optionSlValue}
            trailingSlPremium={
              latestOpenTrade ? latestOpenTrade.optionTslValue : btstRisk.optionSlValue
            }
            targetPremium={btstRisk.optionTargetValue}
            capitalRequired={contract.capitalRequired}
            expiryBadge={`${contract.expiryInfo.expiryLabel} · ATM BTST`}
            strategyMode="rsi_wma"
            showRsiOscillator={true}
            rsiPeriod={config.rsiPeriod}
            rsiWmaPeriod={config.rsiWmaPeriod}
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
              entryPremium: contract.estimatedPremium,
              slValue: btstRisk.optionSlValue,
              targetValue: btstRisk.optionTargetValue,
              capitalRequired: contract.capitalRequired,
            }}
            rsiPeriod={config.rsiPeriod}
            rsiWmaPeriod={config.rsiWmaPeriod}
          />
        )}
      </div>

      {/* 3. Today's BTST Entries & P&L Status */}
      <TodayTradesPnLCard
        scannerName="BTST (3:15 PM)"
        trades={todayTrades}
        armedSetup={{
          status: scan.status,
          direction: activeSide,
          signalTime: scan.signalTime,
          triggerLevel: scan.setupTriggerLevel,
          strikeLabel: contract.displayName,
          optionLtp: contract.estimatedPremium,
          capitalRequired: contract.capitalRequired,
          optionSl: btstRisk.optionSlValue,
          optionTarget: btstRisk.optionTargetValue,
          spotSl: scan.spotSl,
        }}
        onSyncToJournal={
          onSyncTodayToJournal ? () => onSyncTodayToJournal(todayTrades) : undefined
        }
        onOpenSeparateJournal={onOpenJournal}
      />

      {/* 4. Recent 3:20 PM (5m) Closing Window Setups & BTST Rules */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Recent 3:20 PM (5m) BTST Window Candles (15:10 – 15:30 IST)
            </h2>
            <p className="text-xs text-slate-500">
              5-minute closing window (15:15 pre-arm · 15:20 – 15:30 IST trigger) &amp; RSI readings.
            </p>
          </div>

          <div className="max-h-[260px] overflow-y-auto divide-y divide-slate-100 text-xs">
            {closingWindowBars.length === 0 ? (
              <div className="p-6 text-center text-slate-500">
                No 15:10–15:30 closing-window 5m bars loaded yet.
              </div>
            ) : (
              closingWindowBars.map((b) => {
                const isBull = b.rsi4 > 70;
                const isBear = b.rsi4 < 30;
                return (
                  <div
                    key={b.time}
                    className={`px-4 py-2 flex items-center justify-between gap-3 ${
                      isBull
                        ? 'bg-emerald-50/70'
                        : isBear
                          ? 'bg-red-50/70'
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
                      <p className="text-slate-600 truncate mt-0.5">
                        {isBull
                          ? `RSI(${config.rsiPeriod}) = ${b.rsi4.toFixed(1)} (> 70) → Alert & Place ATM CE (No H/L wait)`
                          : isBear
                            ? `RSI(${config.rsiPeriod}) = ${b.rsi4.toFixed(1)} (< 30) → Alert & Place ATM PE (No H/L wait)`
                            : `RSI(${config.rsiPeriod}) ${b.rsi4.toFixed(1)} is between 30–70 (No 3:20 PM 5m BTST alert)`}
                      </p>
                    </div>
                    <span
                      className={`font-mono font-bold shrink-0 ${
                        isBull
                          ? 'text-emerald-700'
                          : isBear
                            ? 'text-red-700'
                            : 'text-slate-400'
                      }`}
                    >
                      {isBull ? 'RSI > 70 · ATM CE' : isBear ? 'RSI < 30 · ATM PE' : 'NO ALERT'}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 self-start">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              BTST (3:20 PM · 5m) ATM Scanner
            </h2>
            <p className="text-xs text-slate-500">
              5m closing-window overnight momentum scanner after 3:20 PM IST for NIFTY ATM options.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onLogBtstAlert({
                barClose: scan.entrySpot,
                barTime: scan.signalTime,
                dir: activeSide,
                reason: scan.reason,
                optionEntry: contract.estimatedPremium,
                optionSlValue: btstRisk.optionSlValue,
                optionTargetValue: btstRisk.optionTargetValue,
                spotSl: scan.spotSl,
                spotTarget: scan.spotTarget,
                symbol: contract.symbol,
                displayName: contract.displayName,
                strike: contract.strike,
                quantity: contract.quantity,
                capitalRequired: contract.capitalRequired,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <BellRing className="w-3.5 h-3.5" />
            <span>Log BTST Alert</span>
          </button>
        </div>
      </div>
    </div>
  );
};
