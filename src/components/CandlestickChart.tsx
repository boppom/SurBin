import React, { useMemo, useState } from 'react';
import { ComputedBar } from '../types/screener';
import { calcCapitalPct, formatSignedPct } from '../utils/screenerEngine';
import { CopyStrikeButton } from './CopyStrikeButton';

interface TradeLevels {
  entryPrice: number;
  slPrice: number;
  targetPrice: number;
  side: 'CE' | 'PE';
}

interface CandlestickChartProps {
  bars: ComputedBar[];
  tradeLevels?: TradeLevels | null;
  optionSummary?: {
    strikeLabel: string;
    entryPremium: number;
    slValue: number;
    trailingSlValue: number;
    target1Value?: number;
    targetValue: number;
    capitalRequired: number;
    slPoints?: number;
    target1Points?: number;
    targetPoints?: number;
  };
  title?: string;
  headerActions?: React.ReactNode;
}

export const CandlestickChart: React.FC<CandlestickChartProps> = ({
  bars,
  tradeLevels,
  optionSummary,
  title = 'NIFTY50 Spot Chart (15m)',
  headerActions,
}) => {
  const visibleBars = useMemo(() => bars.slice(-42), [bars]);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 920;
  const height = 430;
  const padLeft = 16;
  const padRight = 88;
  const padTop = 28;
  const padBottom = 38;

  const { minPrice, maxPrice, yScale, xScale, candleWidth } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const b of visibleBars) {
      min = Math.min(min, b.low, b.ema71, b.hull, b.stFast, b.stSlow);
      max = Math.max(max, b.high, b.ema71, b.hull, b.stFast, b.stSlow);
    }
    if (tradeLevels) {
      min = Math.min(min, tradeLevels.slPrice, tradeLevels.targetPrice, tradeLevels.entryPrice);
      max = Math.max(max, tradeLevels.slPrice, tradeLevels.targetPrice, tradeLevels.entryPrice);
    }
    const span = Math.max(25, max - min);
    const lo = min - span * 0.08;
    const hi = max + span * 0.08;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    return {
      minPrice: lo,
      maxPrice: hi,
      yScale: (p: number) => padTop + ((hi - p) / (hi - lo)) * plotH,
      xScale: (i: number) =>
        padLeft + ((i + 0.5) / Math.max(1, visibleBars.length)) * plotW,
      candleWidth: Math.max(5, Math.min(13, (plotW / Math.max(1, visibleBars.length)) * 0.64)),
    };
  }, [visibleBars, tradeLevels]);

  const makePath = (getter: (b: ComputedBar) => number) =>
    visibleBars
      .map((b, i) => `${i === 0 ? 'M' : 'L'} ${xScale(i).toFixed(1)} ${yScale(getter(b)).toFixed(1)}`)
      .join(' ');

  const priceTicks = useMemo(() => {
    const count = 8;
    const step = (maxPrice - minPrice) / (count - 1);
    return Array.from({ length: count }, (_, i) => minPrice + i * step);
  }, [minPrice, maxPrice]);

  const activeBar =
    hoverIdx !== null && visibleBars[hoverIdx]
      ? visibleBars[hoverIdx]
      : visibleBars[visibleBars.length - 1];

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
        <div className="flex flex-wrap items-center gap-4">
          {headerActions}
          <div>
            <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
            <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-xs text-slate-600 mt-0.5">
              <span className="font-semibold text-slate-900">{activeBar?.time}</span>
              {activeBar?.isClosed === false && (
                <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-amber-100 text-amber-800 border border-amber-300">
                  FORMING
                </span>
              )}
              <span>O {activeBar?.open.toFixed(1)}</span>
              <span>H {activeBar?.high.toFixed(1)}</span>
              <span>L {activeBar?.low.toFixed(1)}</span>
              <span className="font-semibold text-slate-900">C {activeBar?.close.toFixed(1)}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
          <span className="text-slate-900 font-semibold">EMA9 {activeBar?.ema9.toFixed(1)}</span>
          <span className="text-amber-700 font-semibold">EMA21 {activeBar?.ema21.toFixed(1)}</span>
          <span className="text-blue-700">EMA71 {activeBar?.ema71.toFixed(1)}</span>
          <span className={activeBar?.stFastDir === 1 ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
            ST(21,1) {activeBar?.stFastDir === 1 ? 'GREEN' : 'RED'}
          </span>
          <span className={activeBar?.stSlowDir === 1 ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
            ST(14,2) {activeBar?.stSlowDir === 1 ? 'GREEN' : 'RED'}
          </span>
        </div>
      </div>

      {optionSummary && (() => {
        const slPct = calcCapitalPct(
          optionSummary.slValue - optionSummary.entryPremium,
          optionSummary.entryPremium
        );
        const t1Pct =
          optionSummary.target1Value !== undefined
            ? calcCapitalPct(
                optionSummary.target1Value - optionSummary.entryPremium,
                optionSummary.entryPremium
              )
            : null;
        const t2Pct = calcCapitalPct(
          optionSummary.targetValue - optionSummary.entryPremium,
          optionSummary.entryPremium
        );
        return (
          <div className="px-4 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 sm:gap-3 text-xs font-mono tabular-nums">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <div className="inline-flex items-center gap-1.5">
                <span className="font-bold text-slate-900">{optionSummary.strikeLabel}</span>
                <CopyStrikeButton copyText={optionSummary.strikeLabel} />
              </div>
              <span className="text-blue-700 font-semibold">
                Entry: ₹{optionSummary.entryPremium.toFixed(2)}
              </span>
              <span className="text-red-700 font-bold">
                SL (-{optionSummary.slPoints ?? 20}p / {formatSignedPct(slPct)}): ₹{optionSummary.slValue.toFixed(2)}
              </span>
              <span className="text-amber-700 font-semibold">
                TSL: ₹{optionSummary.trailingSlValue.toFixed(2)}
              </span>
              {optionSummary.target1Value !== undefined && t1Pct !== null && (
                <span className="text-emerald-700 font-semibold">
                  T1 (+{optionSummary.target1Points ?? 40}p / {formatSignedPct(t1Pct)}): ₹{optionSummary.target1Value.toFixed(2)}
                </span>
              )}
              <span className="text-emerald-700 font-bold">
                T2 (+{optionSummary.targetPoints ?? 80}p / {formatSignedPct(t2Pct)}): ₹{optionSummary.targetValue.toFixed(2)}
              </span>
            </div>
            <span className="font-bold text-slate-900">
              Capital Req: ₹{optionSummary.capitalRequired.toLocaleString('en-IN')}
            </span>
          </div>
        );
      })()}

      {/* SVG Canvas */}
      <div className="px-3 py-1 bg-slate-50/70 border-b border-slate-100 text-[10px] font-mono text-slate-500 sm:hidden">
        Swipe chart sideways to pan · Tap candle for OHLC
      </div>
      <div className="relative w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[560px] sm:min-w-0 min-h-[300px] block select-none"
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
                  {tick.toFixed(1)}
                </text>
              </g>
            );
          })}

          {/* Trade Entry / SL / Target Horizontal Lines on Spot Chart */}
          {tradeLevels && (
            <g>
              {/* Target Line */}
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
                width={156}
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
                TARGET ~{tradeLevels.targetPrice.toFixed(1)}
              </text>

              {/* Entry Line */}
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
                width={142}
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

              {/* Stop Loss Line */}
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
                width={132}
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
                SL ~{tradeLevels.slPrice.toFixed(1)}
              </text>
            </g>
          )}

          {/* Hull Suite 55 Ribbon */}
          <path
            d={makePath((b) => b.hull)}
            fill="none"
            stroke={activeBar?.hullBull ? '#16A34A' : '#DC2626'}
            strokeWidth={6}
            strokeOpacity={0.18}
            strokeLinecap="round"
          />
          <path
            d={makePath((b) => b.hull)}
            fill="none"
            stroke={activeBar?.hullBull ? '#16A34A' : '#DC2626'}
            strokeWidth={1.8}
          />

          {/* EMA 71 */}
          <path d={makePath((b) => b.ema71)} fill="none" stroke="#2563EB" strokeWidth={1.6} />
          {/* EMA 21 */}
          <path d={makePath((b) => b.ema21)} fill="none" stroke="#D97706" strokeWidth={1.8} />
          {/* EMA 9 */}
          <path d={makePath((b) => b.ema9)} fill="none" stroke="#0F172A" strokeWidth={1.8} />

          {/* SuperTrend (21, 1) */}
          {visibleBars.map((b, i) => {
            if (i === 0) return null;
            const prev = visibleBars[i - 1];
            return (
              <line
                key={`st1-${i}`}
                x1={xScale(i - 1)}
                y1={yScale(prev.stFast)}
                x2={xScale(i)}
                y2={yScale(b.stFast)}
                stroke={b.stFastDir === 1 ? '#15803D' : '#B91C1C'}
                strokeWidth={1.6}
                strokeOpacity={0.85}
              />
            );
          })}

          {/* SuperTrend (14, 2) */}
          {visibleBars.map((b, i) => {
            if (i === 0) return null;
            const prev = visibleBars[i - 1];
            return (
              <line
                key={`st2-${i}`}
                x1={xScale(i - 1)}
                y1={yScale(prev.stSlow)}
                x2={xScale(i)}
                y2={yScale(b.stSlow)}
                stroke={b.stSlowDir === 1 ? '#16A34A' : '#DC2626'}
                strokeWidth={1.8}
                strokeDasharray="4 3"
              />
            );
          })}

          {/* Candlesticks */}
          {visibleBars.map((b, i) => {
            const x = xScale(i);
            const isUp = b.close >= b.open;
            const color = isUp ? '#16A34A' : '#DC2626';
            const bodyTop = yScale(Math.max(b.open, b.close));
            const bodyBot = yScale(Math.min(b.open, b.close));
            const bodyH = Math.max(2.5, bodyBot - bodyTop);
            const showLabel = i % 6 === 0 || i === visibleBars.length - 1 || b.isDayFirstCandle;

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
                <line x1={x} y1={yScale(b.high)} x2={x} y2={yScale(b.low)} stroke={color} strokeWidth={1.5} />
                <rect
                  x={x - candleWidth / 2}
                  y={bodyTop}
                  width={candleWidth}
                  height={bodyH}
                  fill={color}
                  rx={1.5}
                />

                {(b.bullTrigger || b.bearTrigger) && (
                  <g>
                    <circle
                      cx={x}
                      cy={b.bullTrigger ? yScale(b.low) + 14 : yScale(b.high) - 14}
                      r={5}
                      fill={b.bullTrigger ? '#16A34A' : '#DC2626'}
                    />
                    <text
                      x={x}
                      y={b.bullTrigger ? yScale(b.low) + 28 : yScale(b.high) - 23}
                      textAnchor="middle"
                      fontSize="10.5"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                      fill={b.bullTrigger ? '#15803D' : '#B91C1C'}
                    >
                      {b.bullTrigger ? 'BUY CE' : 'BUY PE'}
                    </text>
                  </g>
                )}

                {showLabel && (
                  <text
                    x={x}
                    y={height - 12}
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

          {hoverIdx !== null && visibleBars[hoverIdx] && (
            <g className="pointer-events-none">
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

          {visibleBars.length > 0 && (() => {
            const last = visibleBars[visibleBars.length - 1];
            const closeY = yScale(last.close);
            return (
              <g>
                <rect
                  x={width - padRight + 4}
                  y={closeY - 11}
                  width={78}
                  height={22}
                  rx={4}
                  fill="#0F172A"
                />
                <text
                  x={width - padRight + 43}
                  y={closeY + 4}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="11"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {last.close.toFixed(1)}
                </text>
              </g>
            );
          })()}
        </svg>
      </div>
    </div>
  );
};
