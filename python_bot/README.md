# NIFTY 50 15-Min Signal & Option TSL Alert Engine

Clean, modular Python signal & alert engine for manual NIFTY 50 ATM option execution.

## Architecture
- `config.py`: Indicator settings (`EMA 9/21`, `SuperTrend 21/1 & 14/2`), `20/40/80` option TSL rules, IST hours (`09:30–15:00`), EOD reminder (`15:15`), and Telegram credentials.
- `data_feed.py`: Placeholder data layer (`fetch_live_candles()` using `yfinance` `^NSEI` + `fetch_option_ltp()` simulated ticks) ready for FYERS API v3 drop-in later.
- `indicators.py`: Calculates `EMA 9`, `EMA 21`, `SuperTrend (21, 1)`, and `SuperTrend (14, 2)` via `pandas_ta`.
- `market_regime_classifier.py`: Deterministic 15-min Market Regime Classifier (`TRENDING_BULLISH` / `TRENDING_BEARISH` / `SIDEWAYS_NO_TRADE`) using ADX(14), 30-min ORB, EMA 9/21 spread & crosses, CPR width / PDH-PDL, and ATR(14) expansion (`is_market_tradable()` & `evaluate_option_entry_gate()`).
- `tsl_manager.py`: Tracks Option risk directly (`Initial_SL = Entry - 20`, 1st Target `+40` locks `+20`, `+20` step trail, 2nd Target `+80` locks `+60`, and `ST(21,1)` reversal exit).
- `alerts_logger.py`: Sends Telegram Bot API alerts, logs timestamped console output, persists `active_trade_state.json`, and writes `trade_alerts.csv`.
- `nifty_signal_engine.py`: Main real-time loop (no `place_order`, manual trade execution).
- `backtest.py`: 60-candle backtest runner.

## Quick Start

```bash
pip install -r requirements.txt

export BOT_TOKEN="your_telegram_bot_token"
export CHAT_ID="your_telegram_chat_id"

python nifty_signal_engine.py
```
