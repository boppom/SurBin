import React, { useMemo, useState } from 'react';
import { ComputedBar } from '../types/screener';
import { CopyStrikeButton } from './CopyStrikeButton';

interface KeltnerChartProps {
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
  kcPeriod: number;
  kcMult: number;
  headerActions?: React.ReactNode;
}

export const KeltnerChart: React.FC<KeltnerChartProps> = ({
  bars,
  tradeLevels,
  optionSummary,
  kcPeriod,
  kcMult,
  headerActions,
}) => {
  const visibleBars = useMemo(() => bars.slice(-45), [bars]);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 920;
  const height = 470;
  const padLeft = 16;
  const padRight = 88;
  const padTop = 26;
  const priceBot = 338;
  const volTop = 356;
  const padBottom = 34;

  const {
    minPrice,
    maxPrice,
    maxVol,
    yScale,
    vScale,
    xScale,
    candleWidth,
  } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    let mVol = 1;
    for (const b of visibleBars) {
      min = Math.min(min, b.low, b.kcLower, b.kcMiddle);
      max = Math.max(max, b.high, b.kcUpper, b.kcMiddle);
      mVol = Math.max(mVol, b.volume, b.volSma);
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
    const volH = height - padBottom - volTop;

    return {
      minPrice: lo,
      maxPrice: hi,
      maxVol: mVol * 1.15,
      yScale: (p: number) => padTop + ((hi - p) / (hi - lo)) * priceH,
      vScale: (v: number) =>
        height - padBottom - Math.min(1, Math.max(0, v / (mVol * 1.15))) * volH,
      xScale: (i: number) =>
        padLeft + ((i + 0.5) / Math.max(1, visibleBars.length)) * plotW,
      candleWidth: Math.max(
        5,
        Math.min(12.5, (plotW / Math.max(1, visibleBars.length)) * 0.64)
      ),
    };
  }, [visibleBars, tradeLevels]);

  const makePath = (getter: (b: ComputedBar) => number) =>
    visibleBars
      .map(
        (b, i) =>
          `${i === 0 ? 'M' : 'L'} ${xScale(i).toFixed(1)} ${yScale(getter(b)).toFixed(1)}`
      )
      .join(' ');

  const channelFillPath = useMemo(() => {
    if (visibleBars.length === 0) return '';
    const upperPts = visibleBars
      .map((b, i) => `${i === 0 ? 'M' : 'L'} ${xScale(i).toFixed(1)} ${yScale(b.kcUpper).toFixed(1)}`)
      .join(' ');
    const lowerPts = visibleBars
      .slice()
      .reverse()
      .map((b, revI) => {
        const idx = visibleBars.length - 1 - revI;
        return `L ${xScale(idx).toFixed(1)} ${yScale(b.kcLower).toFixed(1)}`;
      })
      .join(' ');
    return `${upperPts} ${lowerPts} Z`;
  }, [visibleBars, xScale, yScale]);

  const volSmaPath = useMemo(
    () =>
      visibleBars
        .map(
          (b, i) =>
            `${i === 0 ? 'M' : 'L'} ${xScale(i).toFixed(1)} ${vScale(b.volSma).toFixed(1)}`
        )
        .join(' '),
    [visibleBars, xScale, vScale]
  );

  const priceTicks = useMemo(() => {
    const count = 6;
    const step = (maxPrice - minPrice) / (count - 1);
    return Array.from({ length: count }, (_, i) => minPrice + i * step);
  }, [minPrice, maxPrice]);

  const activeBar =
    hoverIdx !== null && visibleBars[hoverIdx]
      ? visibleBars[hoverIdx]
      : visibleBars[visibleBars.length - 1];

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
        <div className="flex flex-wrap items-center gap-4">
          {headerActions}
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              NIFTY50 Keltner Channel ({kcPeriod}, {kcMult}) + Volume (15m)
            </h3>
            <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-xs text-slate-600 mt-0.5">
              <span className="font-semibold text-slate-900">{activeBar?.time}</span>
              <span>O {activeBar?.open.toFixed(1)}</span>
              <span>H {activeBar?.high.toFixed(1)}</span>
              <span>L {activeBar?.low.toFixed(1)}</span>
              <span className="font-semibold text-slate-900">C {activeBar?.close.toFixed(1)}</span>
              <span className={activeBar?.kcGoodVolume ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                Vol {activeBar ? activeBar.volume.toLocaleString('en-IN') : '0'}
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
          <span className="text-blue-700 font-semibold">
            Upper {activeBar?.kcUpper.toFixed(1)}
          </span>
          <span className="text-amber-700 font-semibold">
            Mid(SL) {activeBar?.kcMiddle.toFixed(1)}
          </span>
          <span className="text-red-700 font-semibold">
            Lower {activeBar?.kcLower.toFixed(1)}
          </span>
        </div>
      </div>

      <div className="px-3.5 sm:px-4 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 sm:gap-3 text-xs font-mono tabular-nums">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <div className="inline-flex items-center gap-1.5">
            <span className="font-bold text-slate-900">{optionSummary.strikeLabel}</span>
            <CopyStrikeButton copyText={optionSummary.strikeLabel} />
          </div>
          <span className="text-blue-700 font-semibold">
            Entry: ₹{optionSummary.entryPremium.toFixed(2)}
          </span>
          <span className="text-red-700 font-bold">
            SL (KC Mid): ₹{optionSummary.slValue.toFixed(2)} (
            {optionSummary.entryPremium > 0
              ? `${(((optionSummary.slValue - optionSummary.entryPremium) / optionSummary.entryPremium) * 100).toFixed(1)}%`
              : '0%'}
            )
          </span>
          <span className="text-emerald-700 font-bold">
            Target (1:2): ₹{optionSummary.targetValue.toFixed(2)} (+
            {optionSummary.entryPremium > 0
              ? `${(((optionSummary.targetValue - optionSummary.entryPremium) / optionSummary.entryPremium) * 100).toFixed(1)}%`
              : '0%'}
            )
          </span>
        </div>
        <span className="font-bold text-slate-900">
          Capital Req: ₹{optionSummary.capitalRequired.toLocaleString('en-IN')}
        </span>
      </div>

      <div className="px-3 py-1 bg-slate-50/70 border-b border-slate-100 text-[10px] font-mono text-slate-500 sm:hidden">
        Swipe chart sideways to pan · Tap candle for OHLC
      </div>
      <div className="relative w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[560px] sm:min-w-0 min-h-[320px] block select-none"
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

          {/* Keltner Channel Fill */}
          {channelFillPath && (
            <path d={channelFillPath} fill="#2563EB" fillOpacity={0.07} />
          )}

          {/* Keltner Upper, Middle (EMA 50 SL), Lower */}
          <path
            d={makePath((b) => b.kcUpper)}
            fill="none"
            stroke="#2563EB"
            strokeWidth={1.6}
            strokeDasharray="5 3"
          />
          <path
            d={makePath((b) => b.kcMiddle)}
            fill="none"
            stroke="#D97706"
            strokeWidth={2}
          />
          <path
            d={makePath((b) => b.kcLower)}
            fill="none"
            stroke="#DC2626"
            strokeWidth={1.6}
            strokeDasharray="5 3"
          />

          {/* Entry / KC Middle SL / 1:2 Target Lines */}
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
                width={162}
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
                KC MID SL {tradeLevels.slPrice.toFixed(1)}
              </text>
            </g>
          )}

          {/* Volume Divider */}
          <line
            x1={padLeft}
            y1={volTop - 6}
            x2={width - padRight}
            y2={volTop - 6}
            stroke="#CBD5E1"
            strokeWidth={1}
          />
          <text
            x={width - padRight + 8}
            y={volTop + 10}
            fill="#64748B"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
          >
            VOL {Math.round(maxVol / 1000)}K
          </text>

          {/* Candlesticks + Volume Bars */}
          {visibleBars.map((b, i) => {
            const x = xScale(i);
            const isUp = b.close >= b.open;
            const color = isUp ? '#16A34A' : '#DC2626';
            const bodyTop = yScale(Math.max(b.open, b.close));
            const bodyBot = yScale(Math.min(b.open, b.close));
            const bodyH = Math.max(2.5, bodyBot - bodyTop);
            const volY = vScale(b.volume);
            const volH = Math.max(1, height - padBottom - volY);
            const volColor = b.kcGoodVolume
              ? isUp
                ? '#16A34A'
                : '#DC2626'
              : '#CBD5E1';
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
                  fill={volColor}
                  fillOpacity={b.kcGoodVolume ? 0.85 : 0.7}
                  rx={1}
                />

                {(b.kcBullTrigger || b.kcBearTrigger) && (
                  <g>
                    <circle
                      cx={x}
                      cy={b.kcBullTrigger ? yScale(b.low) + 14 : yScale(b.high) - 14}
                      r={5}
                      fill={b.kcBullTrigger ? '#16A34A' : '#DC2626'}
                    />
                    <text
                      x={x}
                      y={b.kcBullTrigger ? yScale(b.low) + 27 : yScale(b.high) - 22}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                      fill={b.kcBullTrigger ? '#15803D' : '#B91C1C'}
                    >
                      {b.kcBullTrigger ? 'KC CE' : 'KC PE'}
                    </text>
                  </g>
                )}

                {!b.kcBullTrigger && !b.kcBearTrigger && (b.kcBullSetup || b.kcBearSetup) && (
                  <circle
                    cx={x}
                    cy={b.kcBullSetup ? yScale(b.high) - 8 : yScale(b.low) + 8}
                    r={3.5}
                    fill="#2563EB"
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

          {/* Volume SMA 20 Overlay */}
          <path d={volSmaPath} fill="none" stroke="#0F172A" strokeWidth={1.4} />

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

          {visibleBars.length > 0 && (
            <g>
              <rect
                x={width - padRight + 4}
                y={yScale(visibleBars[visibleBars.length - 1].close) - 11}
                width={78}
                height={22}
                rx={4}
                fill="#0F172A"
              />
              <text
                x={width - padRight + 43}
                y={yScale(visibleBars[visibleBars.length - 1].close) + 4}
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="11"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {visibleBars[visibleBars.length - 1].close.toFixed(1)}
              </text>
            </g>
          )}
        </svg>
      </div>
    </div>
  );
};
