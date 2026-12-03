import React, { useMemo, useState } from 'react';
import { ComputedBar } from '../types/screener';
import { CopyStrikeButton } from './CopyStrikeButton';

interface RsiWmaChartProps {
  bars: ComputedBar[];
  tradeLevels?: {
    entryPrice: number;
    slPrice: number;
    targetPrice: number;
    side: 'CE' | 'PE';
  } | null;
  optionSummary: {
    strikeLabel: string;
    entryPremium: number;
    slValue: number;
    targetValue: number;
    capitalRequired: number;
  };
  rsiPeriod: number;
  rsiWmaPeriod: number;
  headerActions?: React.ReactNode;
}

export const RsiWmaChart: React.FC<RsiWmaChartProps> = ({
  bars,
  tradeLevels,
  optionSummary,
  rsiPeriod,
  rsiWmaPeriod,
  headerActions,
}) => {
  const visibleBars = useMemo(() => bars.slice(-45), [bars]);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 920;
  const height = 520;
  const padLeft = 16;
  const padRight = 88;
  const padTop = 24;
  const priceBot = 285;
  const volTop = 296;
  const volBot = 345;
  const rsiTop = 366;
  const padBottom = 34;

  const {
    minPrice,
    maxPrice,
    yScale,
    vScale,
    rsiScale,
    xScale,
    candleWidth,
  } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    let mVol = 1;
    for (const b of visibleBars) {
      min = Math.min(min, b.low, b.ema14);
      max = Math.max(max, b.high, b.ema14);
      mVol = Math.max(mVol, b.volume);
    }
    if (tradeLevels) {
      min = Math.min(min, tradeLevels.slPrice, tradeLevels.targetPrice, tradeLevels.entryPrice);
      max = Math.max(max, tradeLevels.slPrice, tradeLevels.targetPrice, tradeLevels.entryPrice);
    }
    const span = Math.max(25, max - min);
    const lo = min - span * 0.08;
    const hi = max + span * 0.08;
    const plotW = width - padLeft - padRight;
    const priceH = priceBot - padTop;
    const volH = volBot - volTop;
    const rsiH = height - padBottom - rsiTop;

    return {
      minPrice: lo,
      maxPrice: hi,
      yScale: (p: number) => padTop + ((hi - p) / (hi - lo)) * priceH,
      vScale: (v: number) =>
        volBot - Math.min(1, Math.max(0, v / (mVol * 1.15))) * volH,
      rsiScale: (r: number) =>
        rsiTop + ((100 - Math.min(100, Math.max(0, r))) / 100) * rsiH,
      xScale: (i: number) =>
        padLeft + ((i + 0.5) / Math.max(1, visibleBars.length)) * plotW,
      candleWidth: Math.max(
        5,
        Math.min(12.5, (plotW / Math.max(1, visibleBars.length)) * 0.64)
      ),
    };
  }, [visibleBars, tradeLevels]);

  const ema14Path = useMemo(
    () =>
      visibleBars
        .map(
          (b, i) =>
            `${i === 0 ? 'M' : 'L'} ${xScale(i).toFixed(1)} ${yScale(b.ema14).toFixed(1)}`
        )
        .join(' '),
    [visibleBars, xScale, yScale]
  );

  const makeRsiPath = (getter: (b: ComputedBar) => number) =>
    visibleBars
      .map(
        (b, i) =>
          `${i === 0 ? 'M' : 'L'} ${xScale(i).toFixed(1)} ${rsiScale(getter(b)).toFixed(1)}`
      )
      .join(' ');

  const priceTicks = useMemo(() => {
    const count = 5;
    const step = (maxPrice - minPrice) / (count - 1);
    return Array.from({ length: count }, (_, i) => minPrice + i * step);
  }, [minPrice, maxPrice]);

  const activeBar =
    hoverIdx !== null && visibleBars[hoverIdx]
      ? visibleBars[hoverIdx]
      : visibleBars[visibleBars.length - 1];

  const latestBar = visibleBars[visibleBars.length - 1];

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
        <div className="flex flex-wrap items-center gap-4">
          {headerActions}
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              NIFTY50 15m · RSI({rsiPeriod}) &amp; WMA({rsiWmaPeriod}) Oscillator
            </h3>
            <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-xs text-slate-600 mt-0.5">
              <span className="font-semibold text-slate-900">{activeBar?.time}</span>
              <span>O {activeBar?.open.toFixed(1)}</span>
              <span>H {activeBar?.high.toFixed(1)}</span>
              <span>L {activeBar?.low.toFixed(1)}</span>
              <span className="font-semibold text-slate-900">C {activeBar?.close.toFixed(1)}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
          <span className="text-orange-600 font-bold">
            EMA(14) {activeBar?.ema14.toFixed(1)}
          </span>
          <span className="text-violet-700 font-bold">
            RSI({rsiPeriod}) {activeBar?.rsi4.toFixed(2)}
          </span>
          <span className="text-emerald-700 font-bold">
            WMA({rsiWmaPeriod}) {activeBar?.rsiWma21.toFixed(2)}
          </span>
        </div>
      </div>

      {tradeLevels && (
        <div className="px-4 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums">
          <div className="flex flex-wrap items-center gap-4">
            <div className="inline-flex items-center gap-1.5">
              <span className="font-bold text-slate-900">{optionSummary.strikeLabel}</span>
              <CopyStrikeButton copyText={optionSummary.strikeLabel} />
            </div>
            <span className="text-blue-700 font-semibold">
              Spot Entry {tradeLevels.entryPrice.toFixed(1)}
            </span>
            <span className="text-red-700 font-bold">
              Spot SL {tradeLevels.slPrice.toFixed(1)}
            </span>
            <span className="text-emerald-700 font-bold">
              1:2 Spot Tgt {tradeLevels.targetPrice.toFixed(1)}
            </span>
          </div>
          <span className="text-slate-600 font-semibold">
            {activeBar && activeBar.close >= activeBar.ema14
              ? 'Above EMA(14) · CE Valid'
              : 'Below EMA(14) · PE Valid'}
          </span>
        </div>
      )}

      <div className="relative w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-h-[340px] block select-none"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Price Gridlines */}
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
                  {tick.toFixed(1)}
                </text>
              </g>
            );
          })}

          {/* Entry / Crossover Candle Low-High SL / 1:2 Target Lines */}
          {tradeLevels && (
            <g>
              <line
                x1={padLeft}
                y1={yScale(tradeLevels.targetPrice)}
                x2={width - padRight}
                y2={yScale(tradeLevels.targetPrice)}
                stroke="#16A34A"
                strokeWidth={1.6}
                strokeDasharray="6 4"
              />
              <rect
                x={padLeft + 8}
                y={yScale(tradeLevels.targetPrice) - 20}
                width={158}
                height={18}
                rx={4}
                fill="#16A34A"
              />
              <text
                x={padLeft + 14}
                y={yScale(tradeLevels.targetPrice) - 7.5}
                fill="#FFFFFF"
                fontSize="10.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                1:2 TGT {tradeLevels.targetPrice.toFixed(1)}
              </text>

              <line
                x1={padLeft}
                y1={yScale(tradeLevels.entryPrice)}
                x2={width - padRight}
                y2={yScale(tradeLevels.entryPrice)}
                stroke="#2563EB"
                strokeWidth={1.6}
                strokeDasharray="4 3"
              />
              <rect
                x={padLeft + 8}
                y={yScale(tradeLevels.entryPrice) - 20}
                width={152}
                height={18}
                rx={4}
                fill="#2563EB"
              />
              <text
                x={padLeft + 14}
                y={yScale(tradeLevels.entryPrice) - 7.5}
                fill="#FFFFFF"
                fontSize="10.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                ENTRY {tradeLevels.entryPrice.toFixed(1)}
              </text>

              <line
                x1={padLeft}
                y1={yScale(tradeLevels.slPrice)}
                x2={width - padRight}
                y2={yScale(tradeLevels.slPrice)}
                stroke="#DC2626"
                strokeWidth={1.6}
                strokeDasharray="6 4"
              />
              <rect
                x={padLeft + 8}
                y={yScale(tradeLevels.slPrice) + 4}
                width={168}
                height={18}
                rx={4}
                fill="#DC2626"
              />
              <text
                x={padLeft + 14}
                y={yScale(tradeLevels.slPrice) + 16.5}
                fill="#FFFFFF"
                fontSize="10.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                CANDLE SL {tradeLevels.slPrice.toFixed(1)}
              </text>
            </g>
          )}

          {/* RSI(4) / WMA(21) Oscillator Pane Background & 30-70 Zone */}
          <line
            x1={padLeft}
            y1={rsiTop - 8}
            x2={width - padRight}
            y2={rsiTop - 8}
            stroke="#CBD5E1"
            strokeWidth={1}
          />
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

          {/* Candlesticks + Volume + Oscillator Markers */}
          {visibleBars.map((b, i) => {
            const x = xScale(i);
            const isUp = b.close >= b.open;
            const color = isUp ? '#16A34A' : '#DC2626';
            const bodyTop = yScale(Math.max(b.open, b.close));
            const bodyBot = yScale(Math.min(b.open, b.close));
            const bodyH = Math.max(2.5, bodyBot - bodyTop);
            const volY = vScale(b.volume);
            const volH = Math.max(1, volBot - volY);
            const showLabel = i % 6 === 0 || i === visibleBars.length - 1 || b.isDayFirstCandle;

            return (
              <g
                key={b.time + i}
                onMouseEnter={() => setHoverIdx(i)}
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

                {/* Volume Histogram Bar */}
                <rect
                  x={x - candleWidth / 2}
                  y={volY}
                  width={candleWidth}
                  height={volH}
                  fill={isUp ? '#86EFAC' : '#FCA5A5'}
                  fillOpacity={0.75}
                  rx={1}
                />

                {/* Entry Breakout Marker */}
                {(b.rsiBullTrigger || b.rsiBearTrigger) && (
                  <g>
                    <circle
                      cx={x}
                      cy={b.rsiBullTrigger ? yScale(b.low) + 12 : yScale(b.high) - 12}
                      r={4.5}
                      fill={b.rsiBullTrigger ? '#16A34A' : '#DC2626'}
                    />
                    <text
                      x={x}
                      y={b.rsiBullTrigger ? yScale(b.low) + 25 : yScale(b.high) - 20}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                      fill={b.rsiBullTrigger ? '#15803D' : '#B91C1C'}
                    >
                      {b.rsiBullTrigger ? 'BUY CE' : 'BUY PE'}
                    </text>
                  </g>
                )}

                {/* Crossover Setup Candle Marker */}
                {(b.rsiCrossUp || b.rsiCrossDown) && (
                  <circle
                    cx={x}
                    cy={rsiScale(b.rsi4)}
                    r={3.5}
                    fill={b.rsiCrossUp ? '#16A34A' : '#DC2626'}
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

          {/* EMA(14) Trend Filter Curve */}
          <path d={ema14Path} fill="none" stroke="#EA580C" strokeWidth={1.9} />

          {/* RSI(4) Purple & WMA(21) Smooth Green Curves */}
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

          {hoverIdx !== null && visibleBars[hoverIdx] && (
            <line
              x1={xScale(hoverIdx)}
              y1={padTop}
              x2={xScale(hoverIdx)}
              y2={height - padBottom}
              stroke="#64748B"
              strokeWidth={1}
              strokeDasharray="4 4"
            />
          )}

          {/* Right Axis Live Price, EMA(14), RSI(4), and WMA(21) Value Badges */}
          {latestBar && (
            <g>
              <rect
                x={width - padRight + 4}
                y={yScale(latestBar.ema14) - 9}
                width={78}
                height={18}
                rx={4}
                fill="#EA580C"
              />
              <text
                x={width - padRight + 43}
                y={yScale(latestBar.ema14) + 3.5}
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="10"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {latestBar.ema14.toFixed(1)}
              </text>

              <rect
                x={width - padRight + 4}
                y={yScale(latestBar.close) - 10}
                width={78}
                height={20}
                rx={4}
                fill="#0F172A"
              />
              <text
                x={width - padRight + 43}
                y={yScale(latestBar.close) + 3.5}
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="10.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {latestBar.close.toFixed(1)}
              </text>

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
            </g>
          )}
        </svg>
      </div>
    </div>
  );
};
