"""Market Regime Classifier & Option Buying Entry Gate for NIFTY 50 (15m Spot).

Deterministic quantitative classifier evaluating 15-minute NIFTY50-INDEX spot
candles to separate Trending sessions from Sideways/Choppy sessions before
allowing ATM Call (CE) or Put (PE) option buying entries.

Output Regimes:
    - "TRENDING_BULLISH"
    - "TRENDING_BEARISH"
    - "SIDEWAYS_NO_TRADE"

Indicators Evaluated (pandas & pandas_ta with pure-pandas fallbacks):
    1. ADX (Period = 14) + Directional Movement (+DI / -DI) & 3-candle slope
    2. Opening Range Breakout (ORB) — First 30 minutes (09:15 to 09:45 AM IST)
    3. EMA 9 & EMA 21 Percentage Spread, Crossover Count (10 bars) & Slope
    4. Central Pivot Range (CPR: P, BC, TC width %) & Previous Day Range (PDH/PDL)
    5. ATR (Period = 14) Expansion vs ATR_SMA_20

Master Gate & Strategy Integration:
    - is_market_tradable(df) -> tuple[bool, str, str]
    - evaluate_option_entry_gate(df) -> OptionEntryGateResult
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
import logging
from typing import Literal
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd

try:
    import pandas_ta as ta  # type: ignore
    HAS_PANDAS_TA = True
except ImportError:
    HAS_PANDAS_TA = False

IST = ZoneInfo("Asia/Kolkata")
RegimeLabel = Literal["TRENDING_BULLISH", "TRENDING_BEARISH", "SIDEWAYS_NO_TRADE"]
GateAction = Literal["BUY_CE", "BUY_PE", "WAIT", "BLOCKED_SIDEWAYS"]

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class RegimeConfig:
    """Deterministic thresholds for NIFTY 50 15-minute regime classification."""

    adx_period: int = 14
    adx_sideways_max: float = 20.0
    adx_trending_min: float = 22.0
    adx_slope_bars: int = 3

    ema_fast: int = 9
    ema_slow: int = 21
    ema_spread_min_pct: float = 0.05
    ema_cross_lookback: int = 10
    ema_cross_chop_min: int = 2

    orb_start_hhmm: str = "09:15"
    orb_end_hhmm: str = "09:45"
    orb_sideways_eval_hhmm: str = "10:00"

    cpr_wide_pct: float = 0.35
    cpr_narrow_pct: float = 0.25

    atr_period: int = 14
    atr_sma_period: int = 20

    st1_period: int = 21
    st1_multiplier: float = 1.0
    st2_period: int = 14
    st2_multiplier: float = 2.0


@dataclass(frozen=True)
class RegimeAssessment:
    """Detailed diagnostic snapshot produced by classify_market_regime()."""

    candle_time: str
    close: float
    regime: RegimeLabel
    tradable: bool
    reason_summary: str

    # Deterministic scoring
    sideways_score: int
    bullish_score: int
    bearish_score: int

    # 1. ADX(14)
    adx: float
    dmp: float
    dmn: float
    adx_rising: bool
    adx_sloping_down: bool

    # 2. 30-min ORB (09:15 - 09:45 IST)
    orb_high: float | None
    orb_low: float | None
    orb_status: str

    # 3. EMA 9 / EMA 21
    ema9: float
    ema21: float
    ema_spread_pct: float
    ema_cross_count: int

    # 4. CPR & Previous Day Range
    pivot: float | None
    bc: float | None
    tc: float | None
    cpr_width_pct: float | None
    pdh: float | None
    pdl: float | None
    inside_prev_day_range: bool | None

    # 5. ATR(14) Expansion
    atr14: float
    atr_sma20: float
    atr_expanding: bool

    def to_dict(self) -> dict[str, object]:
        return asdict(self)


@dataclass(frozen=True)
class OptionEntryGateResult:
    """Combined Regime Gate + EMA 9/21 + Dual SuperTrend entry decision."""

    allowed: bool
    action: GateAction
    regime: RegimeLabel
    candle_time: str
    spot_close: float
    ema9: float
    ema21: float
    st1_green: bool
    st2_green: bool
    reason_summary: str
    assessment: RegimeAssessment


# ---------------------------------------------------------------------------
# Pure-pandas fallback implementations (only used if pandas_ta is missing)
# ---------------------------------------------------------------------------

def _wilder_rma(series: pd.Series, length: int) -> pd.Series:
    return series.ewm(alpha=1.0 / length, min_periods=length, adjust=False).mean()


def _fallback_atr(df: pd.DataFrame, length: int = 14) -> pd.Series:
    prev_close = df["close"].shift(1)
    tr = pd.concat(
        [
            df["high"] - df["low"],
            (df["high"] - prev_close).abs(),
            (df["low"] - prev_close).abs(),
        ],
        axis=1,
    ).max(axis=1)
    return _wilder_rma(tr, length)


def _fallback_adx(df: pd.DataFrame, length: int = 14) -> tuple[pd.Series, pd.Series, pd.Series]:
    up_move = df["high"].diff()
    down_move = -df["low"].diff()

    plus_dm = pd.Series(
        np.where((up_move > down_move) & (up_move > 0), up_move, 0.0),
        index=df.index,
        dtype=float,
    )
    minus_dm = pd.Series(
        np.where((down_move > up_move) & (down_move > 0), down_move, 0.0),
        index=df.index,
        dtype=float,
    )

    atr = _fallback_atr(df, length).replace(0.0, np.nan)
    dmp = 100.0 * _wilder_rma(plus_dm, length) / atr
    dmn = 100.0 * _wilder_rma(minus_dm, length) / atr
    denom = (dmp + dmn).replace(0.0, np.nan)
    dx = 100.0 * (dmp - dmn).abs() / denom
    adx = _wilder_rma(dx.fillna(0.0), length)
    return adx, dmp, dmn


def _fallback_supertrend(
    df: pd.DataFrame, length: int, multiplier: float
) -> tuple[pd.Series, pd.Series]:
    atr = _fallback_atr(df, length).bfill()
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
            if (
                upper_basic.iloc[i] < upper.iloc[i - 1]
                or close.iloc[i - 1] > upper.iloc[i - 1]
            )
            else upper.iloc[i - 1]
        )
        lower.iloc[i] = (
            lower_basic.iloc[i]
            if (
                lower_basic.iloc[i] > lower.iloc[i - 1]
                or close.iloc[i - 1] < lower.iloc[i - 1]
            )
            else lower.iloc[i - 1]
        )
        if direction.iloc[i - 1] == 1:
            direction.iloc[i] = -1 if close.iloc[i] < lower.iloc[i] else 1
        else:
            direction.iloc[i] = 1 if close.iloc[i] > upper.iloc[i] else -1
        st.iloc[i] = lower.iloc[i] if direction.iloc[i] == 1 else upper.iloc[i]

    return st, direction


# ---------------------------------------------------------------------------
# DataFrame Normalization & Indicator Computation
# ---------------------------------------------------------------------------

def _prepare_spot_dataframe(df: pd.DataFrame) -> pd.DataFrame:
    """Standardize OHLCV columns and ensure a sorted IST DatetimeIndex."""
    if df is None or df.empty:
        raise ValueError("Input DataFrame is empty; cannot classify market regime.")

    work = df.copy()
    if isinstance(work.columns, pd.MultiIndex):
        work.columns = [str(col[0]).strip().lower() for col in work.columns]
    else:
        work.columns = [str(col).strip().lower() for col in work.columns]

    if not isinstance(work.index, pd.DatetimeIndex):
        ts_col = next(
            (c for c in ("datetime", "timestamp", "time", "date") if c in work.columns),
            None,
        )
        if ts_col is None:
            raise ValueError(
                "DataFrame must have a DatetimeIndex or a 'datetime'/'timestamp'/'time' column."
            )
        work.index = pd.to_datetime(work[ts_col])

    if work.index.tz is None:
        work.index = work.index.tz_localize(IST)
    else:
        work.index = work.index.tz_convert(IST)

    required = ("open", "high", "low", "close")
    missing = [c for c in required if c not in work.columns]
    if missing:
        raise ValueError(f"Missing required OHLC columns: {missing}")

    for col in required:
        work[col] = pd.to_numeric(work[col], errors="coerce")
    if "volume" in work.columns:
        work["volume"] = pd.to_numeric(work["volume"], errors="coerce").fillna(0.0)
    else:
        work["volume"] = 0.0

    work = work.dropna(subset=list(required)).sort_index()
    return work


def compute_regime_indicators(
    df: pd.DataFrame, cfg: RegimeConfig | None = None
) -> pd.DataFrame:
    """Attach ADX(14), EMA 9/21, EMA spread & cross count, ATR(14) & ATR_SMA_20."""
    cfg = cfg or RegimeConfig()
    work = _prepare_spot_dataframe(df)

    if HAS_PANDAS_TA:
        adx_df = ta.adx(work["high"], work["low"], work["close"], length=cfg.adx_period)
        adx_col = f"ADX_{cfg.adx_period}"
        dmp_col = f"DMP_{cfg.adx_period}"
        dmn_col = f"DMN_{cfg.adx_period}"
        work["adx"] = adx_df[adx_col]
        work["dmp"] = adx_df[dmp_col]
        work["dmn"] = adx_df[dmn_col]

        work["ema9"] = ta.ema(work["close"], length=cfg.ema_fast)
        work["ema21"] = ta.ema(work["close"], length=cfg.ema_slow)
        work["atr14"] = ta.atr(
            work["high"], work["low"], work["close"], length=cfg.atr_period
        )
    else:
        work["adx"], work["dmp"], work["dmn"] = _fallback_adx(work, cfg.adx_period)
        work["ema9"] = work["close"].ewm(span=cfg.ema_fast, adjust=False).mean()
        work["ema21"] = work["close"].ewm(span=cfg.ema_slow, adjust=False).mean()
        work["atr14"] = _fallback_atr(work, cfg.atr_period)

    work["atr_sma20"] = (
        work["atr14"].rolling(cfg.atr_sma_period, min_periods=5).mean()
    )
    work["ema_spread_pct"] = (
        (work["ema9"] - work["ema21"]).abs() / work["close"].replace(0.0, np.nan)
    ) * 100.0

    diff_sign = np.sign((work["ema9"] - work["ema21"]).fillna(0.0))
    prev_sign = diff_sign.shift(1).fillna(diff_sign)
    work["ema_cross_event"] = (diff_sign != 0) & (prev_sign != 0) & (diff_sign != prev_sign)
    work["ema_cross_count"] = (
        work["ema_cross_event"]
        .astype(int)
        .rolling(cfg.ema_cross_lookback, min_periods=1)
        .sum()
    )

    return work


# ---------------------------------------------------------------------------
# Session Structural Helpers (ORB & Previous-Day CPR / Range)
# ---------------------------------------------------------------------------

def _compute_orb_levels(
    work: pd.DataFrame, pos: int, cfg: RegimeConfig
) -> tuple[float | None, float | None, str]:
    """Capture 09:15–09:45 AM IST 30-min ORB_High & ORB_Low for the active session."""
    current_ts = work.index[pos]
    session_date = current_ts.date()
    session_df = work.iloc[: pos + 1]
    session_df = session_df[session_df.index.date == session_date]

    if session_df.empty:
        return None, None, "NO_SESSION_DATA"

    hhmm_series = session_df.index.strftime("%H:%M")
    orb_window = session_df[
        (hhmm_series >= cfg.orb_start_hhmm) & (hhmm_series < cfg.orb_end_hhmm)
    ]

    # If feed starts slightly offset, fall back to the first 2 candles of the session
    if len(orb_window) < 2 and len(session_df) >= 2:
        orb_window = session_df.iloc[:2]

    if len(orb_window) < 2:
        return None, None, "ORB_FORMING"

    orb_high = round(float(orb_window["high"].max()), 2)
    orb_low = round(float(orb_window["low"].min()), 2)

    close_curr = float(work["close"].iloc[pos])
    close_prev = float(work["close"].iloc[pos - 1]) if pos >= 1 else close_curr
    curr_hhmm = current_ts.strftime("%H:%M")

    # Check sustained breakout above ORB_High or below ORB_Low
    if close_curr > orb_high:
        sustained = (
            close_prev > orb_high
            or (close_curr - orb_high) / max(1.0, orb_high) >= 0.0002
        )
        status = "SUSTAINED_ABOVE_ORB" if sustained else "TESTING_ORB_HIGH"
    elif close_curr < orb_low:
        sustained = (
            close_prev < orb_low
            or (orb_low - close_curr) / max(1.0, orb_low) >= 0.0002
        )
        status = "SUSTAINED_BELOW_ORB" if sustained else "TESTING_ORB_LOW"
    elif curr_hhmm >= cfg.orb_sideways_eval_hhmm:
        status = "INSIDE_ORB_AFTER_10AM"
    else:
        status = "INSIDE_ORB_EARLY"

    return orb_high, orb_low, status


def _compute_cpr_and_prev_range(
    work: pd.DataFrame, pos: int
) -> tuple[float | None, float | None, float | None, float | None, float | None, float | None, bool | None]:
    """Compute Daily Pivot, BC, TC, CPR Width % and PDH/PDL from previous session."""
    current_date = work.index[pos].date()
    prior_df = work[work.index.date < current_date]
    if prior_df.empty:
        return None, None, None, None, None, None, None

    prev_date = prior_df.index.date[-1]
    prev_day = prior_df[prior_df.index.date == prev_date]
    if prev_day.empty:
        return None, None, None, None, None, None, None

    pdh = round(float(prev_day["high"].max()), 2)
    pdl = round(float(prev_day["low"].min()), 2)
    pdc = round(float(prev_day["close"].iloc[-1]), 2)

    pivot = round((pdh + pdl + pdc) / 3.0, 2)
    bc_raw = (pdh + pdl) / 2.0
    tc_raw = 2.0 * pivot - bc_raw
    bc = round(min(bc_raw, tc_raw), 2)
    tc = round(max(bc_raw, tc_raw), 2)
    cpr_width_pct = round((abs(tc - bc) / pivot) * 100.0, 4) if pivot > 0 else None

    close_curr = float(work["close"].iloc[pos])
    inside_pdr = pdl <= close_curr <= pdh

    return pivot, bc, tc, cpr_width_pct, pdh, pdl, inside_pdr


# ---------------------------------------------------------------------------
# Deterministic Regime Scoring Engine
# ---------------------------------------------------------------------------

def classify_market_regime(
    df: pd.DataFrame,
    bar_index: int = -1,
    cfg: RegimeConfig | None = None,
) -> RegimeAssessment:
    """Evaluate 15m NIFTY 50 spot data and classify TRENDING vs SIDEWAYS regime."""
    cfg = cfg or RegimeConfig()
    enriched = compute_regime_indicators(df, cfg)
    n = len(enriched)

    pos = bar_index if bar_index >= 0 else n + bar_index
    if pos < 0 or pos >= n:
        raise IndexError(f"bar_index {bar_index} out of bounds for DataFrame of length {n}.")

    row = enriched.iloc[pos]
    ts_str = enriched.index[pos].strftime("%Y-%m-%d %H:%M IST")
    close_val = round(float(row["close"]), 2)

    if pos < max(cfg.adx_period, cfg.ema_slow) or pd.isna(row["adx"]) or pd.isna(row["ema21"]):
        return RegimeAssessment(
            candle_time=ts_str,
            close=close_val,
            regime="SIDEWAYS_NO_TRADE",
            tradable=False,
            reason_summary="Blocked: Insufficient warmup candles for ADX(14)/EMA(21)",
            sideways_score=5,
            bullish_score=0,
            bearish_score=0,
            adx=0.0,
            dmp=0.0,
            dmn=0.0,
            adx_rising=False,
            adx_sloping_down=False,
            orb_high=None,
            orb_low=None,
            orb_status="WARMUP",
            ema9=close_val,
            ema21=close_val,
            ema_spread_pct=0.0,
            ema_cross_count=0,
            pivot=None,
            bc=None,
            tc=None,
            cpr_width_pct=None,
            pdh=None,
            pdl=None,
            inside_prev_day_range=None,
            atr14=0.0,
            atr_sma20=0.0,
            atr_expanding=False,
        )

    # Read indicator values safely
    adx_curr = float(row["adx"])
    adx_prev1 = float(enriched["adx"].iloc[pos - 1]) if pos >= 1 and not pd.isna(enriched["adx"].iloc[pos - 1]) else adx_curr
    adx_prev2 = float(enriched["adx"].iloc[pos - 2]) if pos >= 2 and not pd.isna(enriched["adx"].iloc[pos - 2]) else adx_prev1
    dmp_curr = float(row["dmp"]) if not pd.isna(row["dmp"]) else 0.0
    dmn_curr = float(row["dmn"]) if not pd.isna(row["dmn"]) else 0.0

    adx_sloping_down = (adx_curr < adx_prev1 < adx_prev2) or (
        adx_curr < adx_prev1 and adx_curr < adx_prev2
    )
    adx_rising = adx_curr > adx_prev1 and adx_curr >= adx_prev2

    ema9_curr = float(row["ema9"])
    ema21_curr = float(row["ema21"])
    ema9_prev2 = float(enriched["ema9"].iloc[pos - 2]) if pos >= 2 else ema9_curr
    ema21_prev2 = float(enriched["ema21"].iloc[pos - 2]) if pos >= 2 else ema21_curr
    ema9_slope = ema9_curr - ema9_prev2
    ema21_slope = ema21_curr - ema21_prev2
    ema_spread_pct = float(row["ema_spread_pct"]) if not pd.isna(row["ema_spread_pct"]) else 0.0
    ema_cross_count = int(row["ema_cross_count"]) if not pd.isna(row["ema_cross_count"]) else 0

    atr14_curr = float(row["atr14"]) if not pd.isna(row["atr14"]) else 0.0
    atr_sma20_curr = float(row["atr_sma20"]) if not pd.isna(row["atr_sma20"]) else atr14_curr
    atr_expanding = atr14_curr > atr_sma20_curr

    orb_high, orb_low, orb_status = _compute_orb_levels(enriched, pos, cfg)
    pivot, bc, tc, cpr_width_pct, pdh, pdl, inside_pdr = _compute_cpr_and_prev_range(
        enriched, pos
    )

    sideways_score = 0
    bullish_score = 0
    bearish_score = 0
    sideways_reasons: list[str] = []
    bull_reasons: list[str] = []
    bear_reasons: list[str] = []

    # 1. ADX(14) Evaluation
    if adx_curr < cfg.adx_sideways_max or adx_sloping_down:
        if adx_curr < cfg.adx_sideways_max:
            sideways_score += 3
            sideways_reasons.append(f"ADX {adx_curr:.1f} < {cfg.adx_sideways_max:.0f}")
        if adx_sloping_down:
            sideways_score += 2
            sideways_reasons.append(
                f"ADX falling 3-bar ({adx_prev2:.1f}->{adx_prev1:.1f}->{adx_curr:.1f})"
            )
    elif adx_curr >= cfg.adx_trending_min and adx_rising:
        if dmp_curr >= dmn_curr:
            bullish_score += 3
            bull_reasons.append(f"ADX {adx_curr:.1f} rising (+DI {dmp_curr:.1f} > -DI {dmn_curr:.1f})")
        else:
            bearish_score += 3
            bear_reasons.append(f"ADX {adx_curr:.1f} rising (-DI {dmn_curr:.1f} > +DI {dmp_curr:.1f})")
    elif adx_rising and adx_curr >= cfg.adx_sideways_max:
        if dmp_curr >= dmn_curr:
            bullish_score += 1
        else:
            bearish_score += 1

    # 2. 30-Min Opening Range Breakout (09:15 - 09:45 AM IST)
    if orb_status == "INSIDE_ORB_AFTER_10AM" and orb_high is not None and orb_low is not None:
        sideways_score += 2
        sideways_reasons.append(f"Price inside 30-min ORB [{orb_low:.1f}-{orb_high:.1f}]")
    elif orb_status == "SUSTAINED_ABOVE_ORB" and orb_high is not None:
        bullish_score += 3
        bull_reasons.append(f"Sustained close > ORB_High {orb_high:.1f}")
    elif orb_status == "SUSTAINED_BELOW_ORB" and orb_low is not None:
        bearish_score += 3
        bear_reasons.append(f"Sustained close < ORB_Low {orb_low:.1f}")

    # 3. EMA 9 / EMA 21 Separation, Cross Count & Slope
    if ema_cross_count >= cfg.ema_cross_chop_min or ema_spread_pct < cfg.ema_spread_min_pct:
        if ema_cross_count >= cfg.ema_cross_chop_min:
            sideways_score += 2
            sideways_reasons.append(f"{ema_cross_count} EMA9/21 crosses in {cfg.ema_cross_lookback} bars")
        if ema_spread_pct < cfg.ema_spread_min_pct:
            sideways_score += 2
            sideways_reasons.append(f"Flat EMA spread {ema_spread_pct:.3f}% < {cfg.ema_spread_min_pct:.2f}%")
    else:
        if ema9_curr > ema21_curr and ema9_slope > 0 and ema21_slope >= 0:
            bullish_score += 2
            bull_reasons.append(f"EMA9 > EMA21 rising (spread {ema_spread_pct:.2f}%)")
        elif ema9_curr < ema21_curr and ema9_slope < 0 and ema21_slope <= 0:
            bearish_score += 2
            bear_reasons.append(f"EMA9 < EMA21 falling (spread {ema_spread_pct:.2f}%)")

    # 4. CPR Width & Previous Day Range Filter
    if cpr_width_pct is not None:
        if cpr_width_pct > cfg.cpr_wide_pct:
            sideways_score += 2
            sideways_reasons.append(f"Wide CPR {cpr_width_pct:.2f}% > {cfg.cpr_wide_pct:.2f}%")
        elif cpr_width_pct <= cfg.cpr_narrow_pct:
            if ema9_curr > ema21_curr:
                bullish_score += 1
            elif ema9_curr < ema21_curr:
                bearish_score += 1

    if inside_pdr is True and pdl is not None and pdh is not None:
        sideways_score += 1
        if bc is not None and tc is not None and bc <= close_val <= tc:
            sideways_score += 1
            sideways_reasons.append(f"Trapped in CPR [{bc:.1f}-{tc:.1f}] & PDR")
        else:
            sideways_reasons.append(f"Inside Prev Day Range [{pdl:.1f}-{pdh:.1f}]")
    elif pdh is not None and close_val > pdh:
        bullish_score += 2
        bull_reasons.append(f"Breakout above PDH {pdh:.1f}")
    elif pdl is not None and close_val < pdl:
        bearish_score += 2
        bear_reasons.append(f"Breakdown below PDL {pdl:.1f}")

    # 5. ATR(14) Volatility Expansion
    if atr_expanding:
        if bullish_score >= bearish_score and ema9_curr >= ema21_curr:
            bullish_score += 2
            bull_reasons.append(f"ATR(14) {atr14_curr:.1f} > SMA20 {atr_sma20_curr:.1f}")
        elif bearish_score > bullish_score and ema9_curr <= ema21_curr:
            bearish_score += 2
            bear_reasons.append(f"ATR(14) {atr14_curr:.1f} > SMA20 {atr_sma20_curr:.1f}")
    else:
        sideways_score += 1
        sideways_reasons.append(f"ATR contracting ({atr14_curr:.1f} <= {atr_sma20_curr:.1f})")

    # Hard sideways chop vetoes + final deterministic decision
    hard_chop_veto = (
        adx_curr < cfg.adx_sideways_max
        and (
            orb_status == "INSIDE_ORB_AFTER_10AM"
            or ema_cross_count >= cfg.ema_cross_chop_min
            or ema_spread_pct < cfg.ema_spread_min_pct
        )
    )

    best_trend_score = max(bullish_score, bearish_score)
    if hard_chop_veto or sideways_score >= best_trend_score or best_trend_score < 4:
        regime: RegimeLabel = "SIDEWAYS_NO_TRADE"
        tradable = False
        detail = " & ".join(sideways_reasons[:3]) if sideways_reasons else "Low directional conviction"
        reason_summary = f"Blocked: {detail}"
    elif bullish_score >= bearish_score + 2 and close_val >= ema21_curr:
        regime = "TRENDING_BULLISH"
        tradable = True
        reason_summary = "Trending Bullish: " + " | ".join(bull_reasons[:4])
    elif bearish_score >= bullish_score + 2 and close_val <= ema21_curr:
        regime = "TRENDING_BEARISH"
        tradable = True
        reason_summary = "Trending Bearish: " + " | ".join(bear_reasons[:4])
    else:
        regime = "SIDEWAYS_NO_TRADE"
        tradable = False
        detail = " & ".join(sideways_reasons[:2]) if sideways_reasons else "Mixed bull/bear trend scores"
        reason_summary = f"Blocked: {detail}"

    return RegimeAssessment(
        candle_time=ts_str,
        close=close_val,
        regime=regime,
        tradable=tradable,
        reason_summary=reason_summary,
        sideways_score=sideways_score,
        bullish_score=bullish_score,
        bearish_score=bearish_score,
        adx=round(adx_curr, 2),
        dmp=round(dmp_curr, 2),
        dmn=round(dmn_curr, 2),
        adx_rising=adx_rising,
        adx_sloping_down=adx_sloping_down,
        orb_high=orb_high,
        orb_low=orb_low,
        orb_status=orb_status,
        ema9=round(ema9_curr, 2),
        ema21=round(ema21_curr, 2),
        ema_spread_pct=round(ema_spread_pct, 4),
        ema_cross_count=ema_cross_count,
        pivot=pivot,
        bc=bc,
        tc=tc,
        cpr_width_pct=cpr_width_pct,
        pdh=pdh,
        pdl=pdl,
        inside_prev_day_range=inside_pdr,
        atr14=round(atr14_curr, 2),
        atr_sma20=round(atr_sma20_curr, 2),
        atr_expanding=atr_expanding,
    )


# ---------------------------------------------------------------------------
# Master Gate & Strategy Integration Rules
# ---------------------------------------------------------------------------

def is_market_tradable(
    df: pd.DataFrame,
    bar_index: int = -1,
    cfg: RegimeConfig | None = None,
) -> tuple[bool, str, str]:
    """Master boolean gate: returns (True/False, Regime_Label, Reason_Summary)."""
    assessment = classify_market_regime(df, bar_index=bar_index, cfg=cfg)
    if not assessment.tradable:
        logger.info("[%s] %s -> %s", assessment.candle_time, assessment.regime, assessment.reason_summary)
    return assessment.tradable, assessment.regime, assessment.reason_summary


def evaluate_option_entry_gate(
    df: pd.DataFrame,
    bar_index: int = -2,
    cfg: RegimeConfig | None = None,
) -> OptionEntryGateResult:
    """Gate EMA 9/21 + SuperTrend(21,1) & SuperTrend(14,2) option buying entries.

    Rules:
        - BUY_CE allowed only if Regime == "TRENDING_BULLISH" AND EMA 9 > EMA 21
          AND SuperTrend(21,1) & SuperTrend(14,2) are Green.
        - BUY_PE allowed only if Regime == "TRENDING_BEARISH" AND EMA 9 < EMA 21
          AND SuperTrend(21,1) & SuperTrend(14,2) are Red.
        - SIDEWAYS_NO_TRADE blocks all new CE/PE entries and logs the exact reason.
    """
    cfg = cfg or RegimeConfig()
    work = _prepare_spot_dataframe(df)
    n = len(work)
    pos = bar_index if bar_index >= 0 else n + bar_index

    if HAS_PANDAS_TA:
        st1 = ta.supertrend(
            work["high"], work["low"], work["close"],
            length=cfg.st1_period, multiplier=cfg.st1_multiplier,
        )
        st2 = ta.supertrend(
            work["high"], work["low"], work["close"],
            length=cfg.st2_period, multiplier=cfg.st2_multiplier,
        )
        st1_dir_col = [c for c in st1.columns if c.startswith("SUPERTd_")][0]
        st2_dir_col = [c for c in st2.columns if c.startswith("SUPERTd_")][0]
        st1_dir = st1[st1_dir_col].astype(int)
        st2_dir = st2[st2_dir_col].astype(int)
    else:
        _, st1_dir = _fallback_supertrend(work, cfg.st1_period, cfg.st1_multiplier)
        _, st2_dir = _fallback_supertrend(work, cfg.st2_period, cfg.st2_multiplier)

    assessment = classify_market_regime(work, bar_index=pos, cfg=cfg)
    st1_green = int(st1_dir.iloc[pos]) == 1
    st2_green = int(st2_dir.iloc[pos]) == 1

    if assessment.regime == "SIDEWAYS_NO_TRADE":
        logger.warning("[%s] %s", assessment.candle_time, assessment.reason_summary)
        return OptionEntryGateResult(
            allowed=False,
            action="BLOCKED_SIDEWAYS",
            regime=assessment.regime,
            candle_time=assessment.candle_time,
            spot_close=assessment.close,
            ema9=assessment.ema9,
            ema21=assessment.ema21,
            st1_green=st1_green,
            st2_green=st2_green,
            reason_summary=assessment.reason_summary,
            assessment=assessment,
        )

    if (
        assessment.regime == "TRENDING_BULLISH"
        and assessment.ema9 > assessment.ema21
        and st1_green
        and st2_green
    ):
        reason = (
            f"BUY ATM CE Allowed: {assessment.reason_summary} | "
            f"EMA9 {assessment.ema9:.1f} > EMA21 {assessment.ema21:.1f} & Both ST Green"
        )
        return OptionEntryGateResult(
            allowed=True,
            action="BUY_CE",
            regime=assessment.regime,
            candle_time=assessment.candle_time,
            spot_close=assessment.close,
            ema9=assessment.ema9,
            ema21=assessment.ema21,
            st1_green=st1_green,
            st2_green=st2_green,
            reason_summary=reason,
            assessment=assessment,
        )

    if (
        assessment.regime == "TRENDING_BEARISH"
        and assessment.ema9 < assessment.ema21
        and (not st1_green)
        and (not st2_green)
    ):
        reason = (
            f"BUY ATM PE Allowed: {assessment.reason_summary} | "
            f"EMA9 {assessment.ema9:.1f} < EMA21 {assessment.ema21:.1f} & Both ST Red"
        )
        return OptionEntryGateResult(
            allowed=True,
            action="BUY_PE",
            regime=assessment.regime,
            candle_time=assessment.candle_time,
            spot_close=assessment.close,
            ema9=assessment.ema9,
            ema21=assessment.ema21,
            st1_green=st1_green,
            st2_green=st2_green,
            reason_summary=reason,
            assessment=assessment,
        )

    wait_reason = (
        f"Wait ({assessment.regime}): Trend confirmed, awaiting EMA 9/21 & "
        f"ST({cfg.st1_period},{cfg.st1_multiplier:g})/ST({cfg.st2_period},{cfg.st2_multiplier:g}) alignment"
    )
    return OptionEntryGateResult(
        allowed=False,
        action="WAIT",
        regime=assessment.regime,
        candle_time=assessment.candle_time,
        spot_close=assessment.close,
        ema9=assessment.ema9,
        ema21=assessment.ema21,
        st1_green=st1_green,
        st2_green=st2_green,
        reason_summary=wait_reason,
        assessment=assessment,
    )
