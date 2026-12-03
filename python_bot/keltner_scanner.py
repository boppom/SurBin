"""Keltner Channel (50, 1) + Volume Breakout Scanner for NIFTY 50 ATM Options.

Rules:
1. Compute Keltner Channel on 15m NIFTY50 spot: Middle = EMA(50), Bands = EMA(50) +/- 1.0 * ATR(50).
2. Bullish setup: 15m candle closes above KC Upper Band with Volume >= 1.1x Vol SMA(20).
   Trigger BUY ATM CE when price breaks above that breakout candle's HIGH.
3. Bearish setup: 15m candle closes below KC Lower Band with Volume >= 1.1x Vol SMA(20).
   Trigger BUY ATM PE when price breaks below that breakdown candle's LOW.
4. SL = Keltner Middle Band (EMA 50); Target = 1:2 Risk-Reward.
"""

from dataclasses import dataclass
from typing import Optional
import pandas as pd

from config import Config
from data_feed import calculate_atm_strike, fetch_live_weekly_option_ltp, format_option_label


@dataclass
class KeltnerAlert:
    candle_time: str
    direction: str
    strike: int
    option_symbol: str
    entry_spot: float
    spot_sl_kc_mid: float
    spot_target_1_2: float
    option_entry: float
    option_sl_value: float
    option_target_1_2: float
    capital_required: float
    reason: str


def compute_keltner_channels(
    df: pd.DataFrame, period: int = 50, mult: float = 1.0, vol_sma_period: int = 20, vol_mult: float = 1.1
) -> pd.DataFrame:
    work = df.copy()
    work["kc_middle"] = work["close"].ewm(span=period, adjust=False).mean()
    hl = work["high"] - work["low"]
    hc = (work["high"] - work["close"].shift(1)).abs()
    lc = (work["low"] - work["close"].shift(1)).abs()
    tr = pd.concat([hl, hc, lc], axis=1).max(axis=1)
    work["kc_atr"] = tr.ewm(alpha=1.0 / period, adjust=False).mean()
    work["kc_upper"] = work["kc_middle"] + mult * work["kc_atr"]
    work["kc_lower"] = work["kc_middle"] - mult * work["kc_atr"]
    work["vol_sma"] = work["volume"].rolling(vol_sma_period, min_periods=1).mean()

    work["good_volume"] = work.apply(
        lambda r: (r["volume"] >= r["vol_sma"] * vol_mult)
        if r["vol_sma"] > 0
        else ((r["high"] - r["low"]) >= r["kc_atr"] * 0.9),
        axis=1,
    )
    work["kc_bull_setup"] = (work["close"] > work["kc_upper"]) & work["good_volume"]
    work["kc_bear_setup"] = (work["close"] < work["kc_lower"]) & work["good_volume"]
    return work


def scan_latest_keltner_signal(df: pd.DataFrame, cfg: Config) -> Optional[KeltnerAlert]:
    enriched = compute_keltner_channels(df)
    if len(enriched) < 3:
        return None

    prev = enriched.iloc[-3]
    curr = enriched.iloc[-2]
    ts = str(enriched.index[-2])

    direction = ""
    entry_spot = float(curr["close"])
    reason = ""

    if bool(prev["kc_bull_setup"]) and float(curr["high"]) > float(prev["high"]) and float(curr["close"]) > float(curr["kc_middle"]):
        direction = "CE"
        entry_spot = max(float(prev["high"]), float(curr["open"]))
        reason = f"Broke KC(50,1) breakout candle High {prev['high']:.1f} with volume"
    elif bool(prev["kc_bear_setup"]) and float(curr["low"]) < float(prev["low"]) and float(curr["close"]) < float(curr["kc_middle"]):
        direction = "PE"
        entry_spot = min(float(prev["low"]), float(curr["open"]))
        reason = f"Broke KC(50,1) breakdown candle Low {prev['low']:.1f} with volume"
    else:
        return None

    kc_mid = float(curr["kc_middle"])
    spot_risk = max(5.0, (entry_spot - kc_mid) if direction == "CE" else (kc_mid - entry_spot))
    spot_target = entry_spot + 2.0 * spot_risk if direction == "CE" else entry_spot - 2.0 * spot_risk

    strike = calculate_atm_strike(entry_spot, cfg.strike_step)
    option_symbol = format_option_label(strike, direction, cfg.expiry_week_offset)
    opt_entry = fetch_live_weekly_option_ltp(
        entry_spot, strike, direction, cfg.expiry_week_offset, cfg.implied_volatility
    )

    opt_risk = min(max(1.0, opt_entry - 1.0), max(5.0, spot_risk * cfg.simulated_option_delta))
    opt_sl = max(1.0, round(opt_entry - opt_risk, 2))
    opt_target = round(opt_entry + 2.0 * opt_risk, 2)
    qty = cfg.lot_size * cfg.lots
    cap_req = round(opt_entry * qty, 2)

    return KeltnerAlert(
        candle_time=ts,
        direction=direction,
        strike=strike,
        option_symbol=option_symbol,
        entry_spot=round(entry_spot, 2),
        spot_sl_kc_mid=round(kc_mid, 2),
        spot_target_1_2=round(spot_target, 2),
        option_entry=opt_entry,
        option_sl_value=opt_sl,
        option_target_1_2=opt_target,
        capital_required=cap_req,
        reason=reason,
    )
