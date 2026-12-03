import React, { useState } from 'react';
import { CheckCircle2, ImageOff } from 'lucide-react';

const CHART_INDICATORS = [
  {
    name: 'EMA 9, EMA 20, EMA 71 (close, 0)',
    role: 'Momentum & Macro Intraday Trend Filter',
    ceRule: 'EMA 9 > EMA 20 > EMA 71 stacked upward',
    peRule: 'EMA 9 < EMA 20 < EMA 71 stacked downward',
  },
  {
    name: 'Hull Suite (HMA 55, Mult 1, 240m MTF)',
    role: 'Primary Ribbon Trend Direction',
    ceRule: 'Hull band turns green and price closes above HMA 55',
    peRule: 'Hull band turns red and price closes below HMA 55',
  },
  {
    name: 'Dual SuperTrend (21, 1) & (14, 2)',
    role: 'Volatility Trailing Stop & Confluence',
    ceRule: 'Both SuperTrend 21/1 and 14/2 flip bullish below candle',
    peRule: 'Both SuperTrend 21/1 and 14/2 flip bearish above candle',
  },
  {
    name: "Dr Devendra's AI Renko (14, 3, 10)",
    role: 'Noise-Filtered Brick Trend Confirmation',
    ceRule: 'ATR Renko bricks print bullish continuation (BULL badge)',
    peRule: 'ATR Renko bricks reverse by 2x ATR brick threshold',
  },
  {
    name: 'Smart Money Concepts (50, 5, 5, 3, 0.1)',
    role: 'Market Structure (BOS / CHoCH)',
    ceRule: 'Bullish Break of Structure (BOS) or CHoCH above swing high',
    peRule: 'Bearish Break of Structure (BOS) or CHoCH below swing low',
  },
  {
    name: 'Volume & ATM Strike Selector',
    role: 'Execution Trigger & Option Contract',
    ceRule: 'Round NIFTY spot to nearest 50 strike (e.g. 25,971.55 -> 25950 CE)',
    peRule: 'Round NIFTY spot to nearest 50 strike (e.g. 25,971.55 -> 25950 PE)',
  },
  {
    name: 'RSI(4) + WMA(21) Oscillator (FYERS 15m)',
    role: 'Momentum Crossover & Same-Candle High/Low Breakout',
    ceRule: 'RSI(4) crosses above WMA(21) → BUY ATM CE above crossover candle High (SL = same candle Low)',
    peRule: 'RSI(4) crosses below WMA(21) → BUY ATM PE below crossover candle Low (SL = same candle High)',
  },
];

export const ChartMappingView: React.FC = () => {
  const [imgError, setImgError] = useState(false);
  const [selectedRef, setSelectedRef] = useState<'tv' | 'fyers'>('fyers');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Uploaded Screenshot */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Source Chart Reference</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {selectedRef === 'fyers'
                ? 'FYERS NIFTY50-INDEX · 15m · RSI(4) & WMA(21)'
                : 'NIFTY50-INDEX · 15m Scalper · Spot 25,971.55'}
            </p>
          </div>
          <div className="inline-flex p-0.5 bg-slate-100 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => {
                setSelectedRef('fyers');
                setImgError(false);
              }}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                selectedRef === 'fyers' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              RSI + WMA
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedRef('tv');
                setImgError(false);
              }}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                selectedRef === 'tv' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              EMA + ST
            </button>
          </div>
        </div>
        <div className="p-4 bg-slate-50 flex justify-center">
          {!imgError ? (
            <img
              src={
                selectedRef === 'fyers'
                  ? '/assets/aistudio/Screenshot_20261201_163549_com.fyers.trader_479cf310.jpg'
                  : '/assets/aistudio/IMG-20261130-WA0013_ea3b5335.jpg'
              }
              alt="NIFTY50 15m reference chart"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="max-h-[540px] w-auto rounded-lg border border-slate-200 object-contain"
            />
          ) : (
            <div className="w-full h-96 rounded-lg border border-slate-200 bg-slate-100 flex flex-col items-center justify-center p-6 text-center">
              <ImageOff className="w-8 h-8 text-slate-400 mb-2" />
              <p className="text-sm font-medium text-slate-700">Chart Reference Preview</p>
              <p className="text-xs text-slate-500 mt-1">
                NIFTY50-INDEX 15m
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Extracted Strategy Rules */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">
            Extracted Indicator Architecture
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Every indicator visible on the uploaded chart translated directly into Python logic
          </p>
        </div>

        <div className="divide-y divide-slate-200">
          {CHART_INDICATORS.map((item) => (
            <div key={item.name} className="p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">{item.name}</h4>
                  <p className="text-xs text-slate-500 mt-0.5">{item.role}</p>
                </div>
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3 text-xs">
                <div className="p-3 rounded-lg bg-emerald-50/60 border border-emerald-200/70">
                  <span className="font-semibold text-emerald-800 block mb-1">
                    CE Entry Condition
                  </span>
                  <span className="text-slate-700">{item.ceRule}</span>
                </div>
                <div className="p-3 rounded-lg bg-red-50/60 border border-red-200/70">
                  <span className="font-semibold text-red-800 block mb-1">
                    PE Entry Condition
                  </span>
                  <span className="text-slate-700">{item.peRule}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
