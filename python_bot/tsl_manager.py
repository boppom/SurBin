"""ATM Option Chart Exit & Trailing Stop-Loss (TSL) Engine (20-Pt SL / T1 40 / T2 80)."""

from dataclasses import dataclass
from config import Config


@dataclass
class TSLCheckResult:
    updated: bool
    exit_triggered: bool
    target_milestone_hit: bool
    event_type: str  # "HOLD", "TSL_UPDATE", "TARGET_2", "EXIT_SL", "EXIT_TSL", "EXIT_REVERSAL"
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
    """Evaluate 20-pt Initial SL, 1st Target +40p (20p TSL), and 2nd Target +80p, plus ST(21,1) Reversal."""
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

    # 3. Dynamic Step TSL Ratchet (20-pt TSL over 40-pt 1st Target -> +60p lock at 80-pt 2nd Target)
    new_tsl = trailing_sl
    target_hit_now = False

    first_lock_pts = max(0.0, cfg.breakeven_trigger_points - cfg.trail_step_points)
    if current_profit >= cfg.breakeven_trigger_points:
        # At +40 -> lock +20; every additional +20 -> +20 lock (+60 at +80, +80 at +100...)
        steps_above_t1 = int((current_profit - cfg.breakeven_trigger_points) // max(1.0, cfg.trail_step_points))
        candidate_tsl = round(entry_price + first_lock_pts + (steps_above_t1 * cfg.trail_step_points), 2)
        if candidate_tsl > new_tsl:
            new_tsl = candidate_tsl

    if current_profit >= cfg.option_target_points:
        # Lock in at least +60 points profit when 80-pt 2nd target is reached
        locked_target = round(entry_price + cfg.target_lock_points, 2)
        if locked_target > new_tsl:
            new_tsl = locked_target
        if not target_alerted:
            target_hit_now = True

    if target_hit_now:
        return TSLCheckResult(
            updated=True,
            exit_triggered=False,
            target_milestone_hit=True,
            event_type="TARGET_2",
            message=(
                f"2ND TARGET {cfg.option_target_points:.0f} PTS ACHIEVED — BOOK / TRAIL TIGHT: {active_trade['strike_label']} "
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
