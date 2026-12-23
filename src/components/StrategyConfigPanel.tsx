import React from 'react';
import { RotateCcw } from 'lucide-react';
import { ExecutionMode, StrategyConfig } from '../types/screener';
import { DEFAULT_CONFIG } from '../utils/screenerEngine';
import { FyersConnectionCard, FyersSessionStatus } from './FyersConnectionCard';

interface StrategyConfigPanelProps {
  config: StrategyConfig;
  onChange: (next: StrategyConfig) => void;
  fyersStatus?: FyersSessionStatus;
  onRefreshFyersStatus?: () => void;
  onLogoutFyers?: () => Promise<void>;
}

export const StrategyConfigPanel: React.FC<StrategyConfigPanelProps> = ({
  config,
  onChange,
  fyersStatus,
  onRefreshFyersStatus,
  onLogoutFyers,
}) => {
  const updateField = <K extends keyof StrategyConfig>(
    key: K,
    value: StrategyConfig[K]
  ) => {
    onChange({ ...config, [key]: value });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Screener Parameters &amp; Option TSL Rules
          </h2>
          <p className="text-sm text-slate-500">
            EMA 9/21 Crossover + Dual SuperTrend (21,1 &amp; 14,2) · Option -20p SL · 1st Target +40p (TSL +20p) · 2nd Target +80p (Lock +60p).
          </p>
        </div>
        <button
          type="button"
          onClick={() => onChange(DEFAULT_CONFIG)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Defaults</span>
        </button>
      </div>

      {fyersStatus && onRefreshFyersStatus && onLogoutFyers && (
        <FyersConnectionCard
          status={fyersStatus}
          onRefreshStatus={onRefreshFyersStatus}
          onLogout={onLogoutFyers}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Execution Mode & Alert Channels */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Manual Alert Mode &amp; Trading Hours (IST)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Generates Telegram &amp; CSV alerts for manual entry now; structured for FYERS API v3 drop-in later.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
            {(['ALERT', 'FYERS'] as ExecutionMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => updateField('executionMode', mode)}
                className={`py-2 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  config.executionMode === mode
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode === 'ALERT' ? 'Manual Telegram Alerts' : 'FYERS API v3 Ready'}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Entry Start (IST)
              </label>
              <input
                type="text"
                value={config.entryStartHhmm}
                onChange={(e) => updateField('entryStartHhmm', e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Entry Cutoff (IST)
              </label>
              <input
                type="text"
                value={config.entryEndHhmm}
                onChange={(e) => updateField('entryEndHhmm', e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                EOD Reminder
              </label>
              <input
                type="text"
                value={config.eodReminderHhmm}
                onChange={(e) => updateField('eodReminderHhmm', e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-3 pt-1">
            <label className="flex items-center justify-between text-sm text-slate-700">
              <span>Check From Day 1st Candle (09:15)</span>
              <input
                type="checkbox"
                checked={config.checkFromDayFirstCandle}
                onChange={(e) => updateField('checkFromDayFirstCandle', e.target.checked)}
                className="h-4 w-4 accent-blue-600 rounded cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between text-sm text-slate-700">
              <span>Require Dual SuperTrends (21,1 &amp; 14,2)</span>
              <input
                type="checkbox"
                checked={config.requireDualSupertrend}
                onChange={(e) => updateField('requireDualSupertrend', e.target.checked)}
                className="h-4 w-4 accent-blue-600 rounded cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between text-sm text-slate-700">
              <span>Add EMA 71 Macro Filter</span>
              <input
                type="checkbox"
                checked={config.requireEma71Filter}
                onChange={(e) => updateField('requireEma71Filter', e.target.checked)}
                className="h-4 w-4 accent-blue-600 rounded cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between text-sm text-slate-700">
              <span>Telegram Bot Alerts (BOT_TOKEN / CHAT_ID)</span>
              <input
                type="checkbox"
                checked={config.enableTelegram}
                onChange={(e) => updateField('enableTelegram', e.target.checked)}
                className="h-4 w-4 accent-blue-600 rounded cursor-pointer"
              />
            </label>
          </div>
        </section>

        {/* ATM Strike, Capital & Option 20/40/80 TSL Rules */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              ATM Strike, Lot Size (65) &amp; Option 20 / 40 / 80 TSL Rules
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Tracked on ATM Option: Initial SL -20p · 1st Target +40p (locks +20p) · +20p Step Trail · 2nd Target +80p (locks +60p).
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Strike Offset (0 = ATM)
              </label>
              <select
                value={config.strikeOffset}
                onChange={(e) => updateField('strikeOffset', Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value={-2}>2 Steps ITM (-100)</option>
                <option value={-1}>1 Step ITM (-50)</option>
                <option value={0}>Exact ATM (0)</option>
                <option value={1}>1 Step OTM (+50)</option>
                <option value={2}>2 Steps OTM (+100)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Weekly Expiry (NSE Tuesday)
              </label>
              <select
                value={config.expiryWeekOffset}
                onChange={(e) => updateField('expiryWeekOffset', Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value={0}>Current Weekly Expiry (0–6 DTE)</option>
                <option value={1}>Next Weekly Expiry (7–13 DTE)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                NIFTY India VIX / IV (%)
              </label>
              <input
                type="number"
                value={config.impliedVolatility}
                min={8}
                max={40}
                step={0.5}
                onChange={(e) =>
                  updateField('impliedVolatility', Number(e.target.value) || 14)
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Lot Size (65) × Lots
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  value={config.lotSize}
                  min={1}
                  onChange={(e) => updateField('lotSize', Number(e.target.value) || 65)}
                  className="w-2/3 px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                />
                <input
                  type="number"
                  value={config.lots}
                  min={1}
                  onChange={(e) => updateField('lots', Number(e.target.value) || 1)}
                  className="w-1/3 px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Initial Hard SL (Option Pts)
              </label>
              <input
                type="number"
                value={config.stopLossPoints}
                min={5}
                onChange={(e) =>
                  updateField('stopLossPoints', Number(e.target.value) || 20)
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                1st Target / 2nd Target (Pts)
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  value={config.breakevenTriggerPoints}
                  min={10}
                  onChange={(e) => {
                    const t1 = Number(e.target.value) || 40;
                    onChange({
                      ...config,
                      breakevenTriggerPoints: t1,
                      targetLockPoints: t1 + config.trailStepPoints,
                    });
                  }}
                  className="w-1/2 px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                  title="1st Target (40p)"
                />
                <input
                  type="number"
                  value={config.targetPoints}
                  min={20}
                  onChange={(e) => {
                    const t2 = Number(e.target.value) || 80;
                    onChange({
                      ...config,
                      targetPoints: t2,
                    });
                  }}
                  className="w-1/2 px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                  title="2nd Target (80p)"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Trail Step / Point Lock (T1 + 20)
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  value={config.trailStepPoints}
                  min={5}
                  onChange={(e) => {
                    const step = Number(e.target.value) || 20;
                    onChange({
                      ...config,
                      trailStepPoints: step,
                      trailingSlPoints: step,
                      targetLockPoints: config.breakevenTriggerPoints + step,
                    });
                  }}
                  className="w-1/2 px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                  title="Trailing SL step over 1st target (20p)"
                />
                <input
                  type="number"
                  value={config.targetLockPoints}
                  min={10}
                  onChange={(e) =>
                    updateField('targetLockPoints', Number(e.target.value) || 60)
                  }
                  className="w-1/2 px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
                  title="Point Lock at 2nd Target = Target 1 + 20 (60p)"
                />
              </div>
            </div>
          </div>

          <p className="text-[11px] font-mono text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            Point Lock Ladder: Initial SL -{config.stopLossPoints}p · At T1 (+{config.breakevenTriggerPoints}p) locks +{Math.max(0, config.breakevenTriggerPoints - config.trailStepPoints)}p · At +{config.breakevenTriggerPoints + config.trailStepPoints}p locks +{config.breakevenTriggerPoints}p · At T2 (+{config.targetPoints}p) Point Lock = +{config.targetLockPoints}p (T1 + {config.trailStepPoints}p)
          </p>
        </section>

        {/* Indicator Tunings */}
        <section className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              15-Min Spot Chart Indicator Settings
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              EMA 9 (Fast), EMA 21 (Slow), SuperTrend 1 (21, 1.0), SuperTrend 2 (14, 2.0), plus EMA 71 macro context
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">EMA Fast</label>
              <input
                type="number"
                value={config.emaFast}
                min={2}
                onChange={(e) => updateField('emaFast', Number(e.target.value) || 9)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">EMA Slow</label>
              <input
                type="number"
                value={config.emaMid}
                min={5}
                onChange={(e) => updateField('emaMid', Number(e.target.value) || 21)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">EMA Macro</label>
              <input
                type="number"
                value={config.emaSlow}
                min={20}
                onChange={(e) => updateField('emaSlow', Number(e.target.value) || 71)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">ST1 Period (21/1)</label>
              <input
                type="number"
                value={config.stFastPeriod}
                min={5}
                onChange={(e) => updateField('stFastPeriod', Number(e.target.value) || 21)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">ST2 Period (14/2)</label>
              <input
                type="number"
                value={config.stSlowPeriod}
                min={5}
                onChange={(e) => updateField('stSlowPeriod', Number(e.target.value) || 14)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Keltner Period (50)</label>
              <input
                type="number"
                value={config.kcPeriod}
                min={10}
                onChange={(e) => updateField('kcPeriod', Number(e.target.value) || 50)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Keltner Mult (1.0)</label>
              <input
                type="number"
                step="0.1"
                value={config.kcMult}
                min={0.5}
                onChange={(e) => updateField('kcMult', Number(e.target.value) || 1.0)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">KC Vol Mult (x SMA)</label>
              <input
                type="number"
                step="0.1"
                value={config.kcVolumeMult}
                min={0.5}
                onChange={(e) => updateField('kcVolumeMult', Number(e.target.value) || 1.1)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">RSI Period (4)</label>
              <input
                type="number"
                value={config.rsiPeriod}
                min={2}
                onChange={(e) => updateField('rsiPeriod', Number(e.target.value) || 4)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">RSI WMA Period (21)</label>
              <input
                type="number"
                value={config.rsiWmaPeriod}
                min={2}
                onChange={(e) => updateField('rsiWmaPeriod', Number(e.target.value) || 21)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
              />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
