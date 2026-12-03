"""15-Minute NIFTY 50 Spot Indicators (pandas & pandas_ta) and Signal Evaluator."""

from dataclasses import dataclass
import numpy as np
import pandas as pd

try:
    import pandas_ta as ta  # type: ignore
    HAS_PANDAS_TA = True
except ImportError:
    HAS_PANDAS_TA = False

from config import Config


@dataclass
class SpotSignal:
    candle_time: str
    spot_close: float
    ema9: float
    ema21: float
    st1_value: float
    st1_green: bool
    st2_value: float
    st2_green: bool
    buy_ce: bool
    buy_pe: bool
    reason: str


def _fallback_ema(series: pd.Series, length: int) -> pd.Series:
    return series.ewm(span=length, adjust=False).mean()


def _fallback_supertrend(
    df: pd.DataFrame, length: int, multiplier: float
) -> tuple[pd.Series, pd.Series]:
    hl = df["high"] - df["low"]
    hc = (df["high"] - df["close"].shift(1)).abs()
    lc = (df["low"] - df["close"].shift(1)).abs()
    tr = pd.concat([hl, hc, lc], axis=1).max(axis=1)
    atr = tr.ewm(alpha=1.0 / length, adjust=False).mean()

    hl2 = (df["high"] + df["low"]) / 2.0
    upper_basic = hl2 + multiplier * atr
    lower_basic = hl2 - multiplier * atr

    upper = upper_basic.copy()
    lower = lower_basic.copy()
    direction = pd.Series(1, index=df.index, dtype=int)
    st = pd.Series(np.nan, index=df.index, dtype=float)
    close = df["close"]

    for i in range(1, len(df)):
        upper.iloc[i] = (
            upper_basic.iloc[i]
            if (upper_basic.iloc[i] < upper.iloc[i - 1] or close.iloc[i - 1] > upper.iloc[i - 1])
            else upper.iloc[i - 1]
        )
        lower.iloc[i] = (
            lower_basic.iloc[i]
            if (lower_basic.iloc[i] > lower.iloc[i - 1] or close.iloc[i - 1] < lower.iloc[i - 1])
            else lower.iloc[i - 1]
        )
        if direction.iloc[i - 1] == 1:
            direction.iloc[i] = -1 if close.iloc[i] < lower.iloc[i] else 1
        else:
            direction.iloc[i] = 1 if close.iloc[i] > upper.iloc[i] else -1
        st.iloc[i] = lower.iloc[i] if direction.iloc[i] == 1 else upper.iloc[i]

    return st, direction


def compute_indicators(df: pd.DataFrame, cfg: Config) -> pd.DataFrame:
    """Calculate EMA 9, EMA 21, SuperTrend(21,1), and SuperTrend(14,2) using pandas_ta."""
    work = df.copy()

    if HAS_PANDAS_TA:
        work["ema9"] = ta.ema(work["close"], length=cfg.ema_fast)
        work["ema21"] = ta.ema(work["close"], length=cfg.ema_slow)
        st1 = ta.supertrend(
            work["high"], work["low"], work["close"],
            length=cfg.st1_period, multiplier=cfg.st1_multiplier,
        )
        st2 = ta.supertrend(
            work["high"], work["low"], work["close"],
            length=cfg.st2_period, multiplier=cfg.st2_multiplier,
        )
        st1_val_col = [c for c in st1.columns if c.startswith("SUPERT_")][0]
        st1_dir_col = [c for c in st1.columns if c.startswith("SUPERTd_")][0]
        st2_val_col = [c for c in st2.columns if c.startswith("SUPERT_")][0]
        st2_dir_col = [c for c in st2.columns if c.startswith("SUPERTd_")][0]

        work["st1_val"] = st1[st1_val_col]
        work["st1_dir"] = st1[st1_dir_col].astype(int)
        work["st2_val"] = st2[st2_val_col]
        work["st2_dir"] = st2[st2_dir_col].astype(int)
    else:
        work["ema9"] = _fallback_ema(work["close"], cfg.ema_fast)
        work["ema21"] = _fallback_ema(work["close"], cfg.ema_slow)
        work["st1_val"], work["st1_dir"] = _fallback_supertrend(
            work, cfg.st1_period, cfg.st1_multiplier
        )
        work["st2_val"], work["st2_dir"] = _fallback_supertrend(
            work, cfg.st2_period, cfg.st2_multiplier
        )

    # EMA 9 / EMA 21 Crossovers on closed 15-minute spot candle
    prev_ema9 = work["ema9"].shift(1)
    prev_ema21 = work["ema21"].shift(1)

    work["ema_cross_up"] = (work["ema9"] > work["ema21"]) & (prev_ema9 <= prev_ema21)
    work["ema_cross_down"] = (work["ema9"] < work["ema21"]) & (prev_ema9 >= prev_ema21)

    both_green = (work["st1_dir"] == 1) & (work["st2_dir"] == 1) & (work["close"] > work["st1_val"]) & (work["close"] > work["st2_val"])
    both_red = (work["st1_dir"] == -1) & (work["st2_dir"] == -1) & (work["close"] < work["st1_val"]) & (work["close"] < work["st2_val"])

    work["buy_ce"] = work["ema_cross_up"] & both_green
    work["buy_pe"] = work["ema_cross_down"] & both_red
    return work


def evaluate_closed_candle(df: pd.DataFrame, cfg: Config, bar_index: int = -2) -> SpotSignal:
    """Evaluate the latest CLOSED 15-minute spot candle (index -2 during live polling)."""
    enriched = compute_indicators(df, cfg)
    row = enriched.iloc[bar_index]
    ts = str(enriched.index[bar_index])

    buy_ce = bool(row["buy_ce"])
    buy_pe = bool(row["buy_pe"])
    st1_green = int(row["st1_dir"]) == 1
    st2_green = int(row["st2_dir"]) == 1

    if buy_ce:
        reason = "EMA 9 crossed above EMA 21 AND SuperTrend (21,1) & (14,2) are GREEN"
    elif buy_pe:
        reason = "EMA 9 crossed below EMA 21 AND SuperTrend (21,1) & (14,2) are RED"
    else:
        reason = "No fresh EMA 9/21 crossover with dual SuperTrend confirmation"

    return SpotSignal(
        candle_time=ts,
        spot_close=round(float(row["close"]), 2),
        ema9=round(float(row["ema9"]), 2),
        ema21=round(float(row["ema21"]), 2),
        st1_value=round(float(row["st1_val"]), 2),
        st1_green=st1_green,
        st2_value=round(float(row["st2_val"]), 2),
        st2_green=st2_green,
        buy_ce=buy_ce,
        buy_pe=buy_pe,
        reason=reason,
    )
