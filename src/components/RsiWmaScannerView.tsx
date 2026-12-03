import React, { useMemo, useState } from 'react';
import { BellRing, RefreshCw } from 'lucide-react';
import { ComputedBar, StrategyConfig, TodayTradeEntry } from '../types/screener';
import {
  buildTodayTradesForScanner,
  calculateRsiWmaOptionRisk,
  computeOptionBars,
  formatFyersOptionSymbol,
  getRsiWmaChecklist,
  scanRsiWmaScanner,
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

interface RsiWmaScannerViewProps {
  bars: ComputedBar[];
  config: StrategyConfig;
  onChangeConfig: (next: StrategyConfig) => void;
  liveChainByWeek: Record<number, Record<number, LiveChainQuote>>;
  liveExpiryByWeek: Record<number, string>;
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
}

export const RsiWmaScannerView: React.FC<RsiWmaScannerViewProps> = ({
  bars,
  config,
  onChangeConfig,
  liveChainByWeek,
  liveExpiryByWeek,
  syncingLive,
  onSyncLiveMarket,
  onLogRsiAlert,
  onSyncTodayToJournal,
  onOpenJournal,
}) => {
  const [chartView, setChartView] = useState<'both' | 'option' | 'spot'>('both');

  const scan = useMemo(() => scanRsiWmaScanner(bars, config), [bars, config]);
  const checklist = useMemo(
    () => getRsiWmaChecklist(scan.latestBar, scan, config),
    [scan, config]
  );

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

  const rsiRisk = useMemo(
    () =>
      calculateRsiWmaOptionRisk({
        optionEntry: contract.estimatedPremium,
        entrySpot: scan.entrySpot,
        candleSlSpot: scan.spotSl,
        optionType: activeSide,
        optionDelta: config.optionDelta,
      }),
    [contract.estimatedPremium, scan.entrySpot, scan.spotSl, activeSide, config.optionDelta]
  );

  const spotOneToOne = Number(
    (activeSide === 'CE'
      ? scan.entrySpot + rsiRisk.spotRiskPts
      : scan.entrySpot - rsiRisk.spotRiskPts
    ).toFixed(1)
  );
  const spotTslAt1R = Number(
    (activeSide === 'CE'
      ? scan.entrySpot + rsiRisk.spotRiskPts * 0.5
      : scan.entrySpot - rsiRisk.spotRiskPts * 0.5
    ).toFixed(1)
  );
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

  const todayTrades = useMemo(
    () =>
      buildTodayTradesForScanner({
        scannerName: 'RSI(4)/WMA(21)',
        bars,
        cfg: config,
        liveChain: liveChainByWeek[config.expiryWeekOffset],
        liveExpiryIso: liveExpiryByWeek[config.expiryWeekOffset],
      }),
    [bars, config, liveChainByWeek, liveExpiryByWeek]
  );

  const latestOpenTrade = useMemo(
    () => [...todayTrades].reverse().find((t) => t.isOpen) ?? null,
    [todayTrades]
  );

  const aboveEma14 = scan.latestBar.close >= scan.latestBar.ema14;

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
      {/* 1. CLEAN ABOVE-CHART TRADE LEVELS CARD (NO OPTION CHAIN, CLEAR SL / TSL / TARGET VALUES) */}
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
                  aboveEma14 ? 'text-emerald-800' : 'text-red-800'
                }`}
              >
                Spot {scan.latestBar.close.toFixed(1)} {aboveEma14 ? '≥' : '<'} EMA(14){' '}
                {scan.latestBar.ema14.toFixed(1)} (
                {aboveEma14 ? 'CE Only · No PE' : 'PE Only · No CE'})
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

          <div className="flex flex-wrap items-center gap-2">
            {/* Compact Aligned Weekly Expiry Switcher */}
            <div className="inline-flex items-center p-0.5 bg-white border border-slate-300 rounded-lg font-mono tabular-nums text-xs">
              <button
                type="button"
                onClick={() => {
                  onChangeConfig({ ...config, expiryWeekOffset: 0 });
                  if (!liveChainByWeek[0]) onSyncLiveMarket(0);
                }}
                className={`px-2.5 py-1.5 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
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
                className={`px-2.5 py-1.5 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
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

        {/* Armed Trigger Alert Strip (1 clear line when awaiting High/Low break) */}
        {scan.status === 'ARMED' && scan.setupTriggerLevel !== null && (
          <div className="px-3.5 py-2 bg-blue-600 text-white rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">
                ARMED CANDLE ({scan.signalTime}) · Enter {contract.displayName} when
                Spot breaks {activeSide === 'CE' ? 'HIGH >' : 'LOW <'}{' '}
                {scan.setupTriggerLevel.toFixed(1)}
              </span>
              <CopyStrikeButton copyText={contract.displayName} />
            </div>
            <span>
              SL ₹{rsiRisk.optionSlValue.toFixed(2)} · 1:2 Tgt ₹
              {rsiRisk.optionTargetValue.toFixed(2)}
            </span>
          </div>
        )}

        {/* Clear Numeric SL / TSL / Target Value Grid */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
          <div className="bg-white border border-slate-200 rounded-lg p-3">
            <p className="text-[11px] font-medium text-slate-500">
              Entry Value &amp; Cap (Lot {config.lotSize})
            </p>
            <p className="text-lg font-extrabold font-mono tabular-nums text-blue-700 mt-0.5">
              ₹{contract.estimatedPremium.toFixed(2)}
            </p>
            <p className="text-[11px] font-mono text-slate-600">
              Spot {scan.entrySpot.toFixed(1)} · Cap ₹
              {contract.capitalRequired.toLocaleString('en-IN')}
            </p>
          </div>

          <div className="bg-white border border-red-200 rounded-lg p-3">
            <p className="text-[11px] font-semibold text-red-700">
              Initial SL (Candle {activeSide === 'CE' ? 'Low' : 'High'})
            </p>
            <p className="text-lg font-extrabold font-mono tabular-nums text-red-700 mt-0.5">
              ₹{rsiRisk.optionSlValue.toFixed(2)}
            </p>
            <p className="text-[11px] font-mono text-slate-600">
              Spot SL {scan.spotSl.toFixed(1)} (-₹
              {Math.round(rsiRisk.optionRiskPts * contract.quantity).toLocaleString(
                'en-IN'
              )}
              )
            </p>
          </div>

          <div className="bg-white border border-amber-200 rounded-lg p-3">
            <p className="text-[11px] font-semibold text-amber-800">
              1:1 Cross → TSL (50% of 1:1)
            </p>
            <p className="text-lg font-extrabold font-mono tabular-nums text-amber-700 mt-0.5">
              ₹{rsiRisk.optionTslAt1R.toFixed(2)}
            </p>
            <p className="text-[11px] font-mono text-slate-600">
              At 1:1 (₹{rsiRisk.optionOneToOneValue.toFixed(1)} / {spotOneToOne}) →
              Spot {spotTslAt1R}
            </p>
          </div>

          <div className="bg-white border border-amber-300 rounded-lg p-3">
            <p className="text-[11px] font-semibold text-amber-900">
              1:2 Reached → TSL (1:1.5)
            </p>
            <p className="text-lg font-extrabold font-mono tabular-nums text-amber-800 mt-0.5">
              ₹{rsiRisk.optionTslAt2R.toFixed(2)}
            </p>
            <p className="text-[11px] font-mono text-slate-600">
              Spot {spotTslAt2R} · Locks +₹
              {Math.round(
                rsiRisk.optionRiskPts * 1.5 * contract.quantity
              ).toLocaleString('en-IN')}
            </p>
          </div>

          <div className="bg-white border border-emerald-200 rounded-lg p-3 col-span-2 md:col-span-1">
            <p className="text-[11px] font-semibold text-emerald-700">
              Target (1:2 R:R)
            </p>
            <p className="text-lg font-extrabold font-mono tabular-nums text-emerald-700 mt-0.5">
              ₹{rsiRisk.optionTargetValue.toFixed(2)}
            </p>
            <p className="text-[11px] font-mono text-slate-600">
              Spot {scan.spotTarget.toFixed(1)} (+₹
              {Math.round(rsiRisk.optionRewardPts * contract.quantity).toLocaleString(
                'en-IN'
              )}
              )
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
            Spot {scan.latestBar.close.toFixed(1)} · EMA(14){' '}
            {scan.latestBar.ema14.toFixed(1)} · RSI({config.rsiPeriod}){' '}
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
                entryPremium: contract.estimatedPremium,
                slValue: rsiRisk.optionSlValue,
                targetValue: rsiRisk.optionTargetValue,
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
              slPremium={rsiRisk.optionSlValue}
              trailingSlPremium={
                latestOpenTrade ? latestOpenTrade.optionTslValue : rsiRisk.optionSlValue
              }
              targetPremium={rsiRisk.optionTargetValue}
              capitalRequired={contract.capitalRequired}
              expiryBadge={`${contract.expiryInfo.expiryLabel} · ${contract.expiryInfo.dteLabel}`}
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
            slPremium={rsiRisk.optionSlValue}
            trailingSlPremium={
              latestOpenTrade ? latestOpenTrade.optionTslValue : rsiRisk.optionSlValue
            }
            targetPremium={rsiRisk.optionTargetValue}
            capitalRequired={contract.capitalRequired}
            expiryBadge={`${contract.expiryInfo.expiryLabel} · ${contract.expiryInfo.dteLabel}`}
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
              slValue: rsiRisk.optionSlValue,
              targetValue: rsiRisk.optionTargetValue,
              capitalRequired: contract.capitalRequired,
            }}
            rsiPeriod={config.rsiPeriod}
            rsiWmaPeriod={config.rsiWmaPeriod}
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
          optionLtp: contract.estimatedPremium,
          capitalRequired: contract.capitalRequired,
          optionSl: rsiRisk.optionSlValue,
          optionTarget: rsiRisk.optionTargetValue,
          spotSl: scan.spotSl,
        }}
        onSyncToJournal={
          onSyncTodayToJournal ? () => onSyncTodayToJournal(todayTrades) : undefined
        }
        onOpenSeparateJournal={onOpenJournal}
      />

      {/* 4. BELOW CHARTS: Trading Day Timeline & Rule Checklist */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              RSI({config.rsiPeriod}) / WMA({config.rsiWmaPeriod}) + EMA(14) Day Timeline (
              {scan.dayPrefix})
            </h2>
            <p className="text-xs text-slate-500">
              CE only ≥ EMA(14) · PE only ≤ EMA(14) · Trail 50% of 1:1 on 1:1 cross · Trail
              1:1.5 on 1:2 reach
            </p>
          </div>

          <div className="max-h-[260px] overflow-y-auto divide-y divide-slate-100 text-xs">
            {scan.dayBars
              .slice()
              .reverse()
              .map((b) => {
                const isTrig = b.rsiBullTrigger || b.rsiBearTrigger;
                const ceAllowed = b.close >= b.ema14;
                const peAllowed = b.close <= b.ema14;
                const isArmed =
                  !isTrig && ((b.rsiCrossUp && ceAllowed) || (b.rsiCrossDown && peAllowed));
                const isBlocked =
                  !isTrig && ((b.rsiCrossUp && !ceAllowed) || (b.rsiCrossDown && !peAllowed));

                return (
                  <div
                    key={b.time}
                    className={`px-4 py-2 flex items-center justify-between gap-3 ${
                      isTrig
                        ? 'bg-blue-50/70'
                        : isArmed
                          ? 'bg-amber-50/50'
                          : isBlocked
                            ? 'bg-slate-50'
                            : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
                        <span className="font-semibold text-slate-900">{b.time}</span>
                        <span className="text-slate-700">Spot {b.close.toFixed(1)}</span>
                        <span className="text-orange-600 font-semibold">
                          EMA14 {b.ema14.toFixed(1)}
                        </span>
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
                              : isBlocked
                                ? 'text-amber-700'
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
                            : isBlocked
                              ? 'EMA14 SKIP'
                              : 'WAIT'}
                    </span>
                  </div>
                );
              })}
          </div>
        </section>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                RSI({config.rsiPeriod}) + WMA({config.rsiWmaPeriod}) + EMA(14) Rules
              </h2>
              <p className="text-xs text-slate-500">
                EMA(14) trend filter · Candle L/H SL · 1:1 → TSL 50% · 1:2 → TSL 1:1.5
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onLogRsiAlert({
                  barClose: scan.entrySpot,
                  barTime: scan.signalTime,
                  dir: activeSide,
                  reason: scan.reason,
                  optionEntry: contract.estimatedPremium,
                  optionSlValue: rsiRisk.optionSlValue,
                  optionTargetValue: rsiRisk.optionTargetValue,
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
              <span>Log RSI Alert</span>
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {checklist.map((item) => {
              const stateLabel = item.bullish
                ? 'BULL / CE'
                : item.bearish
                  ? 'BEAR / PE'
                  : 'NEUTRAL';
              const stateColor = item.bullish
                ? 'text-emerald-700'
                : item.bearish
                  ? 'text-red-700'
                  : 'text-slate-500';

              return (
                <div
                  key={item.label}
                  className="px-4 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-900 truncate">
                      {item.label}
                    </p>
                    <p className="text-xs font-mono tabular-nums text-slate-500 truncate">
                      {item.valueText}
                    </p>
                  </div>
                  <span className={`text-xs font-mono font-semibold shrink-0 ${stateColor}`}>
                    {stateLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
