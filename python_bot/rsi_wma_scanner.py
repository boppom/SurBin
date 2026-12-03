"""RSI(4) + WMA(21) Oscillator Crossover Scanner for NIFTY 50 15m ATM Options.

Rules:
1. Compute Wilder's RSI(4) on 15m NIFTY50 close and WMA(21) smoothed over RSI(4).
2. Bullish CE: When RSI(4) crosses above WMA(21), arm the crossover candle.
   Trigger BUY ATM CE when price breaks above that crossover candle's HIGH.
   Stop-Loss = Low of that same crossover candle; Target = 1:2 Risk-Reward.
3. Bearish PE: When RSI(4) crosses below WMA(21), arm the crossover candle.
   Trigger BUY ATM PE when price breaks below that crossover candle's LOW.
   Stop-Loss = High of that same crossover candle; Target = 1:2 Risk-Reward.
"""

from dataclasses import dataclass
from typing import Optional
import numpy as np
import pandas as pd

from config import Config
from data_feed import calculate_atm_strike, fetch_live_weekly_option_ltp, format_option_label


@dataclass
class RsiWmaAlert:
    candle_time: str
    direction: str
    strike: int
    option_symbol: str
    entry_spot: float
    spot_sl_candle: float
    spot_target_1_2: float
    option_entry: float
    option_sl_value: float
    option_target_1_2: float
    capital_required: float
    reason: str


def _calc_wma(series: pd.Series, period: int) -> pd.Series:
    return series.rolling(period, min_periods=1).apply(
        lambda x: float(np.dot(x, np.arange(1, len(x) + 1, dtype=float)) / np.arange(1, len(x) + 1).sum()),
        raw=True,
    )


def compute_rsi_wma(df: pd.DataFrame, rsi_period: int = 4, wma_period: int = 21) -> pd.DataFrame:
    work = df.copy()
    delta = work["close"].diff()
    gain = delta.clip(lower=0.0)
    loss = (-delta).clip(lower=0.0)
    avg_gain = gain.ewm(alpha=1.0 / rsi_period, min_periods=rsi_period, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1.0 / rsi_period, min_periods=rsi_period, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0.0, np.nan)
    work["rsi4"] = (100.0 - (100.0 / (1.0 + rs))).fillna(50.0)
    work["rsi_wma21"] = _calc_wma(work["rsi4"], wma_period)
    work["ema14"] = work["close"].ewm(span=14, adjust=False).mean()
    work["rsi_cross_up"] = (work["rsi4"] > work["rsi_wma21"]) & (
        work["rsi4"].shift(1) <= work["rsi_wma21"].shift(1)
    )
    work["rsi_cross_down"] = (work["rsi4"] < work["rsi_wma21"]) & (
        work["rsi4"].shift(1) >= work["rsi_wma21"].shift(1)
    )
    return work


def scan_latest_rsi_wma_signal(df: pd.DataFrame, cfg: Config) -> Optional[RsiWmaAlert]:
    enriched = compute_rsi_wma(df, cfg.rsi_period, cfg.rsi_wma_period)
    if len(enriched) < 3:
        return None

    pending_bull = None
    pending_bear = None
    last_signal = None

    for idx in range(len(enriched) - 1):
        bar = enriched.iloc[idx]
        ts = str(enriched.index[idx])
        close_px = float(bar["close"])
        ema14_px = float(bar["ema14"])

        if pending_bull is not None:
            if (
                bool(bar["rsi_cross_down"])
                or close_px < ema14_px
                or (float(bar["low"]) < pending_bull["low"] and float(bar["open"]) <= pending_bull["high"])
            ):
                pending_bull = None

        if pending_bear is not None:
            if (
                bool(bar["rsi_cross_up"])
                or close_px > ema14_px
                or (float(bar["high"]) > pending_bear["high"] and float(bar["open"]) >= pending_bear["low"])
            ):
                pending_bear = None

        if pending_bull is not None and float(bar["high"]) > pending_bull["high"] and close_px >= ema14_px:
            last_signal = (
                ts,
                "CE",
                max(pending_bull["high"], float(bar["open"])),
                pending_bull["low"],
                f"Broke RSI({cfg.rsi_period})>WMA({cfg.rsi_wma_period}) cross High {pending_bull['high']:.1f} (>= EMA14)",
            )
            pending_bull = None
        elif pending_bear is not None and float(bar["low"]) < pending_bear["low"] and close_px <= ema14_px:
            last_signal = (
                ts,
                "PE",
                min(pending_bear["low"], float(bar["open"])),
                pending_bear["high"],
                f"Broke RSI({cfg.rsi_period})<WMA({cfg.rsi_wma_period}) cross Low {pending_bear['low']:.1f} (<= EMA14)",
            )
            pending_bear = None

        if bool(bar["rsi_cross_up"]) and close_px >= ema14_px:
            pending_bull = {"high": float(bar["high"]), "low": float(bar["low"])}
            pending_bear = None
        elif bool(bar["rsi_cross_down"]) and close_px <= ema14_px:
            pending_bear = {"high": float(bar["high"]), "low": float(bar["low"])}
            pending_bull = None

    latest_closed_ts = str(enriched.index[-2])
    if last_signal is None or last_signal[0] != latest_closed_ts:
        return None

    ts, direction, entry_spot, sl_spot, reason = last_signal
    spot_risk = max(5.0, (entry_spot - sl_spot) if direction == "CE" else (sl_spot - entry_spot))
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

    return RsiWmaAlert(
        candle_time=ts,
        direction=direction,
        strike=strike,
        option_symbol=option_symbol,
        entry_spot=round(entry_spot, 2),
        spot_sl_candle=round(sl_spot, 2),
        spot_target_1_2=round(spot_target, 2),
        option_entry=opt_entry,
        option_sl_value=opt_sl,
        option_target_1_2=opt_target,
        capital_required=cap_req,
        reason=reason,
    )
