import { StrategyConfig } from '../types/screener';

export function generateConfigPy(cfg: StrategyConfig): string {
  return `"""Configuration for NIFTY 50 15-Minute Signal & Option TSL Alert Engine."""

from dataclasses import dataclass
import os


@dataclass(frozen=True)
class Config:
    # Market & Timeframe
    spot_symbol_yf: str = "^NSEI"
    spot_symbol_fyers: str = "NSE:NIFTY50-INDEX"
    timeframe: str = "15m"
    poll_interval_seconds: int = 15

    # 15-Min Spot Indicators (pandas_ta)
    ema_fast: int = ${cfg.emaFast}
    ema_slow: int = ${cfg.emaMid}
    st1_period: int = ${cfg.stFastPeriod}
    st1_multiplier: float = ${cfg.stFastMult.toFixed(1)}
    st2_period: int = ${cfg.stSlowPeriod}
    st2_multiplier: float = ${cfg.stSlowMult.toFixed(1)}
    rsi_period: int = ${cfg.rsiPeriod}
    rsi_wma_period: int = ${cfg.rsiWmaPeriod}

    # ATM Strike, Weekly Expiry & Lot Sizing
    strike_step: int = ${cfg.strikeStep}
    lot_size: int = ${cfg.lotSize}
    lots: int = ${cfg.lots}
    expiry_week_offset: int = ${cfg.expiryWeekOffset}
    implied_volatility: float = ${(cfg.impliedVolatility / 100).toFixed(4)}
    simulated_atm_base_premium: float = ${cfg.estimatedAtmPremium.toFixed(1)}
    simulated_option_delta: float = ${cfg.optionDelta.toFixed(2)}

    # Option Chart Risk Management (20-Pt SL / 1st Tgt 40p / 2nd Tgt 80p / 20p Trail over 40p)
    option_sl_points: float = ${cfg.stopLossPoints.toFixed(1)}
    option_target_points: float = ${cfg.targetPoints.toFixed(1)}
    breakeven_trigger_points: float = ${cfg.breakevenTriggerPoints.toFixed(1)}
    trail_step_points: float = ${cfg.trailStepPoints.toFixed(1)}
    target_lock_points: float = ${cfg.targetLockPoints.toFixed(1)}

    # Trading Hours Filter (IST)
    entry_start_hhmm: str = "${cfg.entryStartHhmm}"
    entry_end_hhmm: str = "${cfg.entryEndHhmm}"
    eod_reminder_hhmm: str = "${cfg.eodReminderHhmm}"

    # Telegram Bot API (Manual Trade Alerts)
    bot_token: str = os.getenv("BOT_TOKEN", "")
    chat_id: str = os.getenv("CHAT_ID", "")

    # Persistence Files
    state_json_path: str = "active_trade_state.json"
    alerts_csv_path: str = "trade_alerts.csv"
`;
}
