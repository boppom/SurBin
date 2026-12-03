"""ATM Option Chart Exit & Trailing Stop-Loss (TSL) Engine (40-Pt SL / 120-Pt TSL)."""

from dataclasses import dataclass
from config import Config


@dataclass
class TSLCheckResult:
    updated: bool
    exit_triggered: bool
    target_milestone_hit: bool
    event_type: str  # "HOLD", "TSL_UPDATE", "TARGET_120", "EXIT_SL", "EXIT_TSL", "EXIT_REVERSAL"
    message: str
    new_trailing_sl: float
    new_high_since_entry: float
    net_points: float


def evaluate_option_risk(
    active_trade: dict,
    current_option_price: float,
    st1_green: bool,
    cfg: Config,
) -> TSLCheckResult:
    """Evaluate 40-pt Initial SL, 20-pt Step TSL up to 120-pt Target, and ST(21,1) Reversal."""
    entry_price = float(active_trade["entry_price"])
    option_type = str(active_trade["option_type"])
    high_since_entry = max(float(active_trade["high_since_entry"]), current_option_price)
    trailing_sl = float(active_trade["trailing_sl"])
    target_alerted = bool(active_trade.get("target_120_alerted", False))

    current_profit = round(high_since_entry - entry_price, 2)
    net_points = round(current_option_price - entry_price, 2)

    # 1. Check SuperTrend (21, 1) Reversal on 15m spot chart first
    reversal_against = (option_type == "CE" and not st1_green) or (
        option_type == "PE" and st1_green
    )
    if reversal_against:
        return TSLCheckResult(
            updated=False,
            exit_triggered=True,
            target_milestone_hit=False,
            event_type="EXIT_REVERSAL",
            message=(
                f"EXIT ON REVERSAL: SuperTrend (21,1) flipped against {active_trade['strike_label']} | "
                f"Option LTP: ₹{current_option_price:.2f} | Net: {net_points:+.2f} pts"
            ),
            new_trailing_sl=trailing_sl,
            new_high_since_entry=high_since_entry,
            net_points=net_points,
        )

    # 2. Check Stop-Loss / Trailing Stop-Loss Hit
    if current_option_price <= trailing_sl:
        is_initial = abs(trailing_sl - (entry_price - cfg.option_sl_points)) < 0.01
        label = "EXIT TRADE (SL HIT)" if is_initial else "EXIT TRADE (TSL HIT)"
        return TSLCheckResult(
            updated=False,
            exit_triggered=True,
            target_milestone_hit=False,
            event_type="EXIT_SL" if is_initial else "EXIT_TSL",
            message=(
                f"{label}: {active_trade['strike_label']} dropped to ₹{current_option_price:.2f} "
                f"(SL ₹{trailing_sl:.2f}) | Net: {net_points:+.2f} pts"
            ),
            new_trailing_sl=trailing_sl,
            new_high_since_entry=high_since_entry,
            net_points=net_points,
        )

    # 3. Dynamic Step TSL Ratchet & 120-Point Target Lock
    new_tsl = trailing_sl
    target_hit_now = False

    if current_profit >= cfg.option_target_points:
        # Lock in at least +100 points profit when 120-pt target is reached
        locked_100 = round(entry_price + cfg.target_lock_points, 2)
        if locked_100 > new_tsl:
            new_tsl = locked_100
        if not target_alerted:
            target_hit_now = True
    elif current_profit >= cfg.breakeven_trigger_points:
        # At +40 -> Breakeven (Entry); every additional +20 -> +20 lock (High - 40)
        steps_above_40 = int((current_profit - cfg.breakeven_trigger_points) // cfg.trail_step_points)
        candidate_tsl = round(entry_price + (steps_above_40 * cfg.trail_step_points), 2)
        if candidate_tsl > new_tsl:
            new_tsl = candidate_tsl

    if target_hit_now:
        return TSLCheckResult(
            updated=True,
            exit_triggered=False,
            target_milestone_hit=True,
            event_type="TARGET_120",
            message=(
                f"TARGET 120 PTS ACHIEVED — BOOK / TRAIL TIGHT: {active_trade['strike_label']} "
                f"reached ₹{high_since_entry:.2f} (+{current_profit:.2f} pts) | "
                f"TSL locked at ₹{new_tsl:.2f} (+{cfg.target_lock_points:.0f} pts)"
            ),
            new_trailing_sl=new_tsl,
            new_high_since_entry=high_since_entry,
            net_points=net_points,
        )

    if new_tsl > trailing_sl:
        locked_pts = round(new_tsl - entry_price, 2)
        lock_desc = "BREAKEVEN LOCK" if abs(locked_pts) < 0.01 else f"+{locked_pts:.0f} PTS LOCKED"
        return TSLCheckResult(
            updated=True,
            exit_triggered=False,
            target_milestone_hit=False,
            event_type="TSL_UPDATE",
            message=(
                f"TSL UPDATED ({lock_desc}): {active_trade['strike_label']} peak ₹{high_since_entry:.2f} | "
                f"Trailing SL moved ₹{trailing_sl:.2f} -> ₹{new_tsl:.2f}"
            ),
            new_trailing_sl=new_tsl,
            new_high_since_entry=high_since_entry,
            net_points=net_points,
        )

    return TSLCheckResult(
        updated=high_since_entry > float(active_trade["high_since_entry"]),
        exit_triggered=False,
        target_milestone_hit=False,
        event_type="HOLD",
        message="Position active within SL and Target bounds",
        new_trailing_sl=trailing_sl,
        new_high_since_entry=high_since_entry,
        net_points=net_points,
    )
