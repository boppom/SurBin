"""Placeholder Data-Fetching Layer (yfinance + live weekly option chain, ready for FYERS API v3)."""

from datetime import date, datetime, timedelta
import json
import math
import urllib.request
from zoneinfo import ZoneInfo

import pandas as pd
import yfinance as yf

from config import Config

IST = ZoneInfo("Asia/Kolkata")


def calculate_atm_strike(spot_price: float, step: int = 50) -> int:
    """Round NIFTY 50 spot price to nearest 50-point strike (e.g. 26150 -> 26150)."""
    return int(round(spot_price / step) * step)


def get_weekly_expiry_date(
    ref_dt: datetime | None = None, week_offset: int = 0
) -> tuple[date, float]:
    """Return NSE NIFTY 50 Tuesday weekly expiry date and fractional days to expiry."""
    now = ref_dt.astimezone(IST) if ref_dt else datetime.now(IST)
    today = now.date()
    # NSE NIFTY 50 weekly & monthly expiry is Tuesday (weekday == 1)
    days_ahead = (1 - today.weekday()) % 7
    if days_ahead == 0 and (now.hour > 15 or (now.hour == 15 and now.minute >= 30)):
        days_ahead = 7
    expiry = today + timedelta(days=days_ahead + max(0, week_offset) * 7)
    expiry_close = datetime(expiry.year, expiry.month, expiry.day, 15, 30, tzinfo=IST)
    hours_left = max(1.0, (expiry_close - now).total_seconds() / 3600.0)
    return expiry, round(hours_left / 24.0, 3)


def format_option_label(
    strike: int,
    option_type: str,
    ref_dt: datetime | None = None,
    week_offset: int = 0,
) -> str:
    """Format readable ATM option label & weekly/monthly Fyers-style Tuesday expiry symbol."""
    expiry, _ = get_weekly_expiry_date(ref_dt, week_offset)
    yy = str(expiry.year)[-2:]
    is_monthly = (expiry + timedelta(days=7)).month != expiry.month
    if is_monthly:
        month_abbr = expiry.strftime("%b").upper()
        return f"NSE:NIFTY{yy}{month_abbr}{strike}{option_type}"

    m_codes = {1: "1", 2: "2", 3: "3", 4: "4", 5: "5", 6: "6", 7: "7", 8: "8", 9: "9", 10: "O", 11: "N", 12: "D"}
    return f"NSE:NIFTY{yy}{m_codes[expiry.month]}{expiry.day:02d}{strike}{option_type}"


def _norm_cdf(x: float) -> float:
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def estimate_weekly_option_price(
    spot_price: float,
    strike: int,
    option_type: str,
    dte_days: float,
    iv: float = 0.14,
) -> float:
    """Black-Scholes weekly-expiry option premium estimate based on remaining DTE."""
    t = max(dte_days, 0.08) / 365.0
    r = 0.04
    q = 0.012
    sigma = max(0.08, iv)
    sqrt_t = math.sqrt(t)
    d1 = (math.log(spot_price / strike) + (r - q + 0.5 * sigma * sigma) * t) / (sigma * sqrt_t)
    d2 = d1 - sigma * sqrt_t

    if option_type == "CE":
        price = spot_price * math.exp(-q * t) * _norm_cdf(d1) - strike * math.exp(-r * t) * _norm_cdf(d2)
    else:
        price = strike * math.exp(-r * t) * _norm_cdf(-d2) - spot_price * math.exp(-q * t) * _norm_cdf(-d1)

    return round(max(1.0, price), 2)


def fetch_live_weekly_option_ltp(
    strike: int,
    option_type: str,
    expiry_week_offset: int = 0,
) -> float | None:
    """Fetch live exchange weekly option LTP from public option chain before FYERS v3."""
    expiry_date, _ = get_weekly_expiry_date(week_offset=expiry_week_offset)
    url = (
        "https://groww.in/v1/api/option_chain_service/v1/option_chain/derivatives/nifty"
        f"?expiry={expiry_date.strftime('%Y-%m-%d')}"
    )
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Mozilla/5.0", "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        for row in data.get("optionChain", {}).get("optionChains", []):
            raw_strike = int(row.get("strikePrice", 0))
            clean_strike = raw_strike // 100 if raw_strike > 100000 else raw_strike
            if clean_strike == strike:
                node = row.get("callOption" if option_type == "CE" else "putOption") or {}
                ltp = node.get("ltp")
                if isinstance(ltp, (int, float)) and ltp > 0:
                    return round(float(ltp), 2)
    except Exception:
        return None
    return None


def fetch_live_candles(cfg: Config, lookback_days: str = "7d") -> pd.DataFrame:
    """Fetch 15-minute NIFTY 50 spot OHLC candles.

    Current Mode: yfinance (^NSEI) for testing without broker keys.
    FYERS API v3 Drop-In Replacement:
        data = {
            "symbol": cfg.spot_symbol_fyers,
            "resolution": "15",
            "date_format": "1",
            "range_from": from_date,
            "range_to": to_date,
            "cont_flag": "1",
        }
        resp = fyers.history(data=data)
        df = pd.DataFrame(resp["candles"], columns=["epoch", "open", "high", "low", "close", "volume"])
    """
    raw = yf.download(
        cfg.spot_symbol_yf,
        period=lookback_days,
        interval=cfg.timeframe,
        progress=False,
        auto_adjust=False,
    )
    if raw is None or raw.empty:
        raise RuntimeError(f"No 15m spot candles returned for {cfg.spot_symbol_yf}")

    if isinstance(raw.columns, pd.MultiIndex):
        raw.columns = [col[0].lower() for col in raw.columns]
    else:
        raw.columns = [str(col).lower() for col in raw.columns]

    df = raw[["open", "high", "low", "close", "volume"]].dropna().copy()
    if df.index.tz is None:
        df.index = df.index.tz_localize("UTC").tz_convert(IST)
    else:
        df.index = df.index.tz_convert(IST)
    return df


def fetch_option_ltp(
    option_symbol: str,
    option_type: str,
    spot_price: float,
    entry_spot: float | None = None,
    entry_option_price: float | None = None,
    cfg: Config | None = None,
) -> float:
    """Fetch live weekly ATM option LTP (with delta/Black-Scholes fallback).

    FYERS API v3 Drop-In Replacement:
        resp = fyers.quotes(data={"symbols": option_symbol})
        return float(resp["d"][0]["v"]["lp"])
    """
    strike = calculate_atm_strike(spot_price, cfg.strike_step if cfg else 50)
    week_offset = cfg.expiry_week_offset if cfg else 0

    if entry_spot is None or entry_option_price is None:
        live_ltp = fetch_live_weekly_option_ltp(strike, option_type, week_offset)
        if live_ltp is not None:
            return live_ltp

    delta = cfg.simulated_option_delta if cfg else 0.55
    if entry_spot is not None and entry_option_price is not None:
        spot_move = (spot_price - entry_spot) if option_type == "CE" else (entry_spot - spot_price)
        return round(max(1.0, entry_option_price + spot_move * delta), 2)

    _, dte_days = get_weekly_expiry_date(week_offset=week_offset)
    iv = cfg.implied_volatility if cfg else 0.14
    return estimate_weekly_option_price(spot_price, strike, option_type, dte_days, iv)
