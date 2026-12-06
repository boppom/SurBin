"""60-Candle Backtest for EMA 9/21 Crossover + Dual SuperTrend with Option 20/40/80 TSL."""

from dataclasses import dataclass
import pandas as pd

from config import Config
from data_feed import calculate_atm_strike, fetch_live_candles, fetch_option_ltp, format_option_label
from indicators import compute_indicators
from tsl_manager import evaluate_option_risk


@dataclass
class BacktestTrade:
    trade_no: int
    entry_time: str
    exit_time: str
    option_type: str
    strike_label: str
    entry_spot: float
    entry_option_price: float
    capital_required: float
    initial_sl: float
    exit_tsl: float
    target_price: float
    exit_option_price: float
    exit_reason: str
    net_option_points: float
    pnl_inr: float


def run_60_candle_backtest(df: pd.DataFrame, cfg: Config, bars: int = 60) -> list[BacktestTrade]:
    enriched = compute_indicators(df, cfg).tail(bars)
    trades: list[BacktestTrade] = []
    active: dict | None = None
    trade_no = 0
    qty = cfg.lot_size * cfg.lots

    for idx, (ts, row) in enumerate(enriched.iterrows()):
        spot_close = float(row["close"])
        st1_green = int(row["st1_dir"]) == 1
        ts_str = str(ts)

        if active is not None:
            opt_ltp = fetch_option_ltp(
                option_symbol=active["fyers_symbol"],
                option_type=active["option_type"],
                spot_price=spot_close,
                entry_spot=float(active["entry_spot"]),
                entry_option_price=float(active["entry_price"]),
                cfg=cfg,
            )
            res = evaluate_option_risk(active, opt_ltp, st1_green, cfg)
            active["high_since_entry"] = res.new_high_since_entry
            active["trailing_sl"] = res.new_trailing_sl
            if res.target_milestone_hit:
                active["target_120_alerted"] = True

            if res.exit_triggered or idx == len(enriched) - 1:
                reason = res.event_type if res.exit_triggered else "END_OF_60_BARS"
                net_pts = round(opt_ltp - float(active["entry_price"]), 2)
                trades.append(
                    BacktestTrade(
                        trade_no=active["trade_no"],
                        entry_time=active["entry_time"],
                        exit_time=ts_str,
                        option_type=active["option_type"],
                        strike_label=active["strike_label"],
                        entry_spot=float(active["entry_spot"]),
                        entry_option_price=float(active["entry_price"]),
                        capital_required=round(float(active["entry_price"]) * qty, 2),
                        initial_sl=float(active["initial_sl"]),
                        exit_tsl=float(active["trailing_sl"]),
                        target_price=float(active["target_price"]),
                        exit_option_price=opt_ltp,
                        exit_reason=reason,
                        net_option_points=net_pts,
                        pnl_inr=round(net_pts * qty, 2),
                    )
                )
                active = None

        if active is None and (bool(row["buy_ce"]) or bool(row["buy_pe"])) and idx < len(enriched) - 1:
            opt_type = "CE" if bool(row["buy_ce"]) else "PE"
            strike = calculate_atm_strike(spot_close, cfg.strike_step)
            sym = format_option_label(strike, opt_type)
            entry_opt = fetch_option_ltp(sym, opt_type, spot_close, cfg=cfg)
            trade_no += 1
            active = {
                "trade_no": trade_no,
                "entry_time": ts_str,
                "option_type": opt_type,
                "strike_label": f"NIFTY {strike} {opt_type}",
                "fyers_symbol": sym,
                "entry_spot": spot_close,
                "entry_price": entry_opt,
                "high_since_entry": entry_opt,
                "initial_sl": round(entry_opt - cfg.option_sl_points, 2),
                "trailing_sl": round(entry_opt - cfg.option_sl_points, 2),
                "target_price": round(entry_opt + cfg.option_target_points, 2),
                "target_120_alerted": False,
            }

    return trades


if __name__ == "__main__":
    cfg = Config()
    df = fetch_live_candles(cfg, lookback_days="15d")
    results = run_60_candle_backtest(df, cfg, bars=60)
    total_pts = sum(t.net_option_points for t in results)
    total_inr = sum(t.pnl_inr for t in results)
    wins = sum(1 for t in results if t.net_option_points > 0)
    print(f"=== 60-Candle Backtest ({len(results)} Trades, Wins: {wins}) ===")
    print(f"Net Option Points: {total_pts:+.2f} | Net P&L (Qty {cfg.lot_size * cfg.lots}): Rs {total_inr:+,.2f}")
    for t in results:
        print(
            f"#{t.trade_no} {t.strike_label} | Cap Rs {t.capital_required:,.0f} | "
            f"Opt {t.entry_option_price} -> {t.exit_option_price} ({t.exit_reason}) | {t.net_option_points:+.2f} pts"
        )
