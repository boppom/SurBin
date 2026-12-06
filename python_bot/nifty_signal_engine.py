"""Real-Time NIFTY 50 15-Min Signal & Option TSL Alert Engine (Manual Execution)."""

from datetime import datetime
import time
from zoneinfo import ZoneInfo

from alerts_logger import (
    load_active_trade,
    log_alert_csv,
    save_active_trade,
    send_telegram_alert,
)
from config import Config
from data_feed import (
    calculate_atm_strike,
    fetch_live_candles,
    fetch_option_ltp,
    format_option_label,
)
from indicators import evaluate_closed_candle, get_latest_closed_bar_index
from market_regime_classifier import RegimeConfig, is_market_tradable
from tsl_manager import evaluate_option_risk

IST = ZoneInfo("Asia/Kolkata")


def in_entry_window(now: datetime, cfg: Config) -> bool:
    hhmm = now.strftime("%H:%M")
    return cfg.entry_start_hhmm <= hhmm <= cfg.entry_end_hhmm


def run_engine() -> None:
    cfg = Config()
    regime_cfg = RegimeConfig(
        ema_fast=cfg.ema_fast,
        ema_slow=cfg.ema_slow,
        st1_period=cfg.st1_period,
        st1_multiplier=cfg.st1_multiplier,
        st2_period=cfg.st2_period,
        st2_multiplier=cfg.st2_multiplier,
    )
    active_trade = load_active_trade(cfg)
    last_evaluated_candle: str = ""
    eod_reminded_date: str = ""

    print("=" * 68)
    print("NIFTY 50 15-Min Signal & Option TSL Alert Engine (Manual Execution)")
    print(f"Indicators : EMA {cfg.ema_fast}/{cfg.ema_slow} + ST({cfg.st1_period},{cfg.st1_multiplier}) & ST({cfg.st2_period},{cfg.st2_multiplier})")
    print(f"Option Risk: Initial SL -{cfg.option_sl_points}p | Breakeven +{cfg.breakeven_trigger_points}p | Trail +{cfg.trail_step_points}p | Target +{cfg.option_target_points}p")
    print(f"Trading Hrs: {cfg.entry_start_hhmm} - {cfg.entry_end_hhmm} IST | EOD Reminder: {cfg.eod_reminder_hhmm} IST")
    print("=" * 68)

    while True:
        try:
            now = datetime.now(IST)
            today_str = now.strftime("%Y-%m-%d")

            # 1. Fetch 15-minute spot candles & resolve latest CLOSED candle index
            df = fetch_live_candles(cfg)
            closed_idx = get_latest_closed_bar_index(df, now=now)
            signal = evaluate_closed_candle(df, cfg, bar_index=closed_idx)
            live_spot = round(float(df["close"].iloc[-1]), 2)

            # 2. Check 03:15 PM IST EOD Reminder if a trade is still open
            if (
                active_trade is not None
                and now.strftime("%H:%M") >= cfg.eod_reminder_hhmm
                and eod_reminded_date != today_str
            ):
                eod_reminded_date = today_str
                msg = (
                    f"<b>03:15 PM INTRADAY REMINDER</b>\n"
                    f"Close open position: <b>{active_trade['strike_label']}</b>\n"
                    f"Entry: ₹{active_trade['entry_price']:.2f} | Current TSL: ₹{active_trade['trailing_sl']:.2f}"
                )
                send_telegram_alert(msg, cfg)
                log_alert_csv(
                    "EOD_REMINDER",
                    active_trade["strike_label"],
                    active_trade["fyers_symbol"],
                    active_trade["option_type"],
                    live_spot,
                    float(active_trade.get("last_option_ltp", active_trade["entry_price"])),
                    float(active_trade["entry_price"]),
                    float(active_trade["trailing_sl"]),
                    float(active_trade["target_price"]),
                    0.0,
                    "03:15 PM IST intraday close reminder",
                    cfg,
                )

            # 3. Manage Active Trade on ATM Option Price (20-pt SL / T1 40 / T2 80 / 20p TSL / ST Reversal)
            if active_trade is not None:
                opt_ltp = fetch_option_ltp(
                    option_symbol=active_trade["fyers_symbol"],
                    option_type=active_trade["option_type"],
                    spot_price=live_spot,
                    entry_spot=float(active_trade["entry_spot"]),
                    entry_option_price=float(active_trade["entry_price"]),
                    cfg=cfg,
                )
                active_trade["last_option_ltp"] = opt_ltp

                tsl_res = evaluate_option_risk(
                    active_trade=active_trade,
                    current_option_price=opt_ltp,
                    st1_green=signal.st1_green,
                    cfg=cfg,
                )

                active_trade["high_since_entry"] = tsl_res.new_high_since_entry
                active_trade["trailing_sl"] = tsl_res.new_trailing_sl

                if tsl_res.exit_triggered:
                    msg = (
                        f"<b>{tsl_res.event_type}</b>\n"
                        f"{tsl_res.message}\n"
                        f"Spot: {live_spot} | Entry: ₹{active_trade['entry_price']:.2f} -> Exit: ₹{opt_ltp:.2f}"
                    )
                    send_telegram_alert(msg, cfg)
                    log_alert_csv(
                        tsl_res.event_type,
                        active_trade["strike_label"],
                        active_trade["fyers_symbol"],
                        active_trade["option_type"],
                        live_spot,
                        opt_ltp,
                        float(active_trade["entry_price"]),
                        float(active_trade["trailing_sl"]),
                        float(active_trade["target_price"]),
                        tsl_res.net_points,
                        tsl_res.message,
                        cfg,
                    )
                    active_trade = None
                    save_active_trade(None, cfg)
                else:
                    if tsl_res.target_milestone_hit:
                        active_trade["target_120_alerted"] = True
                    if tsl_res.event_type in ("TSL_UPDATE", "TARGET_2", "TARGET_120"):
                        send_telegram_alert(f"<b>{tsl_res.event_type}</b>\n{tsl_res.message}", cfg)
                        log_alert_csv(
                            tsl_res.event_type,
                            active_trade["strike_label"],
                            active_trade["fyers_symbol"],
                            active_trade["option_type"],
                            live_spot,
                            opt_ltp,
                            float(active_trade["entry_price"]),
                            float(active_trade["trailing_sl"]),
                            float(active_trade["target_price"]),
                            tsl_res.net_points,
                            tsl_res.message,
                            cfg,
                        )
                    save_active_trade(active_trade, cfg)

            # 4. Scan Closed 15m Spot Candle for New Entry (09:30 AM - 03:00 PM IST)
            if (
                active_trade is None
                and signal.candle_time != last_evaluated_candle
                and in_entry_window(now, cfg)
            ):
                last_evaluated_candle = signal.candle_time
                tradable, regime_label, regime_reason = is_market_tradable(
                    df, bar_index=closed_idx, cfg=regime_cfg
                )

                ce_allowed = signal.buy_ce and tradable and regime_label == "TRENDING_BULLISH"
                pe_allowed = signal.buy_pe and tradable and regime_label == "TRENDING_BEARISH"

                if not tradable:
                    print(
                        f"[{now.strftime('%H:%M:%S IST')}] REGIME BLOCKED ({regime_label}) | "
                        f"Candle {signal.candle_time} | {regime_reason}"
                    )
                    if signal.buy_ce or signal.buy_pe:
                        blocked_side = "CE" if signal.buy_ce else "PE"
                        log_alert_csv(
                            f"BLOCKED_{blocked_side}",
                            f"NIFTY {calculate_atm_strike(signal.spot_close, cfg.strike_step)} {blocked_side}",
                            "-",
                            blocked_side,
                            signal.spot_close,
                            0.0,
                            0.0,
                            0.0,
                            0.0,
                            0.0,
                            regime_reason,
                            cfg,
                        )
                elif ce_allowed or pe_allowed:
                    opt_type = "CE" if ce_allowed else "PE"
                    atm_strike = calculate_atm_strike(signal.spot_close, cfg.strike_step)
                    fyers_sym = format_option_label(atm_strike, opt_type, now)
                    strike_label = f"NIFTY {atm_strike} {opt_type}"

                    entry_opt_price = fetch_option_ltp(
                        option_symbol=fyers_sym,
                        option_type=opt_type,
                        spot_price=signal.spot_close,
                        cfg=cfg,
                    )
                    initial_sl = round(entry_opt_price - cfg.option_sl_points, 2)
                    target_price = round(entry_opt_price + cfg.option_target_points, 2)
                    qty = cfg.lot_size * cfg.lots
                    capital_req = round(entry_opt_price * qty, 2)
                    full_reason = f"{regime_label} | {regime_reason} | {signal.reason}"

                    active_trade = {
                        "is_open": True,
                        "entry_time": signal.candle_time,
                        "option_type": opt_type,
                        "atm_strike": atm_strike,
                        "strike_label": strike_label,
                        "fyers_symbol": fyers_sym,
                        "entry_spot": signal.spot_close,
                        "entry_price": entry_opt_price,
                        "high_since_entry": entry_opt_price,
                        "initial_sl": initial_sl,
                        "trailing_sl": initial_sl,
                        "target_price": target_price,
                        "target_120_alerted": False,
                        "last_option_ltp": entry_opt_price,
                    }
                    save_active_trade(active_trade, cfg)

                    msg = (
                        f"<b>BUY {opt_type} ALERT — {strike_label}</b>\n"
                        f"Regime: <b>{regime_label}</b>\n"
                        f"Symbol: <code>{fyers_sym}</code>\n"
                        f"Candle: {signal.candle_time} | Spot: {signal.spot_close}\n"
                        f"Option Entry: ₹{entry_opt_price:.2f} | Qty: {qty} (Cap: ₹{capital_req:,.2f})\n"
                        f"Initial SL (-{cfg.option_sl_points:.0f}p): ₹{initial_sl:.2f} | T1 (+{cfg.breakeven_trigger_points:.0f}p) | T2 (+{cfg.option_target_points:.0f}p): ₹{target_price:.2f}\n"
                        f"Logic: {full_reason}"
                    )
                    send_telegram_alert(msg, cfg)
                    log_alert_csv(
                        f"BUY_{opt_type}",
                        strike_label,
                        fyers_sym,
                        opt_type,
                        signal.spot_close,
                        entry_opt_price,
                        entry_opt_price,
                        initial_sl,
                        target_price,
                        0.0,
                        full_reason,
                        cfg,
                    )
                else:
                    print(
                        f"[{now.strftime('%H:%M:%S IST')}] Closed Candle {signal.candle_time} ({regime_label}) | "
                        f"Spot {signal.spot_close} | EMA9={signal.ema9} EMA21={signal.ema21} | "
                        f"ST1={'GREEN' if signal.st1_green else 'RED'} ST2={'GREEN' if signal.st2_green else 'RED'}"
                    )

        except KeyboardInterrupt:
            print("\nSignal engine stopped by user.")
            break
        except Exception as err:
            print(f"[WARN] Engine cycle error: {err}")

        time.sleep(cfg.poll_interval_seconds)


if __name__ == "__main__":
    run_engine()
