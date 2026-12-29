import React, { useEffect, useMemo, useState } from 'react';
import { OptionBar } from '../types/screener';
import { CopyStrikeButton } from './CopyStrikeButton';

interface OptionStrikeChartProps {
  bars: OptionBar[];
  strikeLabel: string;
  fyersSymbol: string;
  optionType: 'CE' | 'PE';
  entryPremium: number;
  slPremium: number;
  trailingSlPremium?: number;
  targetPremium: number;
  capitalRequired: number;
  expiryBadge?: string;
  headerActions?: React.ReactNode;
  strategyMode?: 'ema_st' | 'keltner' | 'rsi_wma';
  showRsiOscillator?: boolean;
  rsiPeriod?: number;
  rsiWmaPeriod?: number;
  slLabel?: string;
  target1Premium?: number;
  target1Label?: string;
  target2Premium?: number;
  target2Label?: string;
  targetLabel?: string;
  timeframeLabel?: string;
}

export const OptionStrikeChart: React.FC<OptionStrikeChartProps> = ({
  bars,
  strikeLabel,
  fyersSymbol,
  optionType,
  entryPremium,
  slPremium,
  trailingSlPremium,
  targetPremium,
  capitalRequired,
  expiryBadge,
  headerActions,
  strategyMode = 'ema_st',
  showRsiOscillator,
  rsiPeriod = 4,
  rsiWmaPeriod = 21,
  slLabel,
  target1Premium,
  target1Label,
  target2Premium,
  target2Label,
  targetLabel,
  timeframeLabel = '15m',
}) => {
  const defaultRsi = showRsiOscillator ?? strategyMode === 'rsi_wma';
  const [rsiVisible, setRsiVisible] = useState<boolean>(defaultRsi);
  const isVwapAllowed = strategyMode === 'rsi_wma';
  const [vwapVisible, setVwapVisible] = useState<boolean>(true);
  const showVwap = isVwapAllowed && vwapVisible;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    if (showRsiOscillator !== undefined) {
      setRsiVisible(showRsiOscillator);
    }
  }, [showRsiOscillator]);

  const visibleBars = useMemo(() => bars.slice(-45), [bars]);

  const width = 920;
  const height = rsiVisible ? 520 : 430;
  const padLeft = 16;
  const padRight = 98;
  const padTop = 28;
  const priceBot = rsiVisible ? 305 : height - 38;
  const rsiTop = 334;
  const padBottom = rsiVisible ? 34 : 38;

  const hasRaisedTsl =
    trailingSlPremium !== undefined && trailingSlPremium > slPremium + 0.5;

  const resolvedSlTag =
    slLabel ??
    (strategyMode === 'rsi_wma'
      ? 'CANDLE SL'
      : strategyMode === 'keltner'
        ? 'KC MID SL'
        : 'SL -20p');

  const resolvedTargetTag =
    targetLabel ??
    (strategyMode === 'ema_st' ? 'TARGET 2 +80p' : 'TARGET 1:2');

  const { minPrice, maxPrice, yScale, rsiScale, xScale, candleWidth } = useMemo(() => {
    let min = Math.min(slPremium, entryPremium, targetPremium);
    let max = Math.max(slPremium, entryPremium, targetPremium);
    if (target1Premium !== undefined) {
      min = Math.min(min, target1Premium);
      max = Math.max(max, target1Premium);
    }
    if (target2Premium !== undefined) {
      min = Math.min(min, target2Premium);
      max = Math.max(max, target2Premium);
    }
    if (trailingSlPremium !== undefined) {
      min = Math.min(min, trailingSlPremium);
      max = Math.max(max, trailingSlPremium);
    }
    for (const b of visibleBars) {
      min = Math.min(min, b.low);
      max = Math.max(max, b.high);
      if (showVwap && typeof b.vwap === 'number' && Number.isFinite(b.vwap)) {
        min = Math.min(min, b.vwap - 2);
        max = Math.max(max, b.vwap + 2);
      }
    }
    const span = Math.max(20, max - min);
    const lo = Math.max(1, min - span * 0.08);
    const hi = max + span * 0.08;
    const plotW = width - padLeft - padRight;
    const priceH = priceBot - padTop;
    const rsiH = height - padBottom - rsiTop;

    return {
      minPrice: lo,
      maxPrice: hi,
      yScale: (p: number) => padTop + ((hi - p) / (hi - lo)) * priceH,
      rsiScale: (r: number) =>
        rsiTop + ((100 - Math.min(100, Math.max(0, r))) / 100) * rsiH,
      xScale: (i: number) =>
        padLeft + ((i + 0.5) / Math.max(1, visibleBars.length)) * plotW,
      candleWidth: Math.max(
        5,
        Math.min(12.5, (plotW / Math.max(1, visibleBars.length)) * 0.64)
      ),
    };
  }, [
    visibleBars,
    slPremium,
    trailingSlPremium,
    target1Premium,
    target2Premium,
    entryPremium,
    targetPremium,
    priceBot,
    height,
    padBottom,
    showVwap,
  ]);

  const { vwapSegments, vwapBandPaths } = useMemo(() => {
    const segs: string[] = [];
    const bands: string[] = [];
    let currentPts: Array<{ x: number; v: number }> = [];

    const flush = () => {
      if (currentPts.length === 0) return;
      segs.push(
        currentPts
          .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${yScale(p.v).toFixed(1)}`)
          .join(' ')
      );
      if (currentPts.length >= 2) {
        const upper = currentPts
          .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${yScale(p.v + 2).toFixed(1)}`)
          .join(' ');
        const lower = [...currentPts]
          .reverse()
          .map((p) => `L ${p.x.toFixed(1)} ${yScale(Math.max(0.5, p.v - 2)).toFixed(1)}`)
          .join(' ');
        bands.push(`${upper} ${lower} Z`);
      } else {
        const p = currentPts[0];
        const halfW = Math.max(4, candleWidth * 0.6);
        const yTop = yScale(p.v + 2).toFixed(1);
        const yBot = yScale(Math.max(0.5, p.v - 2)).toFixed(1);
        bands.push(
          `M ${(p.x - halfW).toFixed(1)} ${yTop} L ${(p.x + halfW).toFixed(1)} ${yTop} L ${(p.x + halfW).toFixed(1)} ${yBot} L ${(p.x - halfW).toFixed(1)} ${yBot} Z`
        );
      }
      currentPts = [];
    };

    visibleBars.forEach((b, i) => {
      const val = b.vwap;
      if (typeof val !== 'number' || !Number.isFinite(val)) {
        flush();
        return;
      }
      if (i > 0 && b.isDayFirstCandle) {
        flush();
      }
      currentPts.push({ x: xScale(i), v: val });
    });
    flush();

    return { vwapSegments: segs, vwapBandPaths: bands };
  }, [visibleBars, xScale, yScale, candleWidth]);

  const makeRsiPath = (getter: (b: OptionBar) => number) =>
    visibleBars
      .map(
        (b, i) =>
          `${i === 0 ? 'M' : 'L'} ${xScale(i).toFixed(1)} ${rsiScale(getter(b)).toFixed(1)}`
      )
      .join(' ');

  const priceTicks = useMemo(() => {
    const count = rsiVisible ? 6 : 8;
    const step = (maxPrice - minPrice) / (count - 1);
    return Array.from({ length: count }, (_, i) => minPrice + i * step);
  }, [minPrice, maxPrice, rsiVisible]);

  const activeBar =
    hoverIdx !== null && visibleBars[hoverIdx]
      ? visibleBars[hoverIdx]
      : visibleBars[visibleBars.length - 1];

  const latestBar = visibleBars[visibleBars.length - 1];

  const latestOptRsiState = useMemo(() => {
    if (!latestBar) return null;
    if (latestBar.optRsiBullTrigger) {
      return {
        label: `OPT RSI BUY · Broke High ₹${latestBar.optRsiSetupHigh?.toFixed(1) ?? latestBar.open.toFixed(1)}`,
        sl: latestBar.optRsiSlLevel,
        tone: 'text-emerald-700',
      };
    }
    if (latestBar.optRsiSetupHigh !== null && latestBar.optRsiSlLevel !== null) {
      return {
        label: `OPT ARMED · Break High > ₹${latestBar.optRsiSetupHigh.toFixed(1)}`,
        sl: latestBar.optRsiSlLevel,
        tone: 'text-blue-700',
      };
    }
    return {
      label:
        latestBar.rsi4 >= latestBar.rsiWma21
          ? `Opt RSI(${rsiPeriod}) > WMA(${rsiWmaPeriod}) · Bullish Momentum`
          : `Opt RSI(${rsiPeriod}) < WMA(${rsiWmaPeriod}) · Awaiting Cross Above`,
      sl: null,
      tone: latestBar.rsi4 >= latestBar.rsiWma21 ? 'text-violet-700' : 'text-slate-500',
    };
  }, [latestBar, rsiPeriod, rsiWmaPeriod]);

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
        <div className="flex flex-wrap items-center gap-4">
          {headerActions}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                {strikeLabel} ({timeframeLabel} Option Chart{expiryBadge ? ` · ${expiryBadge}` : ''})
              </h3>
              <CopyStrikeButton copyText={strikeLabel} />
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-xs text-slate-600 mt-0.5">
              <span className="font-semibold text-slate-900">{activeBar?.time}</span>
              <span>O ₹{activeBar?.open.toFixed(1)}</span>
              <span>H ₹{activeBar?.high.toFixed(1)}</span>
              <span>L ₹{activeBar?.low.toFixed(1)}</span>
              <span className="font-semibold text-slate-900">C ₹{activeBar?.close.toFixed(1)}</span>
              {showVwap && typeof activeBar?.vwap === 'number' && Number.isFinite(activeBar.vwap) && (
                <span className="inline-flex items-center gap-1.5 text-fuchsia-700 font-bold">
                  <span className="inline-block w-3.5 h-0.5 bg-fuchsia-600 rounded-full" />
                  VWAP ₹{activeBar.vwap.toFixed(1)} (±₹2 zone)
                </span>
              )}
              {rsiVisible && activeBar && (
                <>
                  <span className="text-violet-700 font-bold">
                    RSI({rsiPeriod}) {activeBar.rsi4.toFixed(2)}
                  </span>
                  <span className="text-emerald-700 font-bold">
                    WMA({rsiWmaPeriod}) {activeBar.rsiWma21.toFixed(2)}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isVwapAllowed && (
            <button
              type="button"
              onClick={() => setVwapVisible((v) => !v)}
              className={`px-2.5 py-1 text-[11px] font-mono font-bold rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                vwapVisible
                  ? 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-300'
                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
              }`}
            >
              VWAP {vwapVisible ? 'ON' : 'OFF'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setRsiVisible((v) => !v)}
            className={`px-2.5 py-1 text-[11px] font-mono font-bold rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
              rsiVisible
                ? 'bg-violet-50 text-violet-800 border-violet-300'
                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
            }`}
          >
            RSI({rsiPeriod})/WMA({rsiWmaPeriod}) {rsiVisible ? 'ON' : 'OFF'}
          </button>
          <div className="text-right font-mono tabular-nums text-xs">
            <p className="font-semibold text-blue-700">{fyersSymbol}</p>
            <p className="text-slate-600 mt-0.5">
              Cap Req:{' '}
              <span className="font-bold text-slate-900">
                ₹{capitalRequired.toLocaleString('en-IN')}
              </span>
            </p>
          </div>
        </div>
      </div>

      <div className="px-3.5 sm:px-4 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 sm:gap-3 text-xs font-mono tabular-nums">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-blue-700 font-bold">Entry: ₹{entryPremium.toFixed(2)}</span>
          <span className="text-red-700 font-bold">
            {resolvedSlTag}: ₹{slPremium.toFixed(2)} (
            {entryPremium > 0
              ? `${(((slPremium - entryPremium) / entryPremium) * 100).toFixed(1)}%`
              : '0%'}
            )
          </span>
          <span className="text-amber-700 font-semibold">
            TSL: ₹{(trailingSlPremium ?? slPremium).toFixed(2)}
          </span>
          <span className="text-emerald-700 font-bold">
            {resolvedTargetTag}: ₹{targetPremium.toFixed(2)} (+
            {entryPremium > 0
              ? `${(((targetPremium - entryPremium) / entryPremium) * 100).toFixed(1)}%`
              : '0%'}
            )
          </span>
        </div>
        {rsiVisible && latestOptRsiState ? (
          <span className={`font-semibold ${latestOptRsiState.tone}`}>
            {latestOptRsiState.label}
          </span>
        ) : (
          <span className="text-slate-600">Lot 65 · Tracked on Option Chart</span>
        )}
      </div>

      {/* SVG Canvas */}
      <div className="px-3 py-1 bg-slate-50/70 border-b border-slate-100 text-[10px] font-mono text-slate-500 sm:hidden">
        Swipe chart sideways to pan · Tap candle for OHLC
      </div>
      <div className="relative w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[560px] sm:min-w-0 min-h-[320px] block select-none"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Gridlines */}
          {priceTicks.map((tick, idx) => {
            const y = yScale(tick);
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeWidth={1}
                />
                <text
                  x={width - padRight + 8}
                  y={y + 4}
                  fill="#64748B"
                  fontSize="11"
                  fontFamily="JetBrains Mono, monospace"
                >
                  ₹{tick.toFixed(1)}
                </text>
              </g>
            );
          })}

          {/* Option 1st Target Level (optional, e.g. +40p or T1 1:1) */}
          {target1Premium !== undefined && (
            <g>
              <line
                x1={padLeft}
                y1={yScale(target1Premium)}
                x2={width - padRight}
                y2={yScale(target1Premium)}
                stroke="#10B981"
                strokeWidth={1.3}
                strokeDasharray="4 4"
              />
              <rect
                x={width - padRight - 148}
                y={yScale(target1Premium) - 18}
                width={142}
                height={16}
                rx={4}
                fill="#059669"
              />
              <text
                x={width - padRight - 142}
                y={yScale(target1Premium) - 6.5}
                fill="#FFFFFF"
                fontSize="9.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {target1Label ?? 'T1 +40p'} ₹{target1Premium.toFixed(1)}
              </text>
            </g>
          )}

          {/* Option 2nd Target Level (optional, e.g. T2 1:2) */}
          {target2Premium !== undefined && (
            <g>
              <line
                x1={padLeft}
                y1={yScale(target2Premium)}
                x2={width - padRight}
                y2={yScale(target2Premium)}
                stroke="#0D9488"
                strokeWidth={1.3}
                strokeDasharray="4 4"
              />
              <rect
                x={width - padRight - 148}
                y={yScale(target2Premium) - 18}
                width={142}
                height={16}
                rx={4}
                fill="#0F766E"
              />
              <text
                x={width - padRight - 142}
                y={yScale(target2Premium) - 6.5}
                fill="#FFFFFF"
                fontSize="9.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {target2Label ?? 'T2 1:2'} ₹{target2Premium.toFixed(1)}
              </text>
            </g>
          )}

          {/* Option Target Level */}
          <line
            x1={padLeft}
            y1={yScale(targetPremium)}
            x2={width - padRight}
            y2={yScale(targetPremium)}
            stroke="#16A34A"
            strokeWidth={1.6}
            strokeDasharray="6 4"
          />
          <rect
            x={padLeft + 8}
            y={yScale(targetPremium) - 20}
            width={186}
            height={18}
            rx={4}
            fill="#16A34A"
          />
          <text
            x={padLeft + 14}
            y={yScale(targetPremium) - 7.5}
            fill="#FFFFFF"
            fontSize="10.5"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            {resolvedTargetTag} ₹{targetPremium.toFixed(1)}
          </text>

          {/* Option Entry Level */}
          <line
            x1={padLeft}
            y1={yScale(entryPremium)}
            x2={width - padRight}
            y2={yScale(entryPremium)}
            stroke="#2563EB"
            strokeWidth={1.6}
            strokeDasharray="4 3"
          />
          <rect
            x={padLeft + 8}
            y={yScale(entryPremium) - 20}
            width={140}
            height={18}
            rx={4}
            fill="#2563EB"
          />
          <text
            x={padLeft + 14}
            y={yScale(entryPremium) - 7.5}
            fill="#FFFFFF"
            fontSize="10.5"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            ENTRY ₹{entryPremium.toFixed(1)}
          </text>

          {/* Active Trailing SL (when stepped above initial SL) */}
          {hasRaisedTsl && trailingSlPremium !== undefined && (
            <g>
              <line
                x1={padLeft}
                y1={yScale(trailingSlPremium)}
                x2={width - padRight}
                y2={yScale(trailingSlPremium)}
                stroke="#D97706"
                strokeWidth={1.8}
                strokeDasharray="5 3"
              />
              <rect
                x={padLeft + 162}
                y={yScale(trailingSlPremium) - 20}
                width={126}
                height={18}
                rx={4}
                fill="#D97706"
              />
              <text
                x={padLeft + 168}
                y={yScale(trailingSlPremium) - 7.5}
                fill="#FFFFFF"
                fontSize="10.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                TSL ₹{trailingSlPremium.toFixed(1)}
              </text>
            </g>
          )}

          {/* Option Initial SL */}
          <line
            x1={padLeft}
            y1={yScale(slPremium)}
            x2={width - padRight}
            y2={yScale(slPremium)}
            stroke="#DC2626"
            strokeWidth={1.6}
            strokeDasharray="6 4"
          />
          <rect
            x={padLeft + 8}
            y={yScale(slPremium) + 4}
            width={154}
            height={18}
            rx={4}
            fill="#DC2626"
          />
          <text
            x={padLeft + 14}
            y={yScale(slPremium) + 16.5}
            fill="#FFFFFF"
            fontSize="10.5"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            {resolvedSlTag} ₹{slPremium.toFixed(1)}
          </text>

          {/* Option Armed Breakout High Line when Option RSI is Armed */}
          {rsiVisible &&
            latestBar?.optRsiSetupHigh !== null &&
            latestBar?.optRsiSetupHigh !== undefined &&
            !latestBar.optRsiBullTrigger && (
              <g>
                <line
                  x1={padLeft}
                  y1={yScale(latestBar.optRsiSetupHigh)}
                  x2={width - padRight}
                  y2={yScale(latestBar.optRsiSetupHigh)}
                  stroke="#7C3AED"
                  strokeWidth={1.2}
                  strokeDasharray="3 3"
                />
                <rect
                  x={padLeft + 158}
                  y={yScale(latestBar.optRsiSetupHigh) - 18}
                  width={158}
                  height={16}
                  rx={4}
                  fill="#7C3AED"
                />
                <text
                  x={padLeft + 164}
                  y={yScale(latestBar.optRsiSetupHigh) - 6.5}
                  fill="#FFFFFF"
                  fontSize="9.5"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  OPT RSI HIGH &gt; ₹{latestBar.optRsiSetupHigh.toFixed(1)}
                </text>
              </g>
            )}

          {/* Option Session VWAP ±₹2 Entry Zone Band (RSI/WMA only, drawn behind candles) */}
          {showVwap &&
            vwapBandPaths.map((bandD, idx) => (
              <path
                key={`vwap-band-${idx}`}
                d={bandD}
                fill="#C026D3"
                fillOpacity={0.12}
                stroke="#C026D3"
                strokeOpacity={0.28}
                strokeWidth={0.75}
                strokeDasharray="3 3"
              />
            ))}

          {/* RSI(4) / WMA(21) Oscillator Sub-Pane */}
          {rsiVisible && (
            <g>
              <line
                x1={padLeft}
                y1={rsiTop - 10}
                x2={width - padRight}
                y2={rsiTop - 10}
                stroke="#CBD5E1"
                strokeWidth={1}
              />
              <text
                x={padLeft + 4}
                y={rsiTop + 8}
                fill="#475569"
                fontSize="10"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                OPTION RSI({rsiPeriod}) &amp; WMA({rsiWmaPeriod})
              </text>
              <rect
                x={padLeft}
                y={rsiScale(70)}
                width={width - padLeft - padRight}
                height={Math.max(1, rsiScale(30) - rsiScale(70))}
                fill="#7C3AED"
                fillOpacity={0.06}
              />
              {[80, 60, 40, 20, 0].map((lvl) => (
                <text
                  key={lvl}
                  x={width - padRight + 8}
                  y={rsiScale(lvl) + 3.5}
                  fill="#64748B"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {lvl.toFixed(2)}
                </text>
              ))}
              {[70, 30].map((lvl) => (
                <line
                  key={lvl}
                  x1={padLeft}
                  y1={rsiScale(lvl)}
                  x2={width - padRight}
                  y2={rsiScale(lvl)}
                  stroke="#94A3B8"
                  strokeWidth={1}
                  strokeDasharray="4 4"
                />
              ))}
            </g>
          )}

          {/* Option Candlesticks + Signal Markers */}
          {visibleBars.map((b, i) => {
            const x = xScale(i);
            const isUp = b.close >= b.open;
            const color = isUp ? '#16A34A' : '#DC2626';
            const bodyTop = yScale(Math.max(b.open, b.close));
            const bodyBot = yScale(Math.min(b.open, b.close));
            const bodyH = Math.max(2.5, bodyBot - bodyTop);
            const showLabel =
              i % 6 === 0 || i === visibleBars.length - 1 || b.isDayFirstCandle;

            const isSpotBuyHere =
              strategyMode === 'rsi_wma'
                ? (optionType === 'CE' && b.spotRsiBullTrigger) ||
                  (optionType === 'PE' && b.spotRsiBearTrigger)
                : strategyMode === 'keltner'
                  ? (optionType === 'CE' && b.kcBullTrigger) ||
                    (optionType === 'PE' && b.kcBearTrigger)
                  : (optionType === 'CE' && b.bullTrigger) ||
                    (optionType === 'PE' && b.bearTrigger);

            const isOptRsiBuyHere = rsiVisible && b.optRsiBullTrigger;

            return (
              <g
                key={b.time + i}
                onMouseEnter={() => setHoverIdx(i)}
                onTouchStart={() => setHoverIdx(i)}
                className="cursor-crosshair"
              >
                {b.isDayFirstCandle && (
                  <line
                    x1={x}
                    y1={padTop}
                    x2={x}
                    y2={height - padBottom}
                    stroke="#94A3B8"
                    strokeWidth={1}
                    strokeDasharray="3 3"
                  />
                )}
                <rect
                  x={x - candleWidth}
                  y={padTop}
                  width={candleWidth * 2}
                  height={height - padTop - padBottom}
                  fill="transparent"
                />
                <line
                  x1={x}
                  y1={yScale(b.high)}
                  x2={x}
                  y2={yScale(b.low)}
                  stroke={color}
                  strokeWidth={1.5}
                />
                <rect
                  x={x - candleWidth / 2}
                  y={bodyTop}
                  width={candleWidth}
                  height={bodyH}
                  fill={color}
                  rx={1.5}
                />

                {/* Strategy Spot Trigger BUY Marker on Option Candle */}
                {isSpotBuyHere && (
                  <g>
                    <circle cx={x} cy={yScale(b.low) + 12} r={4.5} fill="#2563EB" />
                    <text
                      x={x}
                      y={yScale(b.low) + 25}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                      fill="#1D4ED8"
                    >
                      {strategyMode === 'rsi_wma' ? 'BUY' : 'BUY'}
                    </text>
                  </g>
                )}

                {/* Option RSI(4)/WMA(21) Breakout BUY Marker */}
                {isOptRsiBuyHere && (
                  <g>
                    <circle cx={x} cy={yScale(b.high) - 12} r={4.5} fill="#7C3AED" />
                    <text
                      x={x}
                      y={yScale(b.high) - 20}
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                      fill="#6D28D9"
                    >
                      OPT RSI
                    </text>
                  </g>
                )}

                {/* Option RSI Crossover Dots in Oscillator Pane */}
                {rsiVisible && (b.optRsiCrossUp || b.optRsiCrossDown) && (
                  <circle
                    cx={x}
                    cy={rsiScale(b.rsi4)}
                    r={3.5}
                    fill={b.optRsiCrossUp ? '#16A34A' : '#DC2626'}
                    stroke="#FFFFFF"
                    strokeWidth={1}
                  />
                )}

                {showLabel && (
                  <text
                    x={x}
                    y={height - 10}
                    textAnchor="middle"
                    fill={b.isDayFirstCandle ? '#0F172A' : '#64748B'}
                    fontWeight={b.isDayFirstCandle ? '700' : '400'}
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {b.time.replace(/^D\d+\s/, '')}
                  </text>
                )}
              </g>
            );
          })}

          {/* Crisp Option Session VWAP Curve drawn ABOVE candles (RSI/WMA only) */}
          {showVwap &&
            vwapSegments.map((segD, idx) => (
              <g key={`vwap-line-${idx}`}>
                <path
                  d={segD}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeOpacity={0.92}
                  strokeWidth={5.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d={segD}
                  fill="none"
                  stroke="#C026D3"
                  strokeWidth={2.6}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            ))}

          {/* Option RSI(4) Purple & WMA(21) Green Curves */}
          {rsiVisible && (
            <g>
              <path
                d={makeRsiPath((b) => b.rsi4)}
                fill="none"
                stroke="#7C3AED"
                strokeWidth={1.7}
              />
              <path
                d={makeRsiPath((b) => b.rsiWma21)}
                fill="none"
                stroke="#16A34A"
                strokeWidth={2.4}
              />
            </g>
          )}

          {hoverIdx !== null && visibleBars[hoverIdx] && (
            <g>
              <line
                x1={xScale(hoverIdx)}
                y1={padTop}
                x2={xScale(hoverIdx)}
                y2={height - padBottom}
                stroke="#64748B"
                strokeWidth={1}
                strokeDasharray="4 4"
              />
              <line
                x1={padLeft}
                y1={yScale(visibleBars[hoverIdx].close)}
                x2={width - padRight}
                y2={yScale(visibleBars[hoverIdx].close)}
                stroke="#94A3B8"
                strokeWidth={1}
                strokeDasharray="3 3"
              />
            </g>
          )}

          {/* Right Axis Badges */}
          {latestBar && (() => {
            const closeY = yScale(latestBar.close);
            const hasVwap =
              showVwap &&
              typeof latestBar.vwap === 'number' &&
              Number.isFinite(latestBar.vwap);
            const rawVwapY = hasVwap ? yScale(latestBar.vwap!) : closeY;
            const vwapY =
              Math.abs(rawVwapY - closeY) < 22
                ? rawVwapY >= closeY
                  ? closeY + 23
                  : closeY - 23
                : rawVwapY;
            return (
              <g>
                {hasVwap && (
                  <>
                    <rect
                      x={width - padRight + 4}
                      y={vwapY - 10}
                      width={88}
                      height={20}
                      rx={4}
                      fill="#C026D3"
                    />
                    <text
                      x={width - padRight + 48}
                      y={vwapY + 3.5}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="9.5"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      VWAP ₹{latestBar.vwap!.toFixed(1)}
                    </text>
                  </>
                )}
                <rect
                  x={width - padRight + 4}
                  y={closeY - 11}
                  width={88}
                  height={22}
                  rx={4}
                  fill="#1D4ED8"
                />
                <text
                  x={width - padRight + 48}
                  y={closeY + 4}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="11"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  ₹{latestBar.close.toFixed(1)}
                </text>

              {rsiVisible && (
                <>
                  <rect
                    x={width - padRight + 4}
                    y={rsiScale(latestBar.rsi4) - 9}
                    width={66}
                    height={18}
                    rx={4}
                    fill="#7C3AED"
                  />
                  <text
                    x={width - padRight + 37}
                    y={rsiScale(latestBar.rsi4) + 3.5}
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize="10"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {latestBar.rsi4.toFixed(2)}
                  </text>

                  <rect
                    x={width - padRight + 4}
                    y={rsiScale(latestBar.rsiWma21) - 9}
                    width={66}
                    height={18}
                    rx={4}
                    fill="#16A34A"
                  />
                  <text
                    x={width - padRight + 37}
                    y={rsiScale(latestBar.rsiWma21) + 3.5}
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize="10"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {latestBar.rsiWma21.toFixed(2)}
                  </text>
                </>
              )}
              </g>
            );
          })()}
        </svg>
      </div>
    </div>
  );
};
