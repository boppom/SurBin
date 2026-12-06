"""Configuration for NIFTY 50 15-Minute Signal & Option TSL Alert Engine."""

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
    ema_fast: int = 9
    ema_slow: int = 21
    st1_period: int = 21
    st1_multiplier: float = 1.0
    st2_period: int = 14
    st2_multiplier: float = 2.0

    # ATM Strike, Weekly Expiry & Lot Sizing
    strike_step: int = 50
    lot_size: int = 65
    lots: int = 1
    expiry_week_offset: int = 0  # 0 = Current Weekly (Tuesday), 1 = Next Weekly
    implied_volatility: float = 0.14
    simulated_atm_base_premium: float = 200.0
    simulated_option_delta: float = 0.55

    # Option Chart Risk Management (20-Pt SL / 1st Tgt 40p / 2nd Tgt 80p / 20p Trail over 40p)
    option_sl_points: float = 20.0
    option_target_points: float = 80.0
    breakeven_trigger_points: float = 40.0
    trail_step_points: float = 20.0
    target_lock_points: float = 60.0

    # Trading Hours Filter (IST)
    entry_start_hhmm: str = "09:30"
    entry_end_hhmm: str = "15:00"
    eod_reminder_hhmm: str = "15:15"

    # Telegram Bot API (Manual Trade Alerts)
    bot_token: str = os.getenv("BOT_TOKEN", "")
    chat_id: str = os.getenv("CHAT_ID", "")

    # Persistence Files
    state_json_path: str = "active_trade_state.json"
    alerts_csv_path: str = "trade_alerts.csv"
