"""Telegram Bot API Alerts, Console Logger, JSON State Persistence & CSV Journal."""

import csv
from datetime import datetime
import json
from pathlib import Path
import urllib.request
from zoneinfo import ZoneInfo

from config import Config

IST = ZoneInfo("Asia/Kolkata")
CSV_HEADERS = [
    "timestamp_ist",
    "event_type",
    "strike_label",
    "fyers_symbol",
    "option_type",
    "spot_price",
    "option_ltp",
    "entry_price",
    "trailing_sl",
    "target_price",
    "net_points",
    "details",
]


def load_active_trade(cfg: Config) -> dict | None:
    path = Path(cfg.state_json_path)
    if not path.exists():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) and data.get("is_open") else None
    except Exception:
        return None


def save_active_trade(active_trade: dict | None, cfg: Config) -> None:
    path = Path(cfg.state_json_path)
    if active_trade is None:
        if path.exists():
            path.unlink()
        return
    path.write_text(json.dumps(active_trade, indent=2), encoding="utf-8")


def send_telegram_alert(message: str, cfg: Config) -> bool:
    """Send formatted HTML alert to Telegram Bot API and print timestamped console log."""
    now_ist = datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S IST")
    clean_console = message.replace("<b>", "").replace("</b>", "").replace("<code>", "").replace("</code>", "")
    print(f"\n[{now_ist}] {clean_console}")

    if not cfg.bot_token or not cfg.chat_id:
        print("  (Telegram BOT_TOKEN / CHAT_ID not set — printed to console only)")
        return False

    url = f"https://api.telegram.org/bot{cfg.bot_token}/sendMessage"
    payload = json.dumps({
        "chat_id": cfg.chat_id,
        "text": message,
        "parse_mode": "HTML",
    }).encode("utf-8")

    req = urllib.request.Request(
        url, data=payload, headers={"Content-Type": "application/json"}
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            resp.read()
        return True
    except Exception as exc:
        print(f"  [WARN] Telegram delivery failed: {exc}")
        return False


def log_alert_csv(
    event_type: str,
    strike_label: str,
    fyers_symbol: str,
    option_type: str,
    spot_price: float,
    option_ltp: float,
    entry_price: float,
    trailing_sl: float,
    target_price: float,
    net_points: float,
    details: str,
    cfg: Config,
) -> None:
    """Append every Entry, TSL Update, Target, Exit, and Reminder alert to trade_alerts.csv."""
    path = Path(cfg.alerts_csv_path)
    write_header = not path.exists()

    with path.open("a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=CSV_HEADERS)
        if write_header:
            writer.writeheader()
        writer.writerow({
            "timestamp_ist": datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S IST"),
            "event_type": event_type,
            "strike_label": strike_label,
            "fyers_symbol": fyers_symbol,
            "option_type": option_type,
            "spot_price": round(spot_price, 2),
            "option_ltp": round(option_ltp, 2),
            "entry_price": round(entry_price, 2),
            "trailing_sl": round(trailing_sl, 2),
            "target_price": round(target_price, 2),
            "net_points": round(net_points, 2),
            "details": details,
        })
