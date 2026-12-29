import {
  BacktestSummary,
  BacktestTrade,
  BtstScanResult,
  Candle,
  ComputedBar,
  IndicatorCheck,
  KeltnerScanResult,
  MarketRegime,
  MonthlyBacktestStat,
  MultiScannerBacktestSummary,
  NseMarketStatus,
  OptionBar,
  OptionDirection,
  RsiWmaScanResult,
  ScannerBacktestName,
  ScannerSixMonthReport,
  SpotRegimeAssessment,
  SpotRegimeLabel,
  StrategyConfig,
  TodayTradeEntry,
} from '../types/screener';

export const DEFAULT_CONFIG: StrategyConfig = {
  emaFast: 9,
  emaMid: 21,
  emaSlow: 71,
  hullLength: 55,
  hullMult: 1,
  hullMtfMinutes: 240,
  stFastPeriod: 21,
  stFastMult: 1,
  stSlowPeriod: 14,
  stSlowMult: 2,
  renkoAtrPeriod: 14,
  renkoAtrMult: 3,
  renkoLookback: 10,
  smcSwingLength: 50,
  smcInternalLength: 5,
  volumeSmaPeriod: 20,
  kcPeriod: 50,
  kcMult: 1.0,
  kcVolumeMult: 1.1,
  rsiPeriod: 4,
  rsiWmaPeriod: 21,
  requireDualSupertrend: true,
  requireEma71Filter: false,
  checkFromDayFirstCandle: false,
  strikeStep: 50,
  strikeOffset: 0,
  expiryWeekOffset: 0,
  impliedVolatility: 14.0,
  lotSize: 65,
  lots: 1,
  estimatedAtmPremium: 140,
  stopLossPoints: 20,
  targetPoints: 80,
  trailingSlPoints: 20,
  breakevenTriggerPoints: 40,
  trailStepPoints: 20,
  targetLockPoints: 60,
  optionDelta: 0.55,
  maxTradesPerDay: 5,
  entryStartHhmm: '09:30',
  entryEndHhmm: '15:00',
  eodReminderHhmm: '15:15',
  executionMode: 'ALERT',
  enableTelegram: true,
  enableWebhook: false,
  webhookUrl: '',
};

export interface WeeklyExpiryInfo {
  expiryDateStr: string;
  expiryLabel: string;
  dteDays: number;
  dteLabel: string;
  isMonthly: boolean;
  fyersExpiryCode: string;
  yy: string;
}

function getIstDateComponents(now = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  }).formatToParts(now);

  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const wkMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour: Number(get('hour')) % 24,
    minute: Number(get('minute')),
    weekday: wkMap[get('weekday')] ?? 2,
  };
}

const NSE_FIXED_HOLIDAYS_MMDD = new Set([
  '01-26', // Republic Day
  '05-01', // Maharashtra Day
  '08-15', // Independence Day
  '10-02', // Mahatma Gandhi Jayanti
  '12-25', // Christmas
]);

export function getNseMarketStatus(now = new Date()): NseMarketStatus {
  const ist = getIstDateComponents(now);
  const mins = ist.hour * 60 + ist.minute;
  const isWeekend = ist.weekday === 0 || ist.weekday === 6;
  const mmdd = `${String(ist.month).padStart(2, '0')}-${String(ist.day).padStart(2, '0')}`;
  const isHoliday = NSE_FIXED_HOLIDAYS_MMDD.has(mmdd);

  const istTimeLabel = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);

  if (isWeekend) {
    return {
      isOpen: false,
      isPreOpen: false,
      isWeekend: true,
      statusLabel: 'MARKET CLOSED (WEEKEND)',
      detailText: 'NSE Mon–Fri 09:15–15:30 IST · Showing Last Close',
      istTimeLabel: `${istTimeLabel} IST`,
    };
  }

  if (isHoliday) {
    return {
      isOpen: false,
      isPreOpen: false,
      isWeekend: false,
      statusLabel: 'MARKET CLOSED (HOLIDAY)',
      detailText: 'NSE Trading Holiday · Showing Last Close',
      istTimeLabel: `${istTimeLabel} IST`,
    };
  }

  if (mins >= 9 * 60 && mins < 9 * 60 + 15) {
    return {
      isOpen: false,
      isPreOpen: true,
      isWeekend: false,
      statusLabel: 'PRE-OPEN SESSION',
      detailText: 'NSE Pre-Open (09:00–09:15 IST) · Live opens 09:15',
      istTimeLabel: `${istTimeLabel} IST`,
    };
  }

  if (mins >= 9 * 60 + 15 && mins <= 15 * 60 + 30) {
    return {
      isOpen: true,
      isPreOpen: false,
      isWeekend: false,
      statusLabel: 'LIVE NSE AUTO-SCANNER (15s)',
      detailText: 'NSE Market Open (09:15–15:30 IST)',
      istTimeLabel: `${istTimeLabel} IST`,
    };
  }

  return {
    isOpen: false,
    isPreOpen: false,
    isWeekend: false,
    statusLabel: 'MARKET CLOSED (AFTER HOURS)',
    detailText: 'NSE Hours 09:15–15:30 IST · Showing Last Close',
    istTimeLabel: `${istTimeLabel} IST`,
  };
}

export function getWeeklyExpiryInfo(
  weekOffset = 0,
  now = new Date(),
  overrideIsoDate?: string | null
): WeeklyExpiryInfo {
  const ist = getIstDateComponents(now);
  let expYear: number;
  let expMonthIdx: number;
  let expDay: number;
  let totalDaysAhead: number;

  if (overrideIsoDate && /^\d{4}-\d{2}-\d{2}$/.test(overrideIsoDate)) {
    const [yStr, mStr, dStr] = overrideIsoDate.split('-');
    expYear = Number(yStr);
    expMonthIdx = Number(mStr) - 1;
    expDay = Number(dStr);
    const todayUtc = Date.UTC(ist.year, ist.month - 1, ist.day);
    const targetUtc = Date.UTC(expYear, expMonthIdx, expDay);
    totalDaysAhead = Math.max(0, Math.round((targetUtc - todayUtc) / 86400000));
  } else {
    // NSE NIFTY 50 weekly & monthly expiry is Tuesday (weekday === 2)
    let daysAhead = (2 - ist.weekday + 7) % 7;
    if (daysAhead === 0 && (ist.hour > 15 || (ist.hour === 15 && ist.minute >= 30))) {
      daysAhead = 7;
    }
    totalDaysAhead = daysAhead + Math.max(0, weekOffset) * 7;

    const baseUtc = Date.UTC(ist.year, ist.month - 1, ist.day);
    const expUtc = new Date(baseUtc + totalDaysAhead * 86400000);
    expYear = expUtc.getUTCFullYear();
    expMonthIdx = expUtc.getUTCMonth(); // 0-11
    expDay = expUtc.getUTCDate();
  }

  const nextWeekUtc = new Date(Date.UTC(expYear, expMonthIdx, expDay) + 7 * 86400000);

  const monthChars = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'O', 'N', 'D'];
  const monthNames = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const monthTitle = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const isMonthly = nextWeekUtc.getUTCMonth() !== expMonthIdx;
  const yy = String(expYear).slice(-2);
  const dd = String(expDay).padStart(2, '0');
  const fyersExpiryCode = isMonthly
    ? monthNames[expMonthIdx]
    : `${monthChars[expMonthIdx]}${dd}`;

  // Remaining fractional days until 15:30 IST on expiry day
  const nowIstMs = Date.UTC(ist.year, ist.month - 1, ist.day, ist.hour, ist.minute);
  const expCloseMs = Date.UTC(expYear, expMonthIdx, expDay, 15, 30);
  const hoursLeft = Math.max(1.5, (expCloseMs - nowIstMs) / 3600000);
  const dteDays = Number((hoursLeft / 24).toFixed(2));
  const dteLabel =
    totalDaysAhead === 0
      ? '0 DTE (Expiry Day)'
      : `${totalDaysAhead} DTE`;

  return {
    expiryDateStr: `${dd}-${monthNames[expMonthIdx]}-${expYear}`,
    expiryLabel: `${dd} ${monthTitle[expMonthIdx]} ${expYear}`,
    dteDays,
    dteLabel,
    isMonthly,
    fyersExpiryCode,
    yy,
  };
}

function erfApprox(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
      t) *
      Math.exp(-ax * ax);
  return sign * y;
}

function normCdf(x: number): number {
  return 0.5 * (1 + erfApprox(x / Math.SQRT2));
}

export function calculateAtmStrike(spot: number, step = 50): number {
  return Math.round(spot / step) * step;
}

export function estimateOptionPremium(
  spot: number,
  strike: number,
  optionType: 'CE' | 'PE',
  dteDaysOrBase = 3,
  impliedVolPct = 14
): number {
  const dteDays = dteDaysOrBase > 45 ? 3 : Math.max(0.08, dteDaysOrBase);
  const t = dteDays / 365;
  const r = 0.04;
  const q = 0.012;
  const sigma = Math.max(0.08, impliedVolPct / 100);
  const sqrtT = Math.sqrt(t);
  const d1 =
    (Math.log(spot / strike) + (r - q + 0.5 * sigma * sigma) * t) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;

  const price =
    optionType === 'CE'
      ? spot * Math.exp(-q * t) * normCdf(d1) - strike * Math.exp(-r * t) * normCdf(d2)
      : strike * Math.exp(-r * t) * normCdf(-d2) - spot * Math.exp(-q * t) * normCdf(-d1);

  return Number(Math.max(1, price).toFixed(2));
}

export function calculateOptionLevels(
  entryPremium: number,
  slPoints: number,
  targetPoints: number
): { optionSlValue: number; optionTargetValue: number } {
  const optionSlValue = Number(Math.max(1, entryPremium - slPoints).toFixed(2));
  const optionTargetValue = Number((entryPremium + targetPoints).toFixed(2));
  return { optionSlValue, optionTargetValue };
}

export interface OptionRiskEvaluation {
  exitTriggered: boolean;
  exitPrice: number | null;
  exitReason: string;
  newTrailingSl: number;
  newHighSinceEntry: number;
  target120Milestone: boolean;
  tslUpdated: boolean;
}

export function evaluateOptionRiskTs(params: {
  optionType: 'CE' | 'PE';
  entryPrice: number;
  initialSl: number;
  trailingSl: number;
  highSinceEntry: number;
  target120Alerted: boolean;
  optionHigh: number;
  optionLow: number;
  optionClose: number;
  st1Green: boolean;
  cfg: StrategyConfig;
}): OptionRiskEvaluation {
  const {
    optionType,
    entryPrice,
    initialSl,
    trailingSl,
    highSinceEntry,
    target120Alerted,
    optionHigh,
    optionLow,
    optionClose,
    st1Green,
    cfg,
  } = params;

  // 1. Check Stop-Loss / Trailing Stop-Loss hit on candle low first
  if (optionLow <= trailingSl) {
    const isInitial = Math.abs(trailingSl - initialSl) < 0.01;
    return {
      exitTriggered: true,
      exitPrice: Number(trailingSl.toFixed(2)),
      exitReason: isInitial
        ? `EXIT_SL (-${cfg.stopLossPoints}p)`
        : target120Alerted
          ? `EXIT_TSL (+${cfg.targetLockPoints}p Lock)`
          : 'EXIT_TSL',
      newTrailingSl: trailingSl,
      newHighSinceEntry: highSinceEntry,
      target120Milestone: false,
      tslUpdated: false,
    };
  }

  // 2. Update High Since Entry & Dynamic Step TSL
  // (Initial SL -20p | 1st Target +40p -> Lock +20p | +20p Step Trail | 2nd Target +80p -> Lock +60p)
  const nextHigh = Number(Math.max(highSinceEntry, optionHigh).toFixed(2));
  const currentProfit = Number((nextHigh - entryPrice).toFixed(2));
  let newTsl = trailingSl;
  let milestoneNow = false;

  const firstLockPts = Math.max(0, cfg.breakevenTriggerPoints - cfg.trailStepPoints);
  if (currentProfit >= cfg.breakevenTriggerPoints) {
    const stepsAboveT1 = Math.floor(
      (currentProfit - cfg.breakevenTriggerPoints) / Math.max(1, cfg.trailStepPoints)
    );
    const candidateTsl = Number(
      (entryPrice + firstLockPts + stepsAboveT1 * cfg.trailStepPoints).toFixed(2)
    );
    if (candidateTsl > newTsl) {
      newTsl = candidateTsl;
    }
  }

  if (currentProfit >= cfg.targetPoints) {
    const lockedTarget = Number((entryPrice + cfg.targetLockPoints).toFixed(2));
    if (lockedTarget > newTsl) {
      newTsl = lockedTarget;
    }
    if (!target120Alerted) {
      milestoneNow = true;
    }
  }

  // 3. SuperTrend (21, 1) Reversal on 15m spot chart against open position
  const reversalAgainst =
    (optionType === 'CE' && !st1Green) || (optionType === 'PE' && st1Green);
  if (reversalAgainst) {
    return {
      exitTriggered: true,
      exitPrice: Number(optionClose.toFixed(2)),
      exitReason: 'EXIT_REVERSAL (ST 21,1)',
      newTrailingSl: newTsl,
      newHighSinceEntry: nextHigh,
      target120Milestone: milestoneNow,
      tslUpdated: newTsl > trailingSl,
    };
  }

  return {
    exitTriggered: false,
    exitPrice: null,
    exitReason: milestoneNow ? `TARGET_${cfg.targetPoints}_LOCKED` : 'HOLD',
    newTrailingSl: newTsl,
    newHighSinceEntry: nextHigh,
    target120Milestone: milestoneNow,
    tslUpdated: newTsl > trailingSl,
  };
}

function calcSessionVwap(
  bars: Array<{
    time: string;
    high: number;
    low: number;
    close: number;
    volume: number;
    isDayFirstCandle?: boolean;
  }>
): number[] {
  const out: number[] = [];
  let prevDayKey = '';
  let cumPV = 0;
  let cumVol = 0;
  let tpSum = 0;
  let count = 0;

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const dayKey = splitBarTime(b.time).dayKey;
    const isNewSession =
      i === 0 ||
      Boolean(b.isDayFirstCandle) ||
      (dayKey !== '' && prevDayKey !== '' && dayKey !== prevDayKey);

    if (isNewSession) {
      cumPV = 0;
      cumVol = 0;
      tpSum = 0;
      count = 0;
    }
    prevDayKey = dayKey;

    const tp = (b.high + b.low + b.close) / 3;
    const vol = Number.isFinite(b.volume) && b.volume > 0 ? b.volume : 0;
    cumPV += tp * vol;
    cumVol += vol;
    tpSum += tp;
    count += 1;

    const vwap = cumVol > 0 ? cumPV / cumVol : tpSum / Math.max(1, count);
    out.push(Number(vwap.toFixed(2)));
  }

  return out;
}

export const RSI_OPTION_VWAP_TOLERANCE = 2;
export const RSI_STRIKE_OFFSET = 1;

export function doesBarTouchLevel(
  bar: { low: number; high: number },
  level: number | null | undefined,
  tolerance = 0
): boolean {
  if (typeof level !== 'number' || !Number.isFinite(level)) return false;
  return bar.low - tolerance <= level && bar.high + tolerance >= level;
}

export function computeOptionBars(
  bars: ComputedBar[],
  strike: number,
  optionType: 'CE' | 'PE',
  dteDays = 3,
  calibratedLtp?: number | null,
  delta = 0.55,
  impliedVolPct = 14,
  rsiPeriod = 4,
  rsiWmaPeriod = 21,
  realOptionCandles?: Candle[]
): OptionBar[] {
  const rawCloses = bars.map((b) =>
    estimateOptionPremium(b.close, strike, optionType, dteDays, impliedVolPct)
  );
  const lastSpot = bars[bars.length - 1]?.close ?? strike;

  const mapSpotToOpt = (spotVal: number, rawApprox: number) => {
    if (calibratedLtp && calibratedLtp > 0) {
      const spotDiff = optionType === 'CE' ? spotVal - lastSpot : lastSpot - spotVal;
      return Number(Math.max(1, calibratedLtp + spotDiff * delta).toFixed(2));
    }
    return rawApprox;
  };

  const realByTime = new Map<string, Candle>();
  const realByBucket = new Map<number, Candle>();
  if (realOptionCandles && realOptionCandles.length > 0) {
    for (const rc of realOptionCandles) {
      realByTime.set(rc.time, rc);
      if (typeof rc.ts === 'number' && Number.isFinite(rc.ts)) {
        realByBucket.set(Math.floor(rc.ts / 900) * 900, rc);
      }
    }
  }

  const rawOhlc = bars.map((b, i) => {
    const bucket =
      typeof b.ts === 'number' && Number.isFinite(b.ts)
        ? Math.floor(b.ts / 900) * 900
        : null;
    const rc =
      realByTime.get(b.time) ??
      (bucket !== null ? realByBucket.get(bucket) : undefined);

    if (rc) {
      let open = Number(rc.open.toFixed(2));
      let high = Number(rc.high.toFixed(2));
      let low = Number(rc.low.toFixed(2));
      let close = Number(rc.close.toFixed(2));
      if (i === bars.length - 1 && calibratedLtp && calibratedLtp > 0) {
        close = Number(calibratedLtp.toFixed(2));
        high = Number(Math.max(high, close).toFixed(2));
        low = Number(Math.min(low, close).toFixed(2));
      }
      const vol = typeof rc.volume === 'number' && rc.volume > 0 ? rc.volume : Math.max(0, b.volume ?? 0);
      return { b, open, high, low, close, volume: vol };
    }

    const rawOpen = estimateOptionPremium(b.open, strike, optionType, dteDays, impliedVolPct);
    const open = mapSpotToOpt(b.open, rawOpen);
    const close = mapSpotToOpt(b.close, rawCloses[i]);
    const pHigh = mapSpotToOpt(
      optionType === 'CE' ? b.high : b.low,
      estimateOptionPremium(
        optionType === 'CE' ? b.high : b.low,
        strike,
        optionType,
        dteDays,
        impliedVolPct
      )
    );
    const pLow = mapSpotToOpt(
      optionType === 'CE' ? b.low : b.high,
      estimateOptionPremium(
        optionType === 'CE' ? b.low : b.high,
        strike,
        optionType,
        dteDays,
        impliedVolPct
      )
    );
    return {
      b,
      open,
      high: Number(Math.max(open, close, pHigh, pLow).toFixed(2)),
      low: Number(Math.min(open, close, pHigh, pLow).toFixed(2)),
      close,
      volume: Math.max(0, b.volume ?? 0),
    };
  });

  const closes = rawOhlc.map((x) => x.close);
  const ema9 = calcEma(closes, 9);
  const ema14 = calcEma(closes, 14);
  const optVwap = calcSessionVwap(
    rawOhlc.map((x) => ({
      time: x.b.time,
      high: x.high,
      low: x.low,
      close: x.close,
      volume: x.volume,
      isDayFirstCandle: x.b.isDayFirstCandle,
    }))
  );
  const optRsiArr = calcRsi(closes, rsiPeriod);
  const optRsiWmaArr = calcWma(optRsiArr, rsiWmaPeriod);

  const ohlcBars = rawOhlc.map((item, i) => ({
    b: item.b,
    open: item.open,
    high: item.high,
    low: item.low,
    close: item.close,
    ema9: Number(ema9[i].toFixed(2)),
    ema14: Number(ema14[i].toFixed(2)),
    vwap: optVwap[i],
    rsi4: Number((optRsiArr[i] ?? 50).toFixed(2)),
    rsiWma21: Number((optRsiWmaArr[i] ?? 50).toFixed(2)),
  }));

  let pendingOptBull: { high: number; low: number } | null = null;

  return ohlcBars.map((ob, i) => {
    const optRsiCrossUp =
      i > 0 && ob.rsi4 > ob.rsiWma21 && ohlcBars[i - 1].rsi4 <= ohlcBars[i - 1].rsiWma21;
    const optRsiCrossDown =
      i > 0 && ob.rsi4 < ob.rsiWma21 && ohlcBars[i - 1].rsi4 >= ohlcBars[i - 1].rsiWma21;

    if (pendingOptBull !== null) {
      if (
        optRsiCrossDown ||
        (ob.low < pendingOptBull.low && ob.open <= pendingOptBull.high)
      ) {
        pendingOptBull = null;
      }
    }

    let optRsiBullTrigger = false;
    let optRsiSetupHigh: number | null = pendingOptBull ? pendingOptBull.high : null;
    let optRsiSlLevel: number | null = pendingOptBull ? pendingOptBull.low : null;

    if (pendingOptBull !== null && ob.high > pendingOptBull.high) {
      optRsiBullTrigger = true;
      optRsiSetupHigh = pendingOptBull.high;
      optRsiSlLevel = pendingOptBull.low;
      pendingOptBull = null;
    }

    if (optRsiCrossUp) {
      pendingOptBull = { high: ob.high, low: ob.low };
      if (!optRsiBullTrigger) {
        optRsiSetupHigh = ob.high;
        optRsiSlLevel = ob.low;
      }
    }

    return {
      time: ob.b.time,
      open: ob.open,
      high: ob.high,
      low: ob.low,
      close: ob.close,
      ema9: ob.ema9,
      ema14: ob.ema14,
      vwap: ob.vwap,
      rsi4: ob.rsi4,
      rsiWma21: ob.rsiWma21,
      optRsiCrossUp,
      optRsiCrossDown,
      optRsiBullTrigger,
      optRsiSetupHigh,
      optRsiSlLevel,
      spotRsiBullTrigger: ob.b.rsiBullTrigger,
      spotRsiBearTrigger: ob.b.rsiBearTrigger,
      spotRsiCrossUp: ob.b.rsiCrossUp,
      spotRsiCrossDown: ob.b.rsiCrossDown,
      kcBullTrigger: ob.b.kcBullTrigger,
      kcBearTrigger: ob.b.kcBearTrigger,
      bullTrigger: ob.b.bullTrigger,
      bearTrigger: ob.b.bearTrigger,
      isDayFirstCandle: ob.b.isDayFirstCandle,
    };
  });
}

export function formatFyersOptionSymbol(
  spot: number,
  optionType: 'CE' | 'PE',
  step = 50,
  offset = 0,
  lotSize = 65,
  lots = 1,
  _unusedBase = 200,
  ltpOverride?: number | null,
  expiryWeekOffset = 0,
  impliedVolPct = 14,
  liveExpiryIso?: string | null
): {
  atm: number;
  strike: number;
  symbol: string;
  displayName: string;
  quantity: number;
  estimatedPremium: number;
  capitalRequired: number;
  expiryInfo: WeeklyExpiryInfo;
} {
  const atm = calculateAtmStrike(spot, step);
  const strike = optionType === 'CE' ? atm + offset * step : atm - offset * step;
  const expiryInfo = getWeeklyExpiryInfo(expiryWeekOffset, new Date(), liveExpiryIso);

  const quantity = lotSize * lots;
  const estimatedPremium =
    ltpOverride && ltpOverride > 0
      ? Number(ltpOverride.toFixed(2))
      : estimateOptionPremium(
          spot,
          strike,
          optionType,
          expiryInfo.dteDays,
          impliedVolPct
        );
  const capitalRequired = Number((estimatedPremium * quantity).toFixed(2));

  return {
    atm,
    strike,
    symbol: `NSE:NIFTY${expiryInfo.yy}${expiryInfo.fyersExpiryCode}${strike}${optionType}`,
    displayName: `NIFTY ${strike} ${optionType}`,
    quantity,
    estimatedPremium,
    capitalRequired,
    expiryInfo,
  };
}

function calcEma(values: number[], period: number): number[] {
  const k = 2 / (period + 1);
  const out: number[] = [];
  let prev = values[0] ?? 0;
  for (let i = 0; i < values.length; i++) {
    prev = i === 0 ? values[i] : values[i] * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

function calcWma(values: number[], period: number): number[] {
  const out: number[] = [];
  const p = Math.max(1, Math.round(period));
  for (let i = 0; i < values.length; i++) {
    const start = Math.max(0, i - p + 1);
    let num = 0;
    let den = 0;
    for (let j = start; j <= i; j++) {
      const w = j - start + 1;
      num += values[j] * w;
      den += w;
    }
    out.push(den > 0 ? num / den : values[i]);
  }
  return out;
}

function calcRsi(values: number[], period: number): number[] {
  const p = Math.max(2, Math.round(period));
  const out: number[] = [];
  if (values.length === 0) return out;

  let avgGain = 0;
  let avgLoss = 0;
  out.push(50);

  for (let i = 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? -change : 0;

    if (i < p) {
      avgGain += gain / p;
      avgLoss += loss / p;
      out.push(50);
      continue;
    }

    if (i === p) {
      avgGain += gain / p;
      avgLoss += loss / p;
    } else {
      avgGain = (avgGain * (p - 1) + gain) / p;
      avgLoss = (avgLoss * (p - 1) + loss) / p;
    }

    if (avgLoss === 0) {
      out.push(avgGain === 0 ? 50 : 100);
    } else {
      const rs = avgGain / avgLoss;
      out.push(100 - 100 / (1 + rs));
    }
  }
  return out;
}

function calcHma(values: number[], period: number): number[] {
  const half = Math.max(1, Math.floor(period / 2));
  const sqrtP = Math.max(1, Math.floor(Math.sqrt(period)));
  const wHalf = calcWma(values, half);
  const wFull = calcWma(values, period);
  const diff = values.map((_, i) => 2 * wHalf[i] - wFull[i]);
  return calcWma(diff, sqrtP);
}

function calcAtr(candles: Candle[], period: number): number[] {
  const tr: number[] = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (i === 0) {
      tr.push(c.high - c.low);
    } else {
      const prevClose = candles[i - 1].close;
      tr.push(
        Math.max(
          c.high - c.low,
          Math.abs(c.high - prevClose),
          Math.abs(c.low - prevClose)
        )
      );
    }
  }
  const atr: number[] = [];
  const alpha = 1 / period;
  let prev = tr[0] ?? 0;
  for (let i = 0; i < tr.length; i++) {
    prev = i === 0 ? tr[i] : tr[i] * alpha + prev * (1 - alpha);
    atr.push(prev);
  }
  return atr;
}

function calcSupertrend(
  candles: Candle[],
  period: number,
  mult: number
): { line: number[]; dir: Array<1 | -1> } {
  const atr = calcAtr(candles, period);
  const upperBand: number[] = [];
  const lowerBand: number[] = [];
  const dir: Array<1 | -1> = [];
  const line: number[] = [];

  for (let i = 0; i < candles.length; i++) {
    const hl2 = (candles[i].high + candles[i].low) / 2;
    const upperBasic = hl2 + mult * atr[i];
    const lowerBasic = hl2 - mult * atr[i];

    if (i === 0) {
      upperBand.push(upperBasic);
      lowerBand.push(lowerBasic);
      dir.push(1);
      line.push(lowerBasic);
      continue;
    }

    const prevClose = candles[i - 1].close;
    const u =
      upperBasic < upperBand[i - 1] || prevClose > upperBand[i - 1]
        ? upperBasic
        : upperBand[i - 1];
    const l =
      lowerBasic > lowerBand[i - 1] || prevClose < lowerBand[i - 1]
        ? lowerBasic
        : lowerBand[i - 1];

    upperBand.push(u);
    lowerBand.push(l);

    let currDir: 1 | -1 = dir[i - 1];
    if (currDir === 1 && candles[i].close < l) {
      currDir = -1;
    } else if (currDir === -1 && candles[i].close > u) {
      currDir = 1;
    }
    dir.push(currDir);
    line.push(currDir === 1 ? l : u);
  }

  return { line, dir };
}

export function computeBars(candles: Candle[], cfg: StrategyConfig): ComputedBar[] {
  const closes = candles.map((c) => c.close);
  const ema9 = calcEma(closes, cfg.emaFast);
  const ema14 = calcEma(closes, 14);
  const ema21 = calcEma(closes, cfg.emaMid);
  const ema71 = calcEma(closes, cfg.emaSlow);
  const hull = calcHma(closes, Math.max(2, Math.round(cfg.hullLength * cfg.hullMult)));
  const stFast = calcSupertrend(candles, cfg.stFastPeriod, cfg.stFastMult);
  const stSlow = calcSupertrend(candles, cfg.stSlowPeriod, cfg.stSlowMult);
  const renkoAtr = calcAtr(candles, cfg.renkoAtrPeriod);
  const kcMiddleArr = calcEma(closes, cfg.kcPeriod);
  const kcAtrArr = calcAtr(candles, cfg.kcPeriod);
  const rsi4Arr = calcRsi(closes, cfg.rsiPeriod);
  const rsiWmaArr = calcWma(rsi4Arr, cfg.rsiWmaPeriod);
  const spotVwapArr = calcSessionVwap(
    candles.map((c) => ({
      time: c.time,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
      isDayFirstCandle: c.time.endsWith('09:15'),
    }))
  );

  let renkoAnchor = closes[0] ?? 25900;
  let renkoDir: 1 | -1 = 1;
  const renkoDirs: Array<1 | -1> = [];

  for (let i = 0; i < candles.length; i++) {
    const bSize = Math.max(renkoAtr[i] * cfg.renkoAtrMult, 5);
    const price = closes[i];
    if (i > 0) {
      if (renkoDir === 1) {
        if (price >= renkoAnchor + bSize) {
          renkoAnchor += Math.floor((price - renkoAnchor) / bSize) * bSize;
        } else if (price <= renkoAnchor - 2 * bSize) {
          renkoAnchor -= Math.floor((renkoAnchor - price) / bSize) * bSize;
          renkoDir = -1;
        }
      } else {
        if (price <= renkoAnchor - bSize) {
          renkoAnchor -= Math.floor((renkoAnchor - price) / bSize) * bSize;
        } else if (price >= renkoAnchor + 2 * bSize) {
          renkoAnchor += Math.floor((price - renkoAnchor) / bSize) * bSize;
          renkoDir = 1;
        }
      }
    }
    renkoDirs.push(renkoDir);
  }

  let currSmcBias: 1 | -1 | 0 = 0;
  const preliminary = candles.map((c, i) => {
    const hullBull = i >= 2 ? hull[i] > hull[i - 2] : true;

    const intStart = Math.max(0, i - cfg.smcInternalLength);
    const prevIntHigh =
      i > 0 ? Math.max(...candles.slice(intStart, i).map((x) => x.high)) : c.high;
    const prevIntLow =
      i > 0 ? Math.min(...candles.slice(intStart, i).map((x) => x.low)) : c.low;

    const swStart = Math.max(0, i - Math.min(cfg.smcSwingLength, 30));
    const prevSwHigh =
      i > 0 ? Math.max(...candles.slice(swStart, i).map((x) => x.high)) : c.high;
    const prevSwLow =
      i > 0 ? Math.min(...candles.slice(swStart, i).map((x) => x.low)) : c.low;

    let smcEvent = 'RANGE';
    if (i > 2 && c.close > prevSwHigh) {
      smcEvent = currSmcBias === -1 ? 'CHoCH BULL' : 'BOS BULL';
      currSmcBias = 1;
    } else if (i > 2 && c.close < prevSwLow) {
      smcEvent = currSmcBias === 1 ? 'CHoCH BEAR' : 'BOS BEAR';
      currSmcBias = -1;
    } else if (i > 2 && c.close > prevIntHigh) {
      smcEvent = 'iBOS BULL';
      currSmcBias = 1;
    } else if (i > 2 && c.close < prevIntLow) {
      smcEvent = 'iBOS BEAR';
      currSmcBias = -1;
    }

    const vStart = Math.max(0, i - cfg.volumeSmaPeriod + 1);
    const vSlice = candles.slice(vStart, i + 1);
    const volSma = vSlice.reduce((s, x) => s + x.volume, 0) / vSlice.length;

    const emaBullRaw = ema9[i] > ema21[i];
    const emaBearRaw = ema9[i] < ema21[i];
    const emaBull = cfg.requireEma71Filter ? emaBullRaw && c.close > ema71[i] : emaBullRaw;
    const emaBear = cfg.requireEma71Filter ? emaBearRaw && c.close < ema71[i] : emaBearRaw;

    const emaCrossUp = i > 0 && ema9[i] > ema21[i] && ema9[i - 1] <= ema21[i - 1];
    const emaCrossDown = i > 0 && ema9[i] < ema21[i] && ema9[i - 1] >= ema21[i - 1];

    const stGreen = cfg.requireDualSupertrend
      ? stFast.dir[i] === 1 &&
        stSlow.dir[i] === 1 &&
        c.close > stFast.line[i] &&
        c.close > stSlow.line[i]
      : stSlow.dir[i] === 1 && c.close > stSlow.line[i];
    const stRed = cfg.requireDualSupertrend
      ? stFast.dir[i] === -1 &&
        stSlow.dir[i] === -1 &&
        c.close < stFast.line[i] &&
        c.close < stSlow.line[i]
      : stSlow.dir[i] === -1 && c.close < stSlow.line[i];

    const bullAligned = emaBull && stGreen;
    const bearAligned = emaBear && stRed;

    const bullList = [
      emaBullRaw,
      stGreen,
      c.close > ema71[i],
      hullBull && c.close > hull[i],
      renkoDirs[i] === 1,
      currSmcBias === 1,
    ];
    const bearList = [
      emaBearRaw,
      stRed,
      c.close < ema71[i],
      !hullBull && c.close < hull[i],
      renkoDirs[i] === -1,
      currSmcBias === -1,
    ];

    const bullScore = bullList.filter(Boolean).length;
    const bearScore = bearList.filter(Boolean).length;

    let direction: OptionDirection = 'HOLD';
    if (bullAligned) direction = 'CE';
    else if (bearAligned) direction = 'PE';

    const kcMiddleVal = Number(kcMiddleArr[i].toFixed(2));
    const kcAtrVal = Number(kcAtrArr[i].toFixed(2));
    const kcUpperVal = Number((kcMiddleArr[i] + cfg.kcMult * kcAtrArr[i]).toFixed(2));
    const kcLowerVal = Number((kcMiddleArr[i] - cfg.kcMult * kcAtrArr[i]).toFixed(2));
    const kcGoodVolume =
      volSma > 0
        ? c.volume >= volSma * cfg.kcVolumeMult
        : c.high - c.low >= kcAtrArr[i] * 0.9;
    const kcBullSetup = c.close > kcUpperVal && kcGoodVolume;
    const kcBearSetup = c.close < kcLowerVal && kcGoodVolume;

    const rsi4Val = Number((rsi4Arr[i] ?? 50).toFixed(2));
    const rsiWmaVal = Number((rsiWmaArr[i] ?? 50).toFixed(2));
    const rsiCrossUp =
      i > 0 && rsi4Arr[i] > rsiWmaArr[i] && rsi4Arr[i - 1] <= rsiWmaArr[i - 1];
    const rsiCrossDown =
      i > 0 && rsi4Arr[i] < rsiWmaArr[i] && rsi4Arr[i - 1] >= rsiWmaArr[i - 1];

    return {
      ...c,
      isClosed: c.isClosed !== false,
      isDayFirstCandle: c.time.endsWith('09:15'),
      ema9: Number(ema9[i].toFixed(2)),
      ema14: Number(ema14[i].toFixed(2)),
      ema21: Number(ema21[i].toFixed(2)),
      ema71: Number(ema71[i].toFixed(2)),
      hull: Number(hull[i].toFixed(2)),
      hullBull,
      stFast: Number(stFast.line[i].toFixed(2)),
      stFastDir: stFast.dir[i],
      stSlow: Number(stSlow.line[i].toFixed(2)),
      stSlowDir: stSlow.dir[i],
      renkoDir: renkoDirs[i],
      smcBias: currSmcBias,
      smcEvent,
      volSma: Math.round(volSma),
      kcUpper: kcUpperVal,
      kcMiddle: kcMiddleVal,
      kcLower: kcLowerVal,
      kcAtr: kcAtrVal,
      kcGoodVolume,
      kcBullSetup,
      kcBearSetup,
      rsi4: rsi4Val,
      rsiWma21: rsiWmaVal,
      vwap: spotVwapArr[i],
      rsiCrossUp,
      rsiCrossDown,
      emaBull,
      emaBear,
      emaCrossUp,
      emaCrossDown,
      stGreen,
      stRed,
      bullAligned,
      bearAligned,
      bullScore,
      bearScore,
      direction,
    };
  });

  let pendingBullHigh: number | null = null;
  let pendingBearLow: number | null = null;
  let pendingRsiBull: { high: number; low: number; time: string } | null = null;
  let pendingRsiBear: { high: number; low: number; time: string } | null = null;

  return preliminary.map((bar, i) => {
    const prev = i > 0 ? preliminary[i - 1] : null;
    const barClosed = bar.isClosed !== false;
    const freshCrossoverBull =
      bar.emaCrossUp && bar.stGreen && (!cfg.requireEma71Filter || bar.close > bar.ema71);
    const freshCrossoverBear =
      bar.emaCrossDown && bar.stRed && (!cfg.requireEma71Filter || bar.close < bar.ema71);
    const stCatchupBull =
      i > 0 && bar.emaBull && bar.stGreen && prev !== null && !prev.stGreen;
    const stCatchupBear =
      i > 0 && bar.emaBear && bar.stRed && prev !== null && !prev.stRed;
    const dayFirstBull =
      cfg.checkFromDayFirstCandle && bar.isDayFirstCandle && bar.bullAligned;
    const dayFirstBear =
      cfg.checkFromDayFirstCandle && bar.isDayFirstCandle && bar.bearAligned;

    const rawBullSetup = freshCrossoverBull || stCatchupBull || dayFirstBull;
    const rawBearSetup = freshCrossoverBear || stCatchupBear || dayFirstBear;

    const bullTrigger = barClosed && rawBullSetup;
    const bearTrigger = barClosed && rawBearSetup;

    let triggerReason = 'Awaiting closed candle with EMA 9/21 + SuperTrend confirmation';
    if (!barClosed) {
      if (rawBullSetup || bar.bullAligned) {
        triggerReason = `Forming 15m candle (${bar.time}) showing Bullish EMA + SuperTrend — wait for candle close`;
      } else if (rawBearSetup || bar.bearAligned) {
        triggerReason = `Forming 15m candle (${bar.time}) showing Bearish EMA + SuperTrend — wait for candle close`;
      } else {
        triggerReason = `Forming 15m candle (${bar.time}) — waiting for close + SuperTrend signal`;
      }
    } else if (bullTrigger) {
      if (freshCrossoverBull) {
        triggerReason = `Closed candle (${bar.time}): EMA 9 crossed above EMA 21 AND ST(21,1) & ST(14,2) GREEN`;
      } else if (dayFirstBull) {
        triggerReason = `Closed 1st Candle (${bar.time}): EMA 9 > EMA 21 & Dual SuperTrend GREEN`;
      } else {
        triggerReason = `Closed candle (${bar.time}): EMA 9 > EMA 21 & SuperTrend flipped GREEN`;
      }
    } else if (bearTrigger) {
      if (freshCrossoverBear) {
        triggerReason = `Closed candle (${bar.time}): EMA 9 crossed below EMA 21 AND ST(21,1) & ST(14,2) RED`;
      } else if (dayFirstBear) {
        triggerReason = `Closed 1st Candle (${bar.time}): EMA 9 < EMA 21 & Dual SuperTrend RED`;
      } else {
        triggerReason = `Closed candle (${bar.time}): EMA 9 < EMA 21 & SuperTrend flipped RED`;
      }
    } else if (bar.bullAligned) {
      triggerReason = 'EMA 9 > EMA 21 & Dual SuperTrend GREEN active (awaiting fresh closed trigger)';
    } else if (bar.bearAligned) {
      triggerReason = 'EMA 9 < EMA 21 & Dual SuperTrend RED active (awaiting fresh closed trigger)';
    }

    // Keltner Channel (50, 1) + Volume + High/Low Break Trigger
    if (pendingBullHigh !== null && bar.close < bar.kcMiddle) {
      pendingBullHigh = null;
    }
    if (pendingBearLow !== null && bar.close > bar.kcMiddle) {
      pendingBearLow = null;
    }

    let kcBullTrigger = false;
    let kcBearTrigger = false;
    let kcSetupHigh: number | null = pendingBullHigh;
    let kcSetupLow: number | null = pendingBearLow;
    let kcReason = `Inside Keltner (${cfg.kcPeriod},${cfg.kcMult}) or awaiting high volume breakout`;

    if (pendingBullHigh !== null && bar.high > pendingBullHigh && bar.close > bar.kcMiddle) {
      kcBullTrigger = true;
      kcSetupHigh = pendingBullHigh;
      kcReason = `Broke KC(${cfg.kcPeriod},${cfg.kcMult}) breakout candle High ${pendingBullHigh.toFixed(1)} with volume · BUY ATM CE`;
      pendingBullHigh = bar.kcBullSetup ? bar.high : null;
    } else if (bar.kcBullSetup) {
      pendingBullHigh = bar.high;
      pendingBearLow = null;
      kcSetupHigh = bar.high;
      kcSetupLow = null;
      kcReason = `Closed above KC Upper (${bar.kcUpper.toFixed(1)}) + High Vol · Buy ATM CE on High > ${bar.high.toFixed(1)}`;
    } else if (pendingBearLow !== null && bar.low < pendingBearLow && bar.close < bar.kcMiddle) {
      kcBearTrigger = true;
      kcSetupLow = pendingBearLow;
      kcReason = `Broke KC(${cfg.kcPeriod},${cfg.kcMult}) breakdown candle Low ${pendingBearLow.toFixed(1)} with volume · BUY ATM PE`;
      pendingBearLow = bar.kcBearSetup ? bar.low : null;
    } else if (bar.kcBearSetup) {
      pendingBearLow = bar.low;
      pendingBullHigh = null;
      kcSetupLow = bar.low;
      kcSetupHigh = null;
      kcReason = `Closed below KC Lower (${bar.kcLower.toFixed(1)}) + High Vol · Buy ATM PE on Low < ${bar.low.toFixed(1)}`;
    } else if (bar.close > bar.kcUpper) {
      kcReason = `Above KC Upper (${bar.kcUpper.toFixed(1)}) · Waiting for Vol >= ${cfg.kcVolumeMult}x SMA`;
    } else if (bar.close < bar.kcLower) {
      kcReason = `Below KC Lower (${bar.kcLower.toFixed(1)}) · Waiting for Vol >= ${cfg.kcVolumeMult}x SMA`;
    }

    // RSI(4) + WMA(21) Oscillator Crossover + Same-Candle High/Low Trigger & SL (Pure RSI/WMA, no EMA14 gate)
    if (pendingRsiBull !== null) {
      if (
        bar.rsiCrossDown ||
        (bar.low < pendingRsiBull.low && bar.open <= pendingRsiBull.high)
      ) {
        pendingRsiBull = null;
      }
    }
    if (pendingRsiBear !== null) {
      if (
        bar.rsiCrossUp ||
        (bar.high > pendingRsiBear.high && bar.open >= pendingRsiBear.low)
      ) {
        pendingRsiBear = null;
      }
    }

    let rsiBullTrigger = false;
    let rsiBearTrigger = false;
    let rsiSetupHigh: number | null = pendingRsiBull ? pendingRsiBull.high : null;
    let rsiSetupLow: number | null = pendingRsiBear ? pendingRsiBear.low : null;
    let rsiSlLevel: number | null = pendingRsiBull
      ? pendingRsiBull.low
      : pendingRsiBear
        ? pendingRsiBear.high
        : null;
    let rsiSetupTime: string | null = pendingRsiBull
      ? pendingRsiBull.time
      : pendingRsiBear
        ? pendingRsiBear.time
        : null;
    let rsiReason =
      bar.rsi4 >= bar.rsiWma21
        ? `RSI(${cfg.rsiPeriod}) ${bar.rsi4.toFixed(1)} > WMA(${cfg.rsiWmaPeriod}) ${bar.rsiWma21.toFixed(1)} · Bullish Momentum`
        : `RSI(${cfg.rsiPeriod}) ${bar.rsi4.toFixed(1)} < WMA(${cfg.rsiWmaPeriod}) ${bar.rsiWma21.toFixed(1)} · Bearish Momentum`;

    if (pendingRsiBull !== null && bar.high > pendingRsiBull.high) {
      rsiBullTrigger = true;
      rsiSetupHigh = pendingRsiBull.high;
      rsiSetupLow = pendingRsiBull.low;
      rsiSlLevel = pendingRsiBull.low;
      rsiSetupTime = pendingRsiBull.time;
      rsiReason = `Broke Cross High ${pendingRsiBull.high.toFixed(1)} (armed ${pendingRsiBull.time}) · Enter ATM CE when Option hits VWAP ±₹${RSI_OPTION_VWAP_TOLERANCE} (SL ${pendingRsiBull.low.toFixed(1)})`;
      pendingRsiBull = null;
    } else if (pendingRsiBear !== null && bar.low < pendingRsiBear.low) {
      rsiBearTrigger = true;
      rsiSetupHigh = pendingRsiBear.high;
      rsiSetupLow = pendingRsiBear.low;
      rsiSlLevel = pendingRsiBear.high;
      rsiSetupTime = pendingRsiBear.time;
      rsiReason = `Broke Cross Low ${pendingRsiBear.low.toFixed(1)} (armed ${pendingRsiBear.time}) · Enter ATM PE when Option hits VWAP ±₹${RSI_OPTION_VWAP_TOLERANCE} (SL ${pendingRsiBear.high.toFixed(1)})`;
      pendingRsiBear = null;
    }

    if (bar.rsiCrossUp) {
      pendingRsiBear = null;
      pendingRsiBull = { high: bar.high, low: bar.low, time: bar.time };
      if (!rsiBullTrigger) {
        rsiSetupHigh = bar.high;
        rsiSetupLow = bar.low;
        rsiSlLevel = bar.low;
        rsiSetupTime = bar.time;
        rsiReason = `RSI(${cfg.rsiPeriod}) crossed ABOVE WMA(${cfg.rsiWmaPeriod}) · ARMED CE → Watch ATM+${RSI_STRIKE_OFFSET} CE for Option VWAP touch (±₹${RSI_OPTION_VWAP_TOLERANCE}) [spot breakout ignored]`;
      }
    } else if (bar.rsiCrossDown) {
      pendingRsiBull = null;
      pendingRsiBear = { high: bar.high, low: bar.low, time: bar.time };
      if (!rsiBearTrigger) {
        rsiSetupHigh = bar.high;
        rsiSetupLow = bar.low;
        rsiSlLevel = bar.high;
        rsiSetupTime = bar.time;
        rsiReason = `RSI(${cfg.rsiPeriod}) crossed BELOW WMA(${cfg.rsiWmaPeriod}) · ARMED PE → Watch ATM-${RSI_STRIKE_OFFSET} PE for Option VWAP touch (±₹${RSI_OPTION_VWAP_TOLERANCE}) [spot breakout ignored]`;
      }
    }

    return {
      ...bar,
      kcBullTrigger,
      kcBearTrigger,
      kcSetupHigh,
      kcSetupLow,
      kcReason,
      rsiBullTrigger,
      rsiBearTrigger,
      rsiSetupHigh,
      rsiSetupLow,
      rsiSlLevel,
      rsiSetupTime,
      rsiReason,
      bullTrigger,
      bearTrigger,
      triggerReason,
    };
  });
}

export function scanKeltnerScanner(
  bars: ComputedBar[],
  cfg: StrategyConfig
): KeltnerScanResult {
  const latestBar = bars[bars.length - 1];
  const dayPrefix = latestBar.time.split(' ')[0] ?? 'D1';
  const dayBars = bars.filter((b) => b.time.startsWith(`${dayPrefix} `));

  let activeState: {
    status: 'TRIGGERED' | 'ARMED';
    direction: 'CE' | 'PE';
    bar: ComputedBar;
  } | null = null;

  for (const b of dayBars) {
    if (activeState) {
      if (activeState.direction === 'CE' && b.close < b.kcMiddle) {
        activeState = null;
      } else if (activeState.direction === 'PE' && b.close > b.kcMiddle) {
        activeState = null;
      }
    }

    if (b.kcBullTrigger) {
      activeState = { status: 'TRIGGERED', direction: 'CE', bar: b };
    } else if (b.kcBearTrigger) {
      activeState = { status: 'TRIGGERED', direction: 'PE', bar: b };
    } else if (b.kcBullSetup) {
      activeState = { status: 'ARMED', direction: 'CE', bar: b };
    } else if (b.kcBearSetup) {
      activeState = { status: 'ARMED', direction: 'PE', bar: b };
    }
  }

  const refBar = activeState?.bar ?? latestBar;
  const status: 'TRIGGERED' | 'ARMED' | 'WAIT' = activeState?.status ?? 'WAIT';
  const direction: 'CE' | 'PE' =
    activeState?.direction ?? (latestBar.close >= latestBar.kcMiddle ? 'CE' : 'PE');

  let entrySpot = latestBar.close;
  let setupTriggerLevel: number | null = null;

  if (status === 'TRIGGERED') {
    setupTriggerLevel =
      direction === 'CE' ? refBar.kcSetupHigh : refBar.kcSetupLow;
    entrySpot =
      setupTriggerLevel !== null
        ? Number(
            (direction === 'CE'
              ? Math.max(setupTriggerLevel, refBar.open)
              : Math.min(setupTriggerLevel, refBar.open)
            ).toFixed(2)
          )
        : refBar.close;
  } else if (status === 'ARMED') {
    setupTriggerLevel = direction === 'CE' ? refBar.high : refBar.low;
    entrySpot = setupTriggerLevel;
  } else {
    setupTriggerLevel =
      direction === 'CE' ? latestBar.kcUpper : latestBar.kcLower;
  }

  const spotSl = latestBar.kcMiddle;
  const spotRisk = Number(
    Math.max(
      5,
      direction === 'CE' ? entrySpot - spotSl : spotSl - entrySpot
    ).toFixed(2)
  );
  const spotTarget = Number(
    (direction === 'CE'
      ? entrySpot + spotRisk * 2
      : entrySpot - spotRisk * 2
    ).toFixed(2)
  );

  return {
    dayPrefix,
    dayBars,
    status,
    direction,
    signalTime: refBar.time,
    entrySpot,
    setupTriggerLevel,
    spotSl,
    spotRisk,
    spotTarget,
    reason:
      status === 'WAIT'
        ? `Awaiting close beyond KC(${cfg.kcPeriod},${cfg.kcMult}) with volume >= ${cfg.kcVolumeMult}x SMA`
        : refBar.kcReason,
    latestBar,
  };
}

export function calculateKeltnerOptionRisk(params: {
  optionEntry: number;
  entrySpot: number;
  kcMiddleSpot: number;
  optionType: 'CE' | 'PE';
  optionDelta: number;
}): {
  spotRiskPts: number;
  optionRiskPts: number;
  optionSlValue: number;
  optionRewardPts: number;
  optionTargetValue: number;
} {
  const { optionEntry, entrySpot, kcMiddleSpot, optionType, optionDelta } = params;
  const spotRiskPts = Number(
    Math.max(
      5,
      optionType === 'CE'
        ? entrySpot - kcMiddleSpot
        : kcMiddleSpot - entrySpot
    ).toFixed(2)
  );
  const rawOptRisk = Math.max(5, spotRiskPts * Math.max(0.25, optionDelta));
  const optionRiskPts = Number(
    Math.min(Math.max(1, optionEntry - 1), rawOptRisk).toFixed(2)
  );
  const optionSlValue = Number(Math.max(1, optionEntry - optionRiskPts).toFixed(2));
  const optionRewardPts = Number((optionRiskPts * 2).toFixed(2));
  const optionTargetValue = Number((optionEntry + optionRewardPts).toFixed(2));
  return {
    spotRiskPts,
    optionRiskPts,
    optionSlValue,
    optionRewardPts,
    optionTargetValue,
  };
}

export function getKeltnerChecklist(
  bar: ComputedBar,
  scan: KeltnerScanResult,
  cfg: StrategyConfig
): IndicatorCheck[] {
  const volRatio = bar.volSma > 0 ? bar.volume / bar.volSma : 0;
  return [
    {
      label: `Keltner (${cfg.kcPeriod}, ${cfg.kcMult}) Breakout Close`,
      bullish: bar.close > bar.kcUpper,
      bearish: bar.close < bar.kcLower,
      valueText: `Close ${bar.close.toFixed(1)} · Upper ${bar.kcUpper.toFixed(1)} · Lower ${bar.kcLower.toFixed(1)}`,
    },
    {
      label: `Volume Expansion (>= ${cfg.kcVolumeMult}x Vol SMA ${cfg.volumeSmaPeriod})`,
      bullish: bar.kcGoodVolume && bar.close >= bar.kcMiddle,
      bearish: bar.kcGoodVolume && bar.close < bar.kcMiddle,
      valueText:
        bar.volSma > 0
          ? `Vol ${bar.volume.toLocaleString('en-IN')} (${volRatio.toFixed(2)}x SMA)`
          : 'Range Expansion Proxy Active',
    },
    {
      label: 'Breakout Candle High / Low Trigger',
      bullish: scan.direction === 'CE' && scan.status === 'TRIGGERED',
      bearish: scan.direction === 'PE' && scan.status === 'TRIGGERED',
      valueText:
        scan.setupTriggerLevel !== null
          ? `${scan.status}: ${scan.direction === 'CE' ? 'High >' : 'Low <'} ${scan.setupTriggerLevel.toFixed(1)}`
          : 'Awaiting setup candle',
    },
    {
      label: `SL at KC Middle Band (EMA ${cfg.kcPeriod}) & 1:2 Target`,
      bullish: scan.direction === 'CE',
      bearish: scan.direction === 'PE',
      valueText: `KC Mid SL ${scan.spotSl.toFixed(1)} (-${scan.spotRisk.toFixed(1)}p) · 1:2 Tgt ${scan.spotTarget.toFixed(1)} (+${(scan.spotRisk * 2).toFixed(1)}p)`,
    },
  ];
}

export function scanRsiWmaScanner(
  bars: ComputedBar[],
  cfg: StrategyConfig
): RsiWmaScanResult {
  const latestBar = bars[bars.length - 1];
  const dayKey = splitBarTime(latestBar.time).dayKey;
  const dayPrefix = dayKey || (latestBar.time.split(' ')[0] ?? 'D1');
  const dayBars = bars.filter((b) => splitBarTime(b.time).dayKey === dayKey);

  type RsiActiveState = {
    status: 'TRIGGERED' | 'ARMED';
    direction: 'CE' | 'PE';
    bar: ComputedBar;
    setupTime: string;
    entrySpot: number;
    slSpot: number;
    triggerLevel: number;
  };
  let activeState: RsiActiveState | null = null;

  // Spot breakout is ignored for RSI/WMA entry: track the latest Spot armed candle (including carried from prior day)
  for (const b of bars) {
    if (b.rsiCrossUp) {
      activeState = {
        status: 'ARMED',
        direction: 'CE',
        bar: b,
        setupTime: b.time,
        entrySpot: b.close,
        slSpot: b.low,
        triggerLevel: b.high,
      };
    } else if (b.rsiCrossDown) {
      activeState = {
        status: 'ARMED',
        direction: 'PE',
        bar: b,
        setupTime: b.time,
        entrySpot: b.close,
        slSpot: b.high,
        triggerLevel: b.low,
      };
    }
  }

  const refBar = activeState?.bar ?? latestBar;
  const status: 'TRIGGERED' | 'ARMED' | 'WAIT' = activeState?.status ?? 'WAIT';
  const direction: 'CE' | 'PE' =
    activeState?.direction ?? (latestBar.rsi4 >= latestBar.rsiWma21 ? 'CE' : 'PE');

  const entrySpot = activeState ? activeState.entrySpot : latestBar.close;
  const setupTriggerLevel = activeState ? activeState.triggerLevel : null;
  const spotSl = activeState
    ? activeState.slSpot
    : direction === 'CE'
      ? latestBar.low
      : latestBar.high;

  const spotRisk = Number(
    Math.max(
      5,
      direction === 'CE' ? entrySpot - spotSl : spotSl - entrySpot
    ).toFixed(2)
  );
  const spotTarget = Number(
    (direction === 'CE'
      ? entrySpot + spotRisk * 3
      : entrySpot - spotRisk * 3
    ).toFixed(2)
  );

  return {
    dayPrefix,
    dayBars,
    status,
    direction,
    signalTime: refBar.time,
    setupTime: activeState?.setupTime ?? refBar.time,
    entrySpot,
    setupTriggerLevel,
    spotSl,
    spotRisk,
    spotTarget,
    reason:
      status === 'WAIT'
        ? `RSI(${cfg.rsiPeriod}) ${latestBar.rsi4.toFixed(1)} vs WMA(${cfg.rsiWmaPeriod}) ${latestBar.rsiWma21.toFixed(1)} · Awaiting crossover`
        : refBar.rsiReason,
    latestBar,
  };
}

export function calculateRsiWmaOptionRisk(params: {
  optionEntry: number;
  entrySpot: number;
  candleSlSpot: number;
  optionType: 'CE' | 'PE';
  optionDelta: number;
  mode?: 'rsi_wma' | 'btst';
}): {
  spotRiskPts: number;
  optionRiskPts: number;
  optionSlValue: number;
  optionOneToOneValue: number;
  optionTarget1Value: number;
  optionTarget2Value: number;
  optionTarget3Value: number;
  optionTslAt1R: number;
  optionTslAt2R: number;
  optionTslAt3R: number;
  optionRewardPts: number;
  optionTargetValue: number;
} {
  const {
    optionEntry,
    entrySpot,
    candleSlSpot,
    optionType,
    optionDelta,
    mode = 'rsi_wma',
  } = params;
  const spotRiskPts = Number(
    Math.max(
      5,
      optionType === 'CE'
        ? entrySpot - candleSlSpot
        : candleSlSpot - entrySpot
    ).toFixed(2)
  );
  const rawOptRisk = Math.max(5, spotRiskPts * Math.max(0.25, optionDelta));
  const optionRiskPts = Number(
    Math.min(Math.max(1, optionEntry - 1), rawOptRisk).toFixed(2)
  );
  const optionSlValue = Number(Math.max(1, optionEntry - optionRiskPts).toFixed(2));
  const optionTarget1Value = Number((optionEntry + optionRiskPts).toFixed(2));
  const optionTarget2Value = Number((optionEntry + optionRiskPts * 2).toFixed(2));
  const optionTarget3Value = Number((optionEntry + optionRiskPts * 3).toFixed(2));
  const optionOneToOneValue = optionTarget1Value;
  const optionTslAt1R =
    mode === 'btst'
      ? Number((optionEntry + optionRiskPts * 0.5).toFixed(2))
      : Number(optionEntry.toFixed(2));
  const optionTslAt2R = Number((optionEntry + optionRiskPts * 1.5).toFixed(2));
  const optionTslAt3R = Number((optionEntry + optionRiskPts * 2.5).toFixed(2));
  const optionRewardPts =
    mode === 'btst'
      ? Number((optionRiskPts * 2).toFixed(2))
      : Number((optionRiskPts * 3).toFixed(2));
  const optionTargetValue = Number((optionEntry + optionRewardPts).toFixed(2));
  return {
    spotRiskPts,
    optionRiskPts,
    optionSlValue,
    optionOneToOneValue,
    optionTarget1Value,
    optionTarget2Value,
    optionTarget3Value,
    optionTslAt1R,
    optionTslAt2R,
    optionTslAt3R,
    optionRewardPts,
    optionTargetValue,
  };
}

export function getRsiWmaChecklist(
  bar: ComputedBar,
  scan: RsiWmaScanResult,
  cfg: StrategyConfig
): IndicatorCheck[] {
  return [
    {
      label: `RSI(${cfg.rsiPeriod}) vs WMA(${cfg.rsiWmaPeriod}) Oscillator (No EMA14 Filter)`,
      bullish: bar.rsi4 > bar.rsiWma21,
      bearish: bar.rsi4 < bar.rsiWma21,
      valueText: `RSI(${cfg.rsiPeriod}) ${bar.rsi4.toFixed(2)} vs WMA(${cfg.rsiWmaPeriod}) ${bar.rsiWma21.toFixed(2)} (${bar.rsiCrossUp ? 'CROSS UP' : bar.rsiCrossDown ? 'CROSS DOWN' : bar.rsi4 >= bar.rsiWma21 ? 'ABOVE' : 'BELOW'})`,
    },
    {
      label: 'Crossover Candle High / Low Entry Trigger',
      bullish: scan.direction === 'CE' && scan.status === 'TRIGGERED',
      bearish: scan.direction === 'PE' && scan.status === 'TRIGGERED',
      valueText:
        scan.setupTriggerLevel !== null
          ? `${scan.status}: ${scan.direction === 'CE' ? 'High >' : 'Low <'} ${scan.setupTriggerLevel.toFixed(1)}`
          : 'Awaiting crossover candle',
    },
    {
      label: 'SL = Armed L/H · 1:3 Target · T1→Entry · T2→1.5R · T3→2.5R TSL',
      bullish: scan.direction === 'CE',
      bearish: scan.direction === 'PE',
      valueText: `SL ${scan.spotSl.toFixed(1)} (-${scan.spotRisk.toFixed(1)}p) · 1:3 Tgt ${scan.spotTarget.toFixed(1)} (+${(scan.spotRisk * 3).toFixed(1)}p)`,
    },
  ];
}

export function scanBtstScanner(
  bars: ComputedBar[],
  cfg: StrategyConfig
): BtstScanResult {
  const latestBar = bars[bars.length - 1];
  const dayPrefix = splitBarTime(latestBar.time).dayKey || (latestBar.time.split(' ')[0] ?? 'D1');
  const dayBars = bars.filter((b) => splitBarTime(b.time).dayKey === dayPrefix);

  const latestHhmm = splitBarTime(latestBar.time).hhmm;
  const inBtstWindow = latestHhmm >= '15:20' && latestHhmm <= '15:30';
  const windowLabel =
    latestHhmm >= '15:20' && latestHhmm <= '15:30'
      ? '5m · AFTER 3:20 PM BTST WINDOW'
      : latestHhmm === '15:15'
        ? '5m · 15:15 CANDLE (CLOSES AT 3:20 PM)'
        : '5m · WAITING FOR 3:20 PM WINDOW';

  // For BTST (5m · after 3:20 PM): check RSI(4) > 70 for ATM CE and RSI(4) < 30 for ATM PE.
  // 15:15 5m candle (closing at 3:20 PM) pre-arms the alert; 15:20–15:30 triggers ATM CE/PE alert immediately without H/L break wait.
  let armed1515: {
    direction: 'CE' | 'PE';
    bar: ComputedBar;
    slSpot: number;
  } | null = null;

  let btstTriggered: {
    direction: 'CE' | 'PE';
    bar: ComputedBar;
    setupTime: string;
    entrySpot: number;
    slSpot: number;
    triggerLevel: number | null;
    reason: string;
  } | null = null;

  for (const b of dayBars) {
    const { hhmm } = splitBarTime(b.time);

    if (hhmm === '15:15') {
      if (b.rsi4 > 70) {
        armed1515 = { direction: 'CE', bar: b, slSpot: b.low };
      } else if (b.rsi4 < 30) {
        armed1515 = { direction: 'PE', bar: b, slSpot: b.high };
      }
    }

    if (hhmm >= '15:20' && hhmm <= '15:30' && btstTriggered === null) {
      if (b.rsi4 > 70) {
        btstTriggered = {
          direction: 'CE',
          bar: b,
          setupTime: b.time,
          entrySpot: b.close,
          slSpot: b.low,
          triggerLevel: b.close,
          reason: `5m BTST Alert after 3:20 PM (${b.time}): RSI(${cfg.rsiPeriod}) = ${b.rsi4.toFixed(1)} (> 70) → Condition formed for ATM CE`,
        };
      } else if (b.rsi4 < 30) {
        btstTriggered = {
          direction: 'PE',
          bar: b,
          setupTime: b.time,
          entrySpot: b.close,
          slSpot: b.high,
          triggerLevel: b.close,
          reason: `5m BTST Alert after 3:20 PM (${b.time}): RSI(${cfg.rsiPeriod}) = ${b.rsi4.toFixed(1)} (< 30) → Condition formed for ATM PE`,
        };
      }
    }
  }

  let status: 'TRIGGERED' | 'ARMED' | 'WAIT' = 'WAIT';
  let direction: 'CE' | 'PE' =
    latestBar.rsi4 > 70
      ? 'CE'
      : latestBar.rsi4 < 30
        ? 'PE'
        : latestBar.rsi4 >= 50
          ? 'CE'
          : 'PE';
  let signalBar = latestBar;
  let setupTime = latestBar.time;
  let entrySpot = latestBar.close;
  let setupTriggerLevel: number | null = null;
  let spotSl = direction === 'CE' ? latestBar.low : latestBar.high;
  let reason = `Awaiting 5m BTST condition after 3:20 PM: RSI(${cfg.rsiPeriod}) > 70 for ATM CE or < 30 for ATM PE (Current 5m RSI: ${latestBar.rsi4.toFixed(1)})`;

  if (btstTriggered !== null) {
    status = 'TRIGGERED';
    direction = btstTriggered.direction;
    signalBar = btstTriggered.bar;
    setupTime = btstTriggered.setupTime;
    entrySpot = btstTriggered.entrySpot;
    setupTriggerLevel = btstTriggered.triggerLevel;
    spotSl = btstTriggered.slSpot;
    reason = btstTriggered.reason;
  } else if (armed1515 !== null && latestHhmm < '15:20') {
    status = 'ARMED';
    direction = armed1515.direction;
    signalBar = armed1515.bar;
    setupTime = armed1515.bar.time;
    entrySpot = armed1515.bar.close;
    setupTriggerLevel = armed1515.bar.close;
    spotSl = armed1515.slSpot;
    reason = `5m 15:15 Pre-Alert (${armed1515.bar.time}): RSI(${cfg.rsiPeriod}) = ${armed1515.bar.rsi4.toFixed(1)} (${direction === 'CE' ? '> 70' : '< 30'}) → Triggers ATM ${direction} alert after 3:20 PM`;
  }

  const spotRisk = Number(
    Math.max(5, direction === 'CE' ? entrySpot - spotSl : spotSl - entrySpot).toFixed(2)
  );
  const spotTarget = Number(
    (direction === 'CE' ? entrySpot + spotRisk * 2 : entrySpot - spotRisk * 2).toFixed(2)
  );

  return {
    dayPrefix,
    dayBars,
    status,
    direction,
    inBtstWindow,
    windowLabel,
    signalTime: signalBar.time,
    setupTime,
    entrySpot,
    setupTriggerLevel,
    spotSl,
    spotRisk,
    spotTarget,
    strikeOffset: 0,
    reason,
    latestBar,
  };
}

export function getBtstChecklist(
  bar: ComputedBar,
  scan: BtstScanResult,
  cfg: StrategyConfig
): IndicatorCheck[] {
  return [
    {
      label: 'BTST Closing Window (5m · 15:20 – 15:30 IST)',
      bullish: scan.inBtstWindow && scan.direction === 'CE',
      bearish: scan.inBtstWindow && scan.direction === 'PE',
      valueText: scan.windowLabel,
    },
    {
      label: `5m RSI(${cfg.rsiPeriod}) Threshold: > 70 for ATM CE · < 30 for ATM PE`,
      bullish: bar.rsi4 > 70,
      bearish: bar.rsi4 < 30,
      valueText: `RSI(${cfg.rsiPeriod}) ${bar.rsi4.toFixed(2)} — ${
        bar.rsi4 > 70
          ? '> 70 (ATM CE CONDITION FORMED)'
          : bar.rsi4 < 30
            ? '< 30 (ATM PE CONDITION FORMED)'
            : 'Inside 30–70 (No BTST Alert)'
      }`,
    },
    {
      label: 'Direct 5m After 3:20 PM Alert Trigger (No H/L Breakout Wait)',
      bullish: scan.status === 'TRIGGERED' && scan.direction === 'CE',
      bearish: scan.status === 'TRIGGERED' && scan.direction === 'PE',
      valueText:
        scan.status === 'TRIGGERED'
          ? `ALERT TRIGGERED: 5m RSI(${cfg.rsiPeriod}) ${scan.direction === 'CE' ? '> 70' : '< 30'} → Buy ATM ${scan.direction}`
          : scan.status === 'ARMED'
            ? `PRE-ARMED (15:15 5m RSI ${scan.direction === 'CE' ? '> 70' : '< 30'}) → Alert after 3:20 PM`
            : 'Waiting for 5m RSI > 70 (CE) or < 30 (PE) after 3:20 PM',
    },
    {
      label: 'Strike Selection: ATM Strike (CE = ATM / PE = ATM)',
      bullish: scan.direction === 'CE' && (bar.rsi4 > 70 || scan.status !== 'WAIT'),
      bearish: scan.direction === 'PE' && (bar.rsi4 < 30 || scan.status !== 'WAIT'),
      valueText: `ATM ${scan.direction} · Exit Next Morning (09:15–09:30)`,
    },
  ];
}

export interface RealtimeEmaVerdict {
  status: 'BUY_CE' | 'BUY_PE' | 'WAIT';
  direction: 'CE' | 'PE';
  signalBar: ComputedBar;
  signalSpot: number;
  signalTime: string;
  entryCandleClosed: boolean;
  pendingClose: boolean;
  reason: string;
}

export function scanDayFromFirstCandle(
  candles: Candle[],
  cfg: StrategyConfig
): {
  dayPrefix: string;
  dayBars: ComputedBar[];
  firstTriggeredBar: ComputedBar | null;
  latestTriggeredBar: ComputedBar | null;
  latestClosedBar: ComputedBar;
  latestBar: ComputedBar;
} {
  const allBars = computeBars(candles, cfg);
  const latestBar = allBars[allBars.length - 1];
  const dayPrefix = latestBar.time.split(' ')[0] ?? 'D1';
  const dayBars = allBars.filter((b) => b.time.startsWith(`${dayPrefix} `));
  const closedDayBars = dayBars.filter((b) => b.isClosed !== false);
  const latestClosedBar =
    closedDayBars[closedDayBars.length - 1] ??
    [...allBars].reverse().find((b) => b.isClosed !== false) ??
    latestBar;
  const firstTriggeredBar =
    dayBars.find((b) => b.isClosed !== false && (b.bullTrigger || b.bearTrigger)) ?? null;
  const latestTriggeredBar =
    [...dayBars].reverse().find((b) => b.isClosed !== false && (b.bullTrigger || b.bearTrigger)) ?? null;

  return {
    dayPrefix,
    dayBars,
    firstTriggeredBar,
    latestTriggeredBar,
    latestClosedBar,
    latestBar,
  };
}

export function getRealtimeEmaVerdict(scan: {
  dayBars: ComputedBar[];
  firstTriggeredBar: ComputedBar | null;
  latestTriggeredBar: ComputedBar | null;
  latestClosedBar: ComputedBar;
  latestBar: ComputedBar;
}): RealtimeEmaVerdict {
  const { latestTriggeredBar, latestClosedBar, latestBar } = scan;

  if (latestBar.isClosed !== false && latestBar.bullTrigger) {
    return {
      status: 'BUY_CE',
      direction: 'CE',
      signalBar: latestBar,
      signalSpot: latestBar.close,
      signalTime: latestBar.time,
      entryCandleClosed: true,
      pendingClose: false,
      reason: latestBar.triggerReason,
    };
  }

  if (latestBar.isClosed !== false && latestBar.bearTrigger) {
    return {
      status: 'BUY_PE',
      direction: 'PE',
      signalBar: latestBar,
      signalSpot: latestBar.close,
      signalTime: latestBar.time,
      entryCandleClosed: true,
      pendingClose: false,
      reason: latestBar.triggerReason,
    };
  }

  if (latestTriggeredBar && latestTriggeredBar.isClosed !== false) {
    if (latestTriggeredBar.bullTrigger && latestClosedBar.bullAligned) {
      return {
        status: 'BUY_CE',
        direction: 'CE',
        signalBar: latestTriggeredBar,
        signalSpot: latestBar.close,
        signalTime: latestTriggeredBar.time,
        entryCandleClosed: true,
        pendingClose: false,
        reason: `${latestTriggeredBar.triggerReason} · Closed entry active`,
      };
    }
    if (latestTriggeredBar.bearTrigger && latestClosedBar.bearAligned) {
      return {
        status: 'BUY_PE',
        direction: 'PE',
        signalBar: latestTriggeredBar,
        signalSpot: latestBar.close,
        signalTime: latestTriggeredBar.time,
        entryCandleClosed: true,
        pendingClose: false,
        reason: `${latestTriggeredBar.triggerReason} · Closed entry active`,
      };
    }
  }

  const isForming = latestBar.isClosed === false;
  const tentativeBull = isForming && latestBar.bullAligned;
  const tentativeBear = isForming && latestBar.bearAligned;
  const pendingClose = tentativeBull || tentativeBear;
  const biasDir: 'CE' | 'PE' = tentativeBull
    ? 'CE'
    : tentativeBear
      ? 'PE'
      : latestBar.emaBear || latestBar.stFastDir === -1
        ? 'PE'
        : 'CE';

  const waitReason = pendingClose
    ? `Forming 15m candle (${latestBar.time}) showing ${tentativeBull ? 'Bullish' : 'Bearish'} EMA + SuperTrend signal — WAIT for candle close before entering`
    : isForming
      ? `Forming 15m candle (${latestBar.time}) — waiting for close + SuperTrend confirmation`
      : latestBar.triggerReason;

  return {
    status: 'WAIT',
    direction: biasDir,
    signalBar: latestBar,
    signalSpot: latestBar.close,
    signalTime: latestBar.time,
    entryCandleClosed: false,
    pendingClose,
    reason: waitReason,
  };
}

export function getIndicatorChecklist(bar: ComputedBar): IndicatorCheck[] {
  return [
    {
      label: 'Primary Rule 1: EMA 9 / 21 Crossover',
      bullish: bar.emaBull,
      bearish: bar.emaBear,
      valueText: `${bar.ema9.toFixed(1)} vs ${bar.ema21.toFixed(1)} (${
        bar.emaCrossUp
          ? 'CROSS UP'
          : bar.emaCrossDown
            ? 'CROSS DOWN'
            : bar.emaBull
              ? '9 > 21'
              : '9 < 21'
      })`,
    },
    {
      label: 'Primary Rule 2: SuperTrend (21,1) & (14,2)',
      bullish: bar.stGreen,
      bearish: bar.stRed,
      valueText: `ST1(21,1) ${bar.stFastDir === 1 ? 'GREEN' : 'RED'} · ST2(14,2) ${
        bar.stSlowDir === 1 ? 'GREEN' : 'RED'
      }`,
    },
    {
      label: 'EMA 71 Macro Trend Filter',
      bullish: bar.close > bar.ema71,
      bearish: bar.close < bar.ema71,
      valueText: `${bar.ema71.toFixed(1)} (${bar.close > bar.ema71 ? 'Above' : 'Below'})`,
    },
    {
      label: 'Hull Suite (HMA 55)',
      bullish: bar.hullBull && bar.close > bar.hull,
      bearish: !bar.hullBull && bar.close < bar.hull,
      valueText: `${bar.hull.toFixed(1)} (${bar.hullBull ? 'Green' : 'Red'})`,
    },
    {
      label: "Dr Devendra's AI Renko (14/3)",
      bullish: bar.renkoDir === 1,
      bearish: bar.renkoDir === -1,
      valueText: bar.renkoDir === 1 ? 'Bull Brick' : 'Bear Brick',
    },
    {
      label: 'Smart Money Concepts (50/5)',
      bullish: bar.smcBias === 1,
      bearish: bar.smcBias === -1,
      valueText: bar.smcEvent,
    },
  ];
}

// Generate 120 15m NIFTY50 candles (60 warmup + 60 backtest window)
export function generateNiftyDataset(regime: MarketRegime = 'TWO_WAY_SWING'): Candle[] {
  const effectiveRegime: 'SCREENSHOT_TREND' | 'TWO_WAY_SWING' | 'BEAR_REVERSAL' =
    regime === 'LIVE_60' ? 'TWO_WAY_SWING' : regime;
  const regimeDeltas: Record<
    'SCREENSHOT_TREND' | 'TWO_WAY_SWING' | 'BEAR_REVERSAL',
    number[]
  > = {
    // Bullish rally ending right around 25,971.55 with pullbacks that trigger fresh ST flips
    SCREENSHOT_TREND: [
      12, -8, 15, 6, -11, 18, 9, -5, 14, 21, -9, 7, 16, -12, 8, 19, 11, -6, 14, 22,
      -15, 9, 18, 12, -7, 15, 11, 8, -10, 14, 19, -6, 12, 16, -8, 11, 15, 9, -14, 18,
      13, -5, 17, 11, -9, 14, 20, -7, 12, 16, -11, 8, 15, 19, -6, 14, 10, -8, 16, 12,
      // 60 backtest candles with clear pullbacks and trend waves
      -22, -26, -19, -15, 18, 26, 29, 24, 21, 25, -10, 19, 27, 22, 16, -24, -29, -22, -18, -21,
      -14, 20, 29, 26, 23, 19, -8, 18, 25, 31, 22, 16, -20, -26, -22, 18, 24, 29, 21, 16,
      -24, -29, -25, -19, -15, 22, 29, 26, 23, 21, 15, -9, 21, 27, 22, -16, -21, 24, 28, 18,
    ],
    // Balanced 2-way swings testing both CE (Bull) and PE (Bear) alerts over 60 bars
    TWO_WAY_SWING: [
      10, 14, -8, 12, 16, -10, 14, 9, -12, 15, 18, -9, 11, 14, -7, 12, 16, -11, 14, 12,
      8, -10, 13, 15, -8, 11, 16, -9, 14, 12, -6, 15, 11, -12, 14, 16, -9, 12, 15, -8,
      10, 14, -7, 13, 11, -10, 14, 12, -8, 15, 11, -9, 12, 14, -11, 10, 15, -8, 12, 14,
      // 60 backtest candles: strong CE leg -> PE breakdown -> CE recovery -> PE selloff -> CE rally
      22, 28, 32, 24, 19, 26, 21, -11, 22, 29, 24, 18, -26, -34, -29, -24, -31, -26, -21, -27,
      -22, -18, 16, -14, -28, -33, -21, 19, 29, 34, 27, 24, 30, 22, 25, 17, -24, -30, -27, -32,
      -26, -21, -28, -19, 22, 31, 27, 34, 26, 22, 28, 21, -9, 24, 28, 21, -17, 19, 27, 18,
    ],
    // Bearish market stress test
    BEAR_REVERSAL: [
      12, 15, 9, -6, 14, 11, 8, -9, 13, 16, 10, -7, 12, 14, 9, -8, 11, 15, 10, -6,
      12, 14, 8, -7, 13, 10, -9, 14, 11, -8, 12, 15, 9, -10, 11, 14, 8, -6, 12, 10,
      9, -8, 11, 13, -7, 12, 9, -10, 11, 8, -9, 12, 10, -11, 8, -12, 9, -14, -11, -15,
      // 60 backtest candles: steep bearish waves with counter-trend bounces
      -25, -31, -24, -29, -22, -27, 16, 21, -24, -30, -33, -26, -21, -27, 18, -22, -29, -26, -19, 22,
      29, 25, 21, -26, -31, -34, -27, -23, -28, -19, 16, -22, -28, -32, -25, -22, 19, 26, 30, 23,
      -27, -32, -28, -24, -29, -25, -21, -27, 18, -24, -29, -26, -22, 19, 27, 23, -26, -31, -22, -19,
    ],
  };

  const deltas = regimeDeltas[effectiveRegime];
  const candles: Candle[] = [];
  let price = 25450;

  for (let i = 0; i < deltas.length; i++) {
    const barIndexInDay = i % 25;
    const totalMins = 9 * 60 + 15 + barIndexInDay * 15;
    const hh = String(Math.floor(totalMins / 60)).padStart(2, '0');
    const mm = String(totalMins % 60).padStart(2, '0');
    const dayOffset = Math.floor(i / 25) + 1;

    const open = price;
    const close = Number((open + deltas[i]).toFixed(2));
    const wickUp = 6 + ((i * 7) % 13);
    const wickDn = 5 + ((i * 5) % 12);
    const high = Number((Math.max(open, close) + wickUp).toFixed(2));
    const low = Number((Math.min(open, close) - wickDn).toFixed(2));
    const volume = 125000 + ((i * 19381) % 95000) + (Math.abs(deltas[i]) > 18 ? 72000 : 0);

    const dayLabel = dayOffset === 5 ? 'Today' : `D${dayOffset}`;
    candles.push({
      time: `${dayLabel} ${hh}:${mm}`,
      open,
      high,
      low,
      close,
      volume,
    });
    price = close;
  }

  // Anchor final close for screenshot trend around 25,971.55
  if (regime === 'SCREENSHOT_TREND') {
    const last = candles[candles.length - 1];
    const shift = 25971.55 - last.close;
    return candles.map((c) => ({
      ...c,
      open: Number((c.open + shift).toFixed(2)),
      high: Number((c.high + shift).toFixed(2)),
      low: Number((c.low + shift).toFixed(2)),
      close: Number((c.close + shift).toFixed(2)),
    }));
  }

  // Keep realistic NIFTY50 range around 25,971
  const midShift = 25971.55 - candles[Math.floor(candles.length / 2)].close;
  return candles.map((c) => ({
    ...c,
    open: Number((c.open + midShift).toFixed(2)),
    high: Number((c.high + midShift).toFixed(2)),
    low: Number((c.low + midShift).toFixed(2)),
    close: Number((c.close + midShift).toFixed(2)),
  }));
}

export function stepNextCandle(
  prevCandles: Candle[],
  bias: 'BULL' | 'BEAR' | 'RANDOM'
): Candle {
  const last = prevCandles[prevCandles.length - 1];
  const idx = prevCandles.length;
  const barInDay = idx % 25;
  const totalMins = 9 * 60 + 15 + barInDay * 15;
  const hh = String(Math.floor(totalMins / 60)).padStart(2, '0');
  const mm = String(totalMins % 60).padStart(2, '0');
  const dayOffset = Math.floor(idx / 25) + 1;
  const dayLabel = dayOffset >= 5 ? 'Today' : `D${dayOffset}`;

  let delta = (Math.random() - 0.48) * 34;
  if (bias === 'BULL') delta = 16 + Math.random() * 24;
  if (bias === 'BEAR') delta = -(18 + Math.random() * 26);

  const open = last.close;
  const close = Number((open + delta).toFixed(2));
  const high = Number((Math.max(open, close) + 5 + Math.random() * 11).toFixed(2));
  const low = Number((Math.min(open, close) - 5 - Math.random() * 11).toFixed(2));
  const volume = Math.round(145000 + Math.random() * 130000);

  return {
    time: `${dayLabel} ${hh}:${mm}`,
    open,
    high,
    low,
    close,
    volume,
  };
}

export function run60BarBacktest(
  candles: Candle[],
  cfg: StrategyConfig,
  barsCount = 60
): BacktestSummary {
  const allBars = computeBars(candles, cfg);
  const window = allBars.slice(-barsCount);
  const trades: BacktestTrade[] = [];

  let openPos: {
    tradeNo: number;
    entryTime: string;
    direction: 'CE' | 'PE';
    atmStrike: number;
    fyersSymbol: string;
    quantity: number;
    entrySpot: number;
    optionEntryPrice: number;
    optionInitialSl: number;
    optionTsl: number;
    optionTargetPrice: number;
    highSinceEntry: number;
    target120Alerted: boolean;
    capitalRequired: number;
    logicReason: string;
  } | null = null;

  let tradeNo = 0;

  for (let i = 0; i < window.length; i++) {
    const bar = window[i];

    if (openPos) {
      const isCe = openPos.direction === 'CE';
      const spotDiffHigh = isCe
        ? bar.high - openPos.entrySpot
        : openPos.entrySpot - bar.low;
      const spotDiffLow = isCe
        ? bar.low - openPos.entrySpot
        : openPos.entrySpot - bar.high;
      const spotDiffClose = isCe
        ? bar.close - openPos.entrySpot
        : openPos.entrySpot - bar.close;

      const optHigh = Number(
        Math.max(1, openPos.optionEntryPrice + spotDiffHigh * cfg.optionDelta).toFixed(2)
      );
      const optLow = Number(
        Math.max(1, openPos.optionEntryPrice + spotDiffLow * cfg.optionDelta).toFixed(2)
      );
      const optClose = Number(
        Math.max(1, openPos.optionEntryPrice + spotDiffClose * cfg.optionDelta).toFixed(2)
      );

      const riskEval = evaluateOptionRiskTs({
        optionType: openPos.direction,
        entryPrice: openPos.optionEntryPrice,
        initialSl: openPos.optionInitialSl,
        trailingSl: openPos.optionTsl,
        highSinceEntry: openPos.highSinceEntry,
        target120Alerted: openPos.target120Alerted,
        optionHigh: optHigh,
        optionLow: optLow,
        optionClose: optClose,
        st1Green: bar.stFastDir === 1,
        cfg,
      });

      openPos.highSinceEntry = riskEval.newHighSinceEntry;
      openPos.optionTsl = riskEval.newTrailingSl;
      if (riskEval.target120Milestone) {
        openPos.target120Alerted = true;
      }

      const isEnd = i === window.length - 1;
      if (riskEval.exitTriggered || isEnd) {
        const optionExitPrice =
          riskEval.exitTriggered && riskEval.exitPrice !== null
            ? riskEval.exitPrice
            : optClose;
        const exitReason = riskEval.exitTriggered
          ? riskEval.exitReason
          : 'END_OF_60_BARS';
        const pnlPoints = Number(
          (optionExitPrice - openPos.optionEntryPrice).toFixed(2)
        );
        const pnlInr = Number((pnlPoints * openPos.quantity).toFixed(2));

        trades.push({
          tradeNo: openPos.tradeNo,
          entryTime: openPos.entryTime,
          exitTime: bar.time,
          direction: openPos.direction,
          atmStrike: openPos.atmStrike,
          fyersSymbol: openPos.fyersSymbol,
          quantity: openPos.quantity,
          estPremium: openPos.optionEntryPrice,
          optionInitialSl: openPos.optionInitialSl,
          optionTrailingSlExit: openPos.optionTsl,
          optionTargetPrice: openPos.optionTargetPrice,
          optionExitPrice,
          highSinceEntry: openPos.highSinceEntry,
          capitalRequired: openPos.capitalRequired,
          entrySpot: openPos.entrySpot,
          exitSpot: bar.close,
          exitReason,
          logicReason: openPos.logicReason,
          pnlPoints,
          pnlInr,
        });
        openPos = null;
      }
    }

    if (!openPos && (bar.bullTrigger || bar.bearTrigger) && i < window.length - 1) {
      const direction: 'CE' | 'PE' = bar.bullTrigger ? 'CE' : 'PE';
      const contract = formatFyersOptionSymbol(
        bar.close,
        direction,
        cfg.strikeStep,
        cfg.strikeOffset,
        cfg.lotSize,
        cfg.lots,
        cfg.estimatedAtmPremium,
        null,
        cfg.expiryWeekOffset,
        cfg.impliedVolatility
      );
      tradeNo += 1;
      const optLvls = calculateOptionLevels(
        contract.estimatedPremium,
        cfg.stopLossPoints,
        cfg.targetPoints
      );

      openPos = {
        tradeNo,
        entryTime: bar.time,
        direction,
        atmStrike: contract.strike,
        fyersSymbol: contract.symbol,
        quantity: contract.quantity,
        entrySpot: bar.close,
        optionEntryPrice: contract.estimatedPremium,
        optionInitialSl: optLvls.optionSlValue,
        optionTsl: optLvls.optionSlValue,
        optionTargetPrice: optLvls.optionTargetValue,
        highSinceEntry: contract.estimatedPremium,
        target120Alerted: false,
        capitalRequired: contract.capitalRequired,
        logicReason: bar.triggerReason,
      };
    }
  }

  let cumPts = 0;
  let cumInr = 0;
  let peakPts = 0;
  let maxDdPts = 0;
  const equityCurve: Array<{ label: string; equityInr: number; points: number }> = [
    { label: 'Start', equityInr: 0, points: 0 },
  ];

  for (const t of trades) {
    cumPts = Number((cumPts + t.pnlPoints).toFixed(2));
    cumInr = Number((cumInr + t.pnlInr).toFixed(2));
    peakPts = Math.max(peakPts, cumPts);
    maxDdPts = Math.max(maxDdPts, Number((peakPts - cumPts).toFixed(2)));
    equityCurve.push({
      label: `#${t.tradeNo} ${t.direction}`,
      equityInr: cumInr,
      points: cumPts,
    });
  }

  const wins = trades.filter((t) => t.pnlPoints > 0).length;
  const losses = trades.length - wins;
  const avgCap =
    trades.length > 0
      ? Number(
          (
            trades.reduce((sum, t) => sum + t.capitalRequired, 0) / trades.length
          ).toFixed(2)
        )
      : Number((cfg.estimatedAtmPremium * cfg.lotSize * cfg.lots).toFixed(2));
  const roiPercent = avgCap > 0 ? Number(((cumInr / avgCap) * 100).toFixed(1)) : 0;

  return {
    barsTested: window.length,
    totalTrades: trades.length,
    wins,
    losses,
    winRate: trades.length > 0 ? Number(((wins / trades.length) * 100).toFixed(1)) : 0,
    netPoints: cumPts,
    netInr: cumInr,
    maxDrawdownPoints: maxDdPts,
    avgCapitalRequired: avgCap,
    roiPercent,
    trades,
    equityCurve,
  };
}

export function buildTodayTradesForScanner(params: {
  scannerName: 'EMA+ST' | 'Keltner (50,1)' | 'RSI(4)/WMA(21)' | 'BTST (3:15 PM)';
  bars: ComputedBar[];
  cfg: StrategyConfig;
  liveChain?: Record<
    number,
    {
      ceLtp: number | null;
      peLtp: number | null;
      ceSymbol?: string | null;
      peSymbol?: string | null;
    }
  >;
  liveExpiryIso?: string | null;
  realOptionCandlesBySymbol?: Record<string, Candle[]>;
  regimeGateEnabled?: boolean;
  spotRegimeBars?: ComputedBar[];
}): TodayTradeEntry[] {
  const {
    scannerName,
    bars,
    cfg,
    liveChain,
    liveExpiryIso,
    realOptionCandlesBySymbol,
    regimeGateEnabled = true,
    spotRegimeBars,
  } = params;
  if (bars.length === 0) return [];

  const latestBar = bars[bars.length - 1];
  const dayKey = splitBarTime(latestBar.time).dayKey;
  const dayBars = bars.filter((b) => splitBarTime(b.time).dayKey === dayKey);
  const latestSpot = latestBar.close;

  const mapOptPrice = (
    spotVal: number,
    strike: number,
    direction: 'CE' | 'PE',
    dteDays: number
  ): number => {
    const q = liveChain?.[strike];
    const liveLtp = direction === 'CE' ? q?.ceLtp ?? null : q?.peLtp ?? null;
    if (liveLtp && liveLtp > 0) {
      const diff = direction === 'CE' ? spotVal - latestSpot : latestSpot - spotVal;
      return Number(Math.max(1, liveLtp + diff * cfg.optionDelta).toFixed(2));
    }
    return estimateOptionPremium(spotVal, strike, direction, dteDays, cfg.impliedVolatility);
  };

  const getRealOptCandle = (
    bar: ComputedBar,
    strike: number,
    direction: 'CE' | 'PE'
  ): Candle | null => {
    if (!realOptionCandlesBySymbol) return null;
    const q = liveChain?.[strike];
    const sym = direction === 'CE' ? q?.ceSymbol : q?.peSymbol;
    if (!sym) return null;
    const rows = realOptionCandlesBySymbol[sym];
    if (!rows || rows.length === 0) return null;
    const bucket =
      typeof bar.ts === 'number' && Number.isFinite(bar.ts)
        ? Math.floor(bar.ts / 900) * 900
        : null;
    let found =
      rows.find((c) => c.time === bar.time) ??
      (bucket !== null
        ? rows.find(
            (c) =>
              typeof c.ts === 'number' &&
              Number.isFinite(c.ts) &&
              Math.floor(c.ts / 900) * 900 === bucket
          )
        : undefined);
    if (!found) return null;
    if (bar === latestBar) {
      const liveLtp = direction === 'CE' ? q?.ceLtp ?? null : q?.peLtp ?? null;
      if (liveLtp && liveLtp > 0) {
        return {
          ...found,
          close: Number(liveLtp.toFixed(2)),
          high: Number(Math.max(found.high, liveLtp).toFixed(2)),
          low: Number(Math.min(found.low, liveLtp).toFixed(2)),
        };
      }
    }
    return found;
  };

  interface ActiveTrade {
    tradeNo: number;
    armedTime: string;
    entryTime: string;
    direction: 'CE' | 'PE';
    strike: number;
    displayName: string;
    fyersSymbol: string;
    quantity: number;
    entrySpot: number;
    optionEntry: number;
    optionSlValue: number;
    optionTslValue: number;
    optionTargetValue: number;
    highSinceEntry: number;
    spotSl: number;
    spotTarget: number;
    capitalRequired: number;
    optRiskPts: number;
    target120Alerted: boolean;
    reason: string;
  }

  const trades: TodayTradeEntry[] = [];
  let openTrades: ActiveTrade[] = [];
  let tradeNo = 0;
  let lastArmedCeTime = '';
  let lastArmedPeTime = '';
  type PendingRsiOptEntry = {
    direction: 'CE' | 'PE';
    armedTime: string;
    armedSpot: number;
    spotSl: number;
    strike: number;
  };
  let pendingRsiOptEntry: PendingRsiOptEntry | null = null;
  if (scannerName === 'RSI(4)/WMA(21)') {
    for (const prevBar of bars) {
      if (splitBarTime(prevBar.time).dayKey >= dayKey) break;
      if (prevBar.rsiCrossUp) {
        const atm = calculateAtmStrike(prevBar.close, cfg.strikeStep);
        pendingRsiOptEntry = {
          direction: 'CE',
          armedTime: prevBar.time,
          armedSpot: prevBar.close,
          spotSl: prevBar.low,
          strike: atm + RSI_STRIKE_OFFSET * cfg.strikeStep,
        };
        lastArmedCeTime = prevBar.time;
      } else if (prevBar.rsiCrossDown) {
        const atm = calculateAtmStrike(prevBar.close, cfg.strikeStep);
        pendingRsiOptEntry = {
          direction: 'PE',
          armedTime: prevBar.time,
          armedSpot: prevBar.close,
          spotSl: prevBar.high,
          strike: atm - RSI_STRIKE_OFFSET * cfg.strikeStep,
        };
        lastArmedPeTime = prevBar.time;
      }
    }
  }
  let btstEnteredToday = false;

  const isIntradayRegimeGated = scannerName !== 'BTST (3:15 PM)' && regimeGateEnabled;
  const regimeSrcBars =
    spotRegimeBars && spotRegimeBars.length > 0 ? spotRegimeBars : bars;
  const regimeSrcLabels = isIntradayRegimeGated
    ? precomputeSpotRegimeLabels(regimeSrcBars)
    : [];
  const getBarRegime = (bar: ComputedBar): SpotRegimeLabel => {
    if (!isIntradayRegimeGated || regimeSrcBars.length === 0) return 'TRENDING_BULLISH';
    const exactIdx = regimeSrcBars.findIndex((rb) => rb.time === bar.time);
    if (exactIdx >= 0) return regimeSrcLabels[exactIdx] ?? 'SIDEWAYS_NO_TRADE';
    if (typeof bar.ts === 'number' && Number.isFinite(bar.ts)) {
      let bestIdx = -1;
      for (let k = 0; k < regimeSrcBars.length; k++) {
        const rt = regimeSrcBars[k].ts;
        if (typeof rt === 'number' && Number.isFinite(rt) && rt <= bar.ts) {
          bestIdx = k;
        }
      }
      if (bestIdx >= 0) return regimeSrcLabels[bestIdx] ?? 'SIDEWAYS_NO_TRADE';
    }
    const targetDay = splitBarTime(bar.time).dayKey;
    const targetHhmm = splitBarTime(bar.time).hhmm;
    let fallbackIdx = -1;
    for (let k = 0; k < regimeSrcBars.length; k++) {
      const p = splitBarTime(regimeSrcBars[k].time);
      if (p.dayKey === targetDay && p.hhmm <= targetHhmm) {
        fallbackIdx = k;
      }
    }
    if (fallbackIdx >= 0) return regimeSrcLabels[fallbackIdx] ?? 'SIDEWAYS_NO_TRADE';
    return regimeSrcLabels[regimeSrcLabels.length - 1] ?? 'SIDEWAYS_NO_TRADE';
  };

  const finalizeTrade = (
    pos: ActiveTrade,
    exitTime: string,
    exitSpot: number,
    exitOpt: number,
    status: string,
    isOpen: boolean
  ) => {
    const isCe = pos.direction === 'CE';
    const spotMovedPts = Number(
      (isCe ? exitSpot - pos.entrySpot : pos.entrySpot - exitSpot).toFixed(2)
    );
    const optionMovedPts = Number((exitOpt - pos.optionEntry).toFixed(2));
    const peakOptionPts = Number((pos.highSinceEntry - pos.optionEntry).toFixed(2));
    const pnlInr = Number((optionMovedPts * pos.quantity).toFixed(2));
    const riskInr = Number((pos.optRiskPts * pos.quantity).toFixed(2));
    const rewardTargetInr = Number(
      ((pos.optionTargetValue - pos.optionEntry) * pos.quantity).toFixed(2)
    );
    const rrAchieved =
      pos.optRiskPts > 0 ? Number((optionMovedPts / pos.optRiskPts).toFixed(2)) : 0;

    trades.push({
      tradeNo: pos.tradeNo,
      scannerName,
      armedTime: pos.armedTime,
      entryTime: pos.entryTime,
      exitTime,
      isOpen,
      direction: pos.direction,
      strike: pos.strike,
      displayName: pos.displayName,
      fyersSymbol: pos.fyersSymbol,
      quantity: pos.quantity,
      entrySpot: pos.entrySpot,
      currentSpot: exitSpot,
      spotMovedPts,
      optionEntry: pos.optionEntry,
      optionCurrent: exitOpt,
      optionMovedPts,
      peakOptionPts,
      capitalRequired: pos.capitalRequired,
      optionSlValue: pos.optionSlValue,
      optionTslValue: pos.optionTslValue,
      optionTargetValue: pos.optionTargetValue,
      spotSl: pos.spotSl,
      spotTarget: pos.spotTarget,
      riskInr,
      rewardTargetInr,
      rrAchieved,
      pnlPoints: optionMovedPts,
      pnlInr,
      status,
      reason: pos.reason,
    });
  };

  for (let i = 0; i < dayBars.length; i++) {
    const b = dayBars[i];

    if (scannerName === 'Keltner (50,1)') {
      if (b.kcBullSetup) lastArmedCeTime = b.time;
      if (b.kcBearSetup) lastArmedPeTime = b.time;
    } else if (scannerName === 'RSI(4)/WMA(21)' || scannerName === 'BTST (3:15 PM)') {
      if (b.rsiCrossUp) lastArmedCeTime = b.time;
      if (b.rsiCrossDown) lastArmedPeTime = b.time;
    }

    if (openTrades.length > 0) {
      const dte = getWeeklyExpiryInfo(cfg.expiryWeekOffset, new Date(), liveExpiryIso).dteDays;
      const stillOpen: ActiveTrade[] = [];

      for (const pos of openTrades) {
        const isCe = pos.direction === 'CE';
        const rc = getRealOptCandle(b, pos.strike, pos.direction);
        const optHigh = rc
          ? rc.high
          : mapOptPrice(isCe ? b.high : b.low, pos.strike, pos.direction, dte);
        const optLow = rc
          ? rc.low
          : mapOptPrice(isCe ? b.low : b.high, pos.strike, pos.direction, dte);
        const optClose = rc
          ? rc.close
          : mapOptPrice(b.close, pos.strike, pos.direction, dte);

        if (scannerName === 'EMA+ST') {
          const riskEval = evaluateOptionRiskTs({
            optionType: pos.direction,
            entryPrice: pos.optionEntry,
            initialSl: pos.optionSlValue,
            trailingSl: pos.optionTslValue,
            highSinceEntry: pos.highSinceEntry,
            target120Alerted: pos.target120Alerted,
            optionHigh: optHigh,
            optionLow: optLow,
            optionClose: optClose,
            st1Green: b.stFastDir === 1,
            cfg,
          });
          pos.highSinceEntry = riskEval.newHighSinceEntry;
          pos.optionTslValue = riskEval.newTrailingSl;
          if (riskEval.target120Milestone) pos.target120Alerted = true;

          if (riskEval.exitTriggered && riskEval.exitPrice !== null) {
            finalizeTrade(pos, b.time, b.close, riskEval.exitPrice, riskEval.exitReason, false);
          } else {
            stillOpen.push(pos);
          }
        } else if (scannerName === 'RSI(4)/WMA(21)') {
          // Rule: Target 1:3 of Armed candle risk;
          // Target 1 (1:1) reached -> Move TSL to Entry (0R);
          // Target 2 (1:2) reached -> Move TSL to 1.5R;
          // Target 3 (1:3) reached -> Move TSL to 2.5R and keep riding until TSL hit.
          const prevTsl = pos.optionTslValue;
          if (optLow <= prevTsl) {
            const exitLabel =
              Math.abs(prevTsl - pos.optionSlValue) < 0.05
                ? 'SL HIT'
                : prevTsl >= pos.optionEntry + pos.optRiskPts * 2.45
                  ? 'TSL 2.5R HIT'
                  : prevTsl >= pos.optionEntry + pos.optRiskPts * 1.45
                    ? 'TSL 1.5R HIT'
                    : 'TSL ENTRY (BE) HIT';
            finalizeTrade(pos, b.time, b.close, prevTsl, exitLabel, false);
            continue;
          }

          pos.highSinceEntry = Number(Math.max(pos.highSinceEntry, optHigh).toFixed(2));
          const maxGain = pos.highSinceEntry - pos.optionEntry;

          if (maxGain >= pos.optRiskPts * 3) {
            const tsl25 = Number((pos.optionEntry + pos.optRiskPts * 2.5).toFixed(2));
            if (tsl25 > pos.optionTslValue) pos.optionTslValue = tsl25;
          } else if (maxGain >= pos.optRiskPts * 2) {
            const tsl15 = Number((pos.optionEntry + pos.optRiskPts * 1.5).toFixed(2));
            if (tsl15 > pos.optionTslValue) pos.optionTslValue = tsl15;
          } else if (maxGain >= pos.optRiskPts) {
            const tslBe = Number(pos.optionEntry.toFixed(2));
            if (tslBe > pos.optionTslValue) pos.optionTslValue = tslBe;
          }

          const tslJustRaised = pos.optionTslValue > prevTsl + 0.01;
          const spotSlBreached =
            (isCe && b.low < pos.spotSl) || (!isCe && b.high > pos.spotSl);

          if (tslJustRaised && optClose <= pos.optionTslValue) {
            const exitLabel =
              pos.optionTslValue >= pos.optionEntry + pos.optRiskPts * 2.45
                ? 'TSL 2.5R HIT'
                : pos.optionTslValue >= pos.optionEntry + pos.optRiskPts * 1.45
                  ? 'TSL 1.5R HIT'
                  : 'TSL ENTRY (BE) HIT';
            finalizeTrade(pos, b.time, b.close, pos.optionTslValue, exitLabel, false);
          } else if (spotSlBreached && pos.optionTslValue < pos.optionEntry - 0.01) {
            finalizeTrade(pos, b.time, b.close, optClose, 'CANDLE SL HIT', false);
          } else {
            stillOpen.push(pos);
          }
        } else if (scannerName === 'BTST (3:15 PM)') {
          const prevTsl = pos.optionTslValue;
          if (optLow <= prevTsl) {
            const exitLabel =
              Math.abs(prevTsl - pos.optionSlValue) < 0.05
                ? 'SL HIT'
                : prevTsl >= pos.optionEntry + pos.optRiskPts * 1.45
                  ? 'TSL 1:1.5 HIT'
                  : 'TSL 50% (0.5R) HIT';
            finalizeTrade(pos, b.time, b.close, prevTsl, exitLabel, false);
            continue;
          }

          pos.highSinceEntry = Number(Math.max(pos.highSinceEntry, optHigh).toFixed(2));
          const maxGain = pos.highSinceEntry - pos.optionEntry;

          if (maxGain >= pos.optRiskPts * 2) {
            const tsl15 = Number((pos.optionEntry + pos.optRiskPts * 1.5).toFixed(2));
            if (tsl15 > pos.optionTslValue) pos.optionTslValue = tsl15;
          } else if (maxGain > pos.optRiskPts) {
            const tsl05 = Number((pos.optionEntry + pos.optRiskPts * 0.5).toFixed(2));
            if (tsl05 > pos.optionTslValue) pos.optionTslValue = tsl05;
          }

          const tslJustRaised = pos.optionTslValue > prevTsl + 0.01;
          const spotSlBreached =
            (isCe && b.low < pos.spotSl) || (!isCe && b.high > pos.spotSl);

          if (tslJustRaised && optClose <= pos.optionTslValue) {
            const exitLabel =
              pos.optionTslValue >= pos.optionEntry + pos.optRiskPts * 1.45
                ? 'TSL 1:1.5 HIT'
                : 'TSL 50% (0.5R) HIT';
            finalizeTrade(pos, b.time, b.close, pos.optionTslValue, exitLabel, false);
          } else if (spotSlBreached && pos.optionTslValue < pos.optionEntry) {
            finalizeTrade(pos, b.time, b.close, optClose, 'CANDLE SL HIT', false);
          } else {
            stillOpen.push(pos);
          }
        } else {
          pos.highSinceEntry = Number(Math.max(pos.highSinceEntry, optHigh).toFixed(2));
          const maxGain = pos.highSinceEntry - pos.optionEntry;

          if (maxGain >= pos.optRiskPts * 2) {
            const tsl15 = Number((pos.optionEntry + pos.optRiskPts * 1.5).toFixed(2));
            if (tsl15 > pos.optionTslValue) pos.optionTslValue = tsl15;
          } else if (maxGain > pos.optRiskPts) {
            const tsl05 = Number((pos.optionEntry + pos.optRiskPts * 0.5).toFixed(2));
            if (tsl05 > pos.optionTslValue) pos.optionTslValue = tsl05;
          }

          const spotSlBreached =
            (isCe && b.close < b.kcMiddle) || (!isCe && b.close > b.kcMiddle);

          if (optLow <= pos.optionTslValue) {
            const isInitial = Math.abs(pos.optionTslValue - pos.optionSlValue) < 0.05;
            finalizeTrade(
              pos,
              b.time,
              b.close,
              pos.optionTslValue,
              isInitial ? 'SL HIT' : 'TSL HIT',
              false
            );
          } else if (optHigh >= pos.optionTargetValue) {
            finalizeTrade(
              pos,
              b.time,
              b.close,
              pos.optionTargetValue,
              'TARGET 1:2 HIT',
              false
            );
          } else if (spotSlBreached) {
            finalizeTrade(
              pos,
              b.time,
              b.close,
              optClose,
              'KC MID SL HIT',
              false
            );
          } else {
            stillOpen.push(pos);
          }
        }
      }

      openTrades = stillOpen;
    }

    let triggered = false;
    let direction: 'CE' | 'PE' = 'CE';
    let entrySpot = b.close;
    let spotSl = b.low;
    let reason = '';

    if (scannerName === 'EMA+ST' && (b.bullTrigger || b.bearTrigger)) {
      triggered = true;
      direction = b.bullTrigger ? 'CE' : 'PE';
      entrySpot = b.close;
      const spotMoveSl = cfg.stopLossPoints / Math.max(0.2, cfg.optionDelta);
      spotSl = Number((direction === 'CE' ? entrySpot - spotMoveSl : entrySpot + spotMoveSl).toFixed(2));
      reason = b.triggerReason;
    } else if (scannerName === 'Keltner (50,1)' && (b.kcBullTrigger || b.kcBearTrigger)) {
      triggered = true;
      direction = b.kcBullTrigger ? 'CE' : 'PE';
      const lvl = direction === 'CE' ? b.kcSetupHigh : b.kcSetupLow;
      entrySpot =
        lvl !== null
          ? Number((direction === 'CE' ? Math.max(lvl, b.open) : Math.min(lvl, b.open)).toFixed(2))
          : b.close;
      spotSl = b.kcMiddle;
      reason = b.kcReason;
    }

    let rsiLockedStrike: number | null = null;
    let rsiLockedOptEntry: number | null = null;
    let rsiLockedArmedTime: string | null = null;

    if (scannerName === 'RSI(4)/WMA(21)') {
      if (b.rsiCrossUp) {
        const atm = calculateAtmStrike(b.close, cfg.strikeStep);
        pendingRsiOptEntry = {
          direction: 'CE',
          armedTime: b.time,
          armedSpot: b.close,
          spotSl: b.low,
          strike: atm + RSI_STRIKE_OFFSET * cfg.strikeStep,
        };
      } else if (b.rsiCrossDown) {
        const atm = calculateAtmStrike(b.close, cfg.strikeStep);
        pendingRsiOptEntry = {
          direction: 'PE',
          armedTime: b.time,
          armedSpot: b.close,
          spotSl: b.high,
          strike: atm - RSI_STRIKE_OFFSET * cfg.strikeStep,
        };
      }

      if (pendingRsiOptEntry !== null && pendingRsiOptEntry.armedTime !== b.time) {
        const pending = pendingRsiOptEntry;
        const expTmp = getWeeklyExpiryInfo(cfg.expiryWeekOffset, new Date(), liveExpiryIso);
        const qStrike = liveChain?.[pending.strike];
        const symStrike = pending.direction === 'CE' ? qStrike?.ceSymbol : qStrike?.peSymbol;
        const liveStrikeLtp =
          pending.direction === 'CE' ? qStrike?.ceLtp ?? null : qStrike?.peLtp ?? null;
        const realRowsForStrike = symStrike ? realOptionCandlesBySymbol?.[symStrike] : undefined;
        const optSeries = computeOptionBars(
          dayBars,
          pending.strike,
          pending.direction,
          expTmp.dteDays,
          liveStrikeLtp,
          cfg.optionDelta,
          cfg.impliedVolatility,
          cfg.rsiPeriod,
          cfg.rsiWmaPeriod,
          realRowsForStrike
        );
        const optBar = optSeries.find((ob) => ob.time === b.time);
        if (
          optBar &&
          typeof optBar.vwap === 'number' &&
          Number.isFinite(optBar.vwap) &&
          doesBarTouchLevel(optBar, optBar.vwap, RSI_OPTION_VWAP_TOLERANCE)
        ) {
          triggered = true;
          direction = pending.direction;
          entrySpot = pending.armedSpot;
          spotSl = pending.spotSl;
          rsiLockedStrike = pending.strike;
          rsiLockedArmedTime = pending.armedTime;
          rsiLockedOptEntry = Number(
            Math.min(optBar.high, Math.max(optBar.low, optBar.vwap)).toFixed(2)
          );
          const atmTag =
            pending.direction === 'CE'
              ? `ATM+${RSI_STRIKE_OFFSET}`
              : `ATM-${RSI_STRIKE_OFFSET}`;
          reason = `Spot armed ${pending.armedTime} (${pending.direction}) · ${pending.strike} ${pending.direction} (${atmTag}) touched Option VWAP ₹${optBar.vwap.toFixed(1)} (±₹${RSI_OPTION_VWAP_TOLERANCE}) [spot ignored]`;
        }
      }
    } else if (scannerName === 'BTST (3:15 PM)' && !btstEnteredToday) {
      const { hhmm } = splitBarTime(b.time);

      if (hhmm >= '15:20' && hhmm <= '15:30') {
        if (b.rsi4 > 70) {
          triggered = true;
          direction = 'CE';
          entrySpot = b.close;
          spotSl = b.low;
          reason = `5m BTST Alert after 3:20 PM (${b.time}): RSI(${cfg.rsiPeriod}) = ${b.rsi4.toFixed(1)} (> 70) → Place ATM CE`;
        } else if (b.rsi4 < 30) {
          triggered = true;
          direction = 'PE';
          entrySpot = b.close;
          spotSl = b.high;
          reason = `5m BTST Alert after 3:20 PM (${b.time}): RSI(${cfg.rsiPeriod}) = ${b.rsi4.toFixed(1)} (< 30) → Place ATM PE`;
        }
      }
    }

    if (triggered && isIntradayRegimeGated) {
      const barRegime = getBarRegime(b);
      const trendCheck = checkTrendAlignment(barRegime, direction);
      if (!trendCheck.allowed) {
        triggered = false;
      }
    }

    if (triggered) {
      if (scannerName === 'RSI(4)/WMA(21)') pendingRsiOptEntry = null;
      if (scannerName === 'BTST (3:15 PM)') btstEnteredToday = true;
      const effectiveOffset =
        scannerName === 'BTST (3:15 PM)'
          ? 0
          : scannerName === 'RSI(4)/WMA(21)'
            ? RSI_STRIKE_OFFSET
            : cfg.strikeOffset;
      const expInfo = getWeeklyExpiryInfo(cfg.expiryWeekOffset, new Date(), liveExpiryIso);
      const atm = calculateAtmStrike(entrySpot, cfg.strikeStep);
      const strike =
        rsiLockedStrike ??
        (direction === 'CE'
          ? atm + effectiveOffset * cfg.strikeStep
          : atm - effectiveOffset * cfg.strikeStep);

      const realEntryCandle = getRealOptCandle(b, strike, direction);
      let optEntry =
        rsiLockedOptEntry ?? mapOptPrice(entrySpot, strike, direction, expInfo.dteDays);
      if (rsiLockedOptEntry === null && realEntryCandle) {
        if (scannerName === 'EMA+ST' || scannerName === 'BTST (3:15 PM)') {
          optEntry = Number(realEntryCandle.close.toFixed(2));
        } else {
          const isCe = direction === 'CE';
          const barRange = Math.max(0.01, b.high - b.low);
          const rawFrac = isCe ? (entrySpot - b.low) / barRange : (b.high - entrySpot) / barRange;
          const frac = Math.min(1, Math.max(0, rawFrac));
          optEntry = Number(
            (realEntryCandle.low + frac * (realEntryCandle.high - realEntryCandle.low)).toFixed(2)
          );
        }
      }

      const contract = formatFyersOptionSymbol(
        entrySpot,
        direction,
        cfg.strikeStep,
        effectiveOffset,
        cfg.lotSize,
        cfg.lots,
        cfg.estimatedAtmPremium,
        optEntry,
        cfg.expiryWeekOffset,
        cfg.impliedVolatility,
        liveExpiryIso
      );
      if (rsiLockedArmedTime) {
        lastArmedCeTime = direction === 'CE' ? rsiLockedArmedTime : lastArmedCeTime;
        lastArmedPeTime = direction === 'PE' ? rsiLockedArmedTime : lastArmedPeTime;
      }

      let optSlVal: number;
      let optTgtVal: number;
      let optRiskPts: number;
      let spotTarget: number;

      if (scannerName === 'EMA+ST') {
        const lvls = calculateOptionLevels(contract.estimatedPremium, cfg.stopLossPoints, cfg.targetPoints);
        optSlVal = lvls.optionSlValue;
        optTgtVal = lvls.optionTargetValue;
        optRiskPts = Math.max(1, contract.estimatedPremium - optSlVal);
        const spotMoveTgt = cfg.targetPoints / Math.max(0.2, cfg.optionDelta);
        spotTarget = Number((direction === 'CE' ? entrySpot + spotMoveTgt : entrySpot - spotMoveTgt).toFixed(2));
      } else {
        const rsk =
          scannerName === 'Keltner (50,1)'
            ? calculateKeltnerOptionRisk({
                optionEntry: contract.estimatedPremium,
                entrySpot,
                kcMiddleSpot: spotSl,
                optionType: direction,
                optionDelta: cfg.optionDelta,
              })
            : calculateRsiWmaOptionRisk({
                optionEntry: contract.estimatedPremium,
                entrySpot,
                candleSlSpot: spotSl,
                optionType: direction,
                optionDelta: cfg.optionDelta,
                mode: scannerName === 'BTST (3:15 PM)' ? 'btst' : 'rsi_wma',
              });
        optSlVal = rsk.optionSlValue;
        optTgtVal = rsk.optionTargetValue;
        optRiskPts = rsk.optionRiskPts;
        const rrMult = scannerName === 'RSI(4)/WMA(21)' ? 3 : 2;
        spotTarget = Number(
          (direction === 'CE'
            ? entrySpot + rsk.spotRiskPts * rrMult
            : entrySpot - rsk.spotRiskPts * rrMult
          ).toFixed(2)
        );
      }

      tradeNo += 1;
      const armedTimeForDir =
        scannerName === 'RSI(4)/WMA(21)' && b.rsiSetupTime
          ? b.rsiSetupTime
          : direction === 'CE'
            ? lastArmedCeTime
            : lastArmedPeTime;
      openTrades.push({
        tradeNo,
        armedTime: armedTimeForDir || b.time,
        entryTime: b.time,
        direction,
        strike: contract.strike,
        displayName: contract.displayName,
        fyersSymbol: contract.symbol,
        quantity: contract.quantity,
        entrySpot,
        optionEntry: contract.estimatedPremium,
        optionSlValue: optSlVal,
        optionTslValue: optSlVal,
        optionTargetValue: optTgtVal,
        highSinceEntry: contract.estimatedPremium,
        spotSl,
        spotTarget,
        capitalRequired: contract.capitalRequired,
        optRiskPts,
        target120Alerted: false,
        reason,
      });
    }
  }

  for (const pos of openTrades) {
    const expInfo = getWeeklyExpiryInfo(cfg.expiryWeekOffset, new Date(), liveExpiryIso);
    const q = liveChain?.[pos.strike];
    const chainLiveLtp =
      pos.direction === 'CE' ? q?.ceLtp ?? null : q?.peLtp ?? null;
    const latestRealCandle = getRealOptCandle(latestBar, pos.strike, pos.direction);
    const liveOpt =
      chainLiveLtp && chainLiveLtp > 0
        ? Number(chainLiveLtp.toFixed(2))
        : latestRealCandle
          ? latestRealCandle.close
          : mapOptPrice(latestBar.close, pos.strike, pos.direction, expInfo.dteDays);
    finalizeTrade(pos, 'Open (Live)', latestBar.close, liveOpt, 'OPEN (LIVE)', true);
  }

  trades.sort((a, b) => a.tradeNo - b.tradeNo);
  return trades;
}

function splitBarTime(timeStr: string): { dayKey: string; hhmm: string } {
  const parts = timeStr.trim().split(/\s+/);
  if (parts.length <= 1) {
    return { dayKey: '', hhmm: parts[0] ?? '' };
  }
  return {
    dayKey: parts.slice(0, -1).join(' '),
    hhmm: parts[parts.length - 1] ?? '',
  };
}

export function aggregateCandlesTo1h(candles: Candle[]): Candle[] {
  if (!Array.isArray(candles) || candles.length === 0) return [];
  const sorted = [...candles].sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0));
  const buckets = new Map<string, Candle>();
  const order: string[] = [];

  for (const c of sorted) {
    const { dayKey, hhmm } = splitBarTime(c.time);
    const [hhStr, mmStr] = hhmm.split(':');
    const hh = Number(hhStr);
    const mm = Number(mmStr);
    if (!Number.isFinite(hh) || !Number.isFinite(mm)) continue;
    const totalMins = hh * 60 + mm;
    if (totalMins < 9 * 60 + 15 || totalMins > 15 * 60 + 30) continue;
    // Anchor NSE hourly candles starting at 09:15 (09:15, 10:15, 11:15, 12:15, 13:15, 14:15, 15:15)
    const offset = Math.max(0, totalMins - (9 * 60 + 15));
    const bucketIdx = Math.min(6, Math.floor(offset / 60));
    const bucketStartMins = 9 * 60 + 15 + bucketIdx * 60;
    const bHh = String(Math.floor(bucketStartMins / 60)).padStart(2, '0');
    const bMm = String(bucketStartMins % 60).padStart(2, '0');
    const key = `${dayKey}|${bHh}:${bMm}`;
    const existing = buckets.get(key);
    if (!existing) {
      buckets.set(key, {
        ...c,
        time: dayKey ? `${dayKey} ${bHh}:${bMm}` : `${bHh}:${bMm}`,
        open: Number(c.open.toFixed(2)),
        high: Number(c.high.toFixed(2)),
        low: Number(c.low.toFixed(2)),
        close: Number(c.close.toFixed(2)),
        volume: Math.max(0, c.volume ?? 0),
      });
      order.push(key);
    } else {
      existing.high = Number(Math.max(existing.high, c.high).toFixed(2));
      existing.low = Number(Math.min(existing.low, c.low).toFixed(2));
      existing.close = Number(c.close.toFixed(2));
      existing.volume = (existing.volume ?? 0) + Math.max(0, c.volume ?? 0);
      if (c.isClosed !== undefined) existing.isClosed = c.isClosed;
    }
  }

  return order.map((k) => buckets.get(k)!);
}

function calcWilderRmaSeries(values: number[], period: number): number[] {
  const out: number[] = [];
  const alpha = 1 / Math.max(1, period);
  let prev = values[0] ?? 0;
  for (let i = 0; i < values.length; i++) {
    prev = i === 0 ? values[i] : values[i] * alpha + prev * (1 - alpha);
    out.push(prev);
  }
  return out;
}

function calcAdxSeries(
  bars: ComputedBar[],
  period = 14
): { adx: number[]; dmp: number[]; dmn: number[] } {
  const plusDm: number[] = [0];
  const minusDm: number[] = [0];

  for (let i = 1; i < bars.length; i++) {
    const upMove = bars[i].high - bars[i - 1].high;
    const downMove = bars[i - 1].low - bars[i].low;
    plusDm.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDm.push(downMove > upMove && downMove > 0 ? downMove : 0);
  }

  const atr = calcAtr(bars, period);
  const smoothPlus = calcWilderRmaSeries(plusDm, period);
  const smoothMinus = calcWilderRmaSeries(minusDm, period);

  const dmp: number[] = [];
  const dmn: number[] = [];
  const dx: number[] = [];

  for (let i = 0; i < bars.length; i++) {
    const a = atr[i] > 0 ? atr[i] : 1;
    const p = (100 * smoothPlus[i]) / a;
    const m = (100 * smoothMinus[i]) / a;
    const denom = p + m;
    dmp.push(p);
    dmn.push(m);
    dx.push(denom > 0 ? (100 * Math.abs(p - m)) / denom : 0);
  }

  const adx = calcWilderRmaSeries(dx, period);
  return { adx, dmp, dmn };
}

export function classifySpotMarketRegime(
  bars: ComputedBar[],
  barIndex = -1
): SpotRegimeAssessment {
  const n = bars.length;
  const pos = barIndex >= 0 ? barIndex : n + barIndex;
  const bar = bars[pos] ?? bars[n - 1];

  if (!bar || n < 22 || pos < 21) {
    return {
      candleTime: bar?.time ?? '—',
      close: bar?.close ?? 0,
      regime: 'SIDEWAYS_NO_TRADE',
      tradable: false,
      reasonSummary: 'Blocked: Insufficient warmup candles for ADX(14)/EMA(21)',
      sidewaysScore: 5,
      bullishScore: 0,
      bearishScore: 0,
      adx: 0,
      dmp: 0,
      dmn: 0,
      adxRising: false,
      adxSlopingDown: false,
      orbHigh: null,
      orbLow: null,
      orbStatus: 'WARMUP',
      ema9: bar?.ema9 ?? 0,
      ema21: bar?.ema21 ?? 0,
      emaSpreadPct: 0,
      emaCrossCount: 0,
      pivot: null,
      bc: null,
      tc: null,
      cprWidthPct: null,
      pdh: null,
      pdl: null,
      insidePrevDayRange: null,
      atr14: 0,
      atrSma20: 0,
      atrExpanding: false,
    };
  }

  const { adx, dmp, dmn } = calcAdxSeries(bars, 14);
  const atrSeries = calcAtr(bars, 14);

  const adxCurr = adx[pos] ?? 0;
  const adxPrev1 = adx[Math.max(0, pos - 1)] ?? adxCurr;
  const adxPrev2 = adx[Math.max(0, pos - 2)] ?? adxPrev1;
  const dmpCurr = dmp[pos] ?? 0;
  const dmnCurr = dmn[pos] ?? 0;

  const adxSlopingDown =
    (adxCurr < adxPrev1 && adxPrev1 < adxPrev2) ||
    (adxCurr < adxPrev1 && adxCurr < adxPrev2);
  const adxRising = adxCurr > adxPrev1 && adxCurr >= adxPrev2;

  const atr14Curr = atrSeries[pos] ?? 0;
  const atrSlice = atrSeries.slice(Math.max(0, pos - 19), pos + 1);
  const atrSma20Curr =
    atrSlice.reduce((s, v) => s + v, 0) / Math.max(1, atrSlice.length);
  const atrExpanding = atr14Curr > atrSma20Curr;

  // EMA 9 & 21 Separation & 10-bar Crossover Count
  const ema9Curr = bar.ema9;
  const ema21Curr = bar.ema21;
  const ema9Prev2 = bars[Math.max(0, pos - 2)]?.ema9 ?? ema9Curr;
  const ema21Prev2 = bars[Math.max(0, pos - 2)]?.ema21 ?? ema21Curr;
  const ema9Slope = ema9Curr - ema9Prev2;
  const ema21Slope = ema21Curr - ema21Prev2;
  const emaSpreadPct =
    bar.close > 0 ? (Math.abs(ema9Curr - ema21Curr) / bar.close) * 100 : 0;

  const lookStart = Math.max(1, pos - 9);
  let emaCrossCount = 0;
  for (let i = lookStart; i <= pos; i++) {
    const prevDiff = bars[i - 1].ema9 - bars[i - 1].ema21;
    const currDiff = bars[i].ema9 - bars[i].ema21;
    if ((prevDiff > 0 && currDiff < 0) || (prevDiff < 0 && currDiff > 0)) {
      emaCrossCount += 1;
    }
  }

  // 2. 30-Minute ORB (09:15 to 09:45 IST)
  const { dayKey: currDayKey, hhmm: currHhmm } = splitBarTime(bar.time);
  const sessionBars = bars
    .slice(0, pos + 1)
    .filter((b) => splitBarTime(b.time).dayKey === currDayKey);

  let orbBars = sessionBars.filter((b) => {
    const t = splitBarTime(b.time).hhmm;
    return t >= '09:15' && t < '09:45';
  });
  if (orbBars.length < 2 && sessionBars.length >= 2) {
    orbBars = sessionBars.slice(0, 2);
  }

  let orbHigh: number | null = null;
  let orbLow: number | null = null;
  let orbStatus = 'ORB_FORMING';

  if (orbBars.length >= 2) {
    orbHigh = Number(Math.max(...orbBars.map((b) => b.high)).toFixed(2));
    orbLow = Number(Math.min(...orbBars.map((b) => b.low)).toFixed(2));
    const prevClose = bars[Math.max(0, pos - 1)]?.close ?? bar.close;

    if (bar.close > orbHigh) {
      const sustained =
        prevClose > orbHigh || (bar.close - orbHigh) / Math.max(1, orbHigh) >= 0.0002;
      orbStatus = sustained ? 'SUSTAINED_ABOVE_ORB' : 'TESTING_ORB_HIGH';
    } else if (bar.close < orbLow) {
      const sustained =
        prevClose < orbLow || (orbLow - bar.close) / Math.max(1, orbLow) >= 0.0002;
      orbStatus = sustained ? 'SUSTAINED_BELOW_ORB' : 'TESTING_ORB_LOW';
    } else if (currHhmm >= '10:00') {
      orbStatus = 'INSIDE_ORB_AFTER_10AM';
    } else {
      orbStatus = 'INSIDE_ORB_EARLY';
    }
  }

  // 4. CPR & Previous Day High/Low Range
  let prevDayKey: string | null = null;
  for (let i = pos - 1; i >= 0; i--) {
    const dk = splitBarTime(bars[i].time).dayKey;
    if (dk && dk !== currDayKey) {
      prevDayKey = dk;
      break;
    }
  }

  let pivot: number | null = null;
  let bc: number | null = null;
  let tc: number | null = null;
  let cprWidthPct: number | null = null;
  let pdh: number | null = null;
  let pdl: number | null = null;
  let insidePrevDayRange: boolean | null = null;

  if (prevDayKey) {
    const prevDayBars = bars
      .slice(0, pos)
      .filter((b) => splitBarTime(b.time).dayKey === prevDayKey);
    if (prevDayBars.length > 0) {
      pdh = Number(Math.max(...prevDayBars.map((b) => b.high)).toFixed(2));
      pdl = Number(Math.min(...prevDayBars.map((b) => b.low)).toFixed(2));
      const pdc = prevDayBars[prevDayBars.length - 1].close;
      pivot = Number(((pdh + pdl + pdc) / 3).toFixed(2));
      const bcRaw = (pdh + pdl) / 2;
      const tcRaw = 2 * pivot - bcRaw;
      bc = Number(Math.min(bcRaw, tcRaw).toFixed(2));
      tc = Number(Math.max(bcRaw, tcRaw).toFixed(2));
      cprWidthPct = pivot > 0 ? Number(((Math.abs(tc - bc) / pivot) * 100).toFixed(4)) : null;
      insidePrevDayRange = bar.close >= pdl && bar.close <= pdh;
    }
  }

  // Deterministic Scoring Engine
  let sidewaysScore = 0;
  let bullishScore = 0;
  let bearishScore = 0;
  const sidewaysReasons: string[] = [];
  const bullReasons: string[] = [];
  const bearReasons: string[] = [];

  if (adxCurr < 20 || adxSlopingDown) {
    if (adxCurr < 20) {
      sidewaysScore += 3;
      sidewaysReasons.push(`ADX ${adxCurr.toFixed(1)} < 20`);
    }
    if (adxSlopingDown) {
      sidewaysScore += 2;
      sidewaysReasons.push(
        `ADX falling (${adxPrev2.toFixed(1)}→${adxPrev1.toFixed(1)}→${adxCurr.toFixed(1)})`
      );
    }
  } else if (adxCurr >= 22 && adxRising) {
    if (dmpCurr >= dmnCurr) {
      bullishScore += 3;
      bullReasons.push(`ADX ${adxCurr.toFixed(1)} rising (+DI ${dmpCurr.toFixed(1)} > -DI ${dmnCurr.toFixed(1)})`);
    } else {
      bearishScore += 3;
      bearReasons.push(`ADX ${adxCurr.toFixed(1)} rising (-DI ${dmnCurr.toFixed(1)} > +DI ${dmpCurr.toFixed(1)})`);
    }
  } else if (adxRising && adxCurr >= 20) {
    if (dmpCurr >= dmnCurr) bullishScore += 1;
    else bearishScore += 1;
  }

  if (orbStatus === 'INSIDE_ORB_AFTER_10AM' && orbHigh !== null && orbLow !== null) {
    sidewaysScore += 2;
    sidewaysReasons.push(`Price inside 30-min ORB [${orbLow.toFixed(1)}–${orbHigh.toFixed(1)}]`);
  } else if (orbStatus === 'SUSTAINED_ABOVE_ORB' && orbHigh !== null) {
    bullishScore += 3;
    bullReasons.push(`Sustained close > ORB_High ${orbHigh.toFixed(1)}`);
  } else if (orbStatus === 'SUSTAINED_BELOW_ORB' && orbLow !== null) {
    bearishScore += 3;
    bearReasons.push(`Sustained close < ORB_Low ${orbLow.toFixed(1)}`);
  }

  if (emaCrossCount >= 2 || emaSpreadPct < 0.05) {
    if (emaCrossCount >= 2) {
      sidewaysScore += 2;
      sidewaysReasons.push(`${emaCrossCount} EMA9/21 crosses in 10 bars`);
    }
    if (emaSpreadPct < 0.05) {
      sidewaysScore += 2;
      sidewaysReasons.push(`Flat EMA spread ${emaSpreadPct.toFixed(3)}% < 0.05%`);
    }
  } else {
    if (ema9Curr > ema21Curr && ema9Slope > 0 && ema21Slope >= 0) {
      bullishScore += 2;
      bullReasons.push(`EMA9 > EMA21 rising (${emaSpreadPct.toFixed(2)}%)`);
    } else if (ema9Curr < ema21Curr && ema9Slope < 0 && ema21Slope <= 0) {
      bearishScore += 2;
      bearReasons.push(`EMA9 < EMA21 falling (${emaSpreadPct.toFixed(2)}%)`);
    }
  }

  if (cprWidthPct !== null) {
    if (cprWidthPct > 0.35) {
      sidewaysScore += 2;
      sidewaysReasons.push(`Wide CPR ${cprWidthPct.toFixed(2)}% > 0.35%`);
    } else if (cprWidthPct <= 0.25) {
      if (ema9Curr > ema21Curr) bullishScore += 1;
      else if (ema9Curr < ema21Curr) bearishScore += 1;
    }
  }

  if (insidePrevDayRange === true && pdl !== null && pdh !== null) {
    sidewaysScore += 1;
    if (bc !== null && tc !== null && bar.close >= bc && bar.close <= tc) {
      sidewaysScore += 1;
      sidewaysReasons.push(`Trapped in CPR [${bc.toFixed(1)}–${tc.toFixed(1)}] & PDR`);
    } else {
      sidewaysReasons.push(`Inside Prev Day Range [${pdl.toFixed(1)}–${pdh.toFixed(1)}]`);
    }
  } else if (pdh !== null && bar.close > pdh) {
    bullishScore += 2;
    bullReasons.push(`Breakout > PDH ${pdh.toFixed(1)}`);
  } else if (pdl !== null && bar.close < pdl) {
    bearishScore += 2;
    bearReasons.push(`Breakdown < PDL ${pdl.toFixed(1)}`);
  }

  if (atrExpanding) {
    if (bullishScore >= bearishScore && ema9Curr >= ema21Curr) {
      bullishScore += 2;
      bullReasons.push(`ATR(14) ${atr14Curr.toFixed(1)} > SMA20 ${atrSma20Curr.toFixed(1)}`);
    } else if (bearishScore > bullishScore && ema9Curr <= ema21Curr) {
      bearishScore += 2;
      bearReasons.push(`ATR(14) ${atr14Curr.toFixed(1)} > SMA20 ${atrSma20Curr.toFixed(1)}`);
    }
  } else {
    sidewaysScore += 1;
    sidewaysReasons.push(`ATR contracting (${atr14Curr.toFixed(1)} ≤ ${atrSma20Curr.toFixed(1)})`);
  }

  const hardChopVeto =
    adxCurr < 20 &&
    (orbStatus === 'INSIDE_ORB_AFTER_10AM' || emaCrossCount >= 2 || emaSpreadPct < 0.05);

  const bestTrendScore = Math.max(bullishScore, bearishScore);
  let regime: SpotRegimeLabel;
  let tradable: boolean;
  let reasonSummary: string;

  if (hardChopVeto || sidewaysScore >= bestTrendScore || bestTrendScore < 4) {
    regime = 'SIDEWAYS_NO_TRADE';
    tradable = false;
    reasonSummary = `Blocked: ${
      sidewaysReasons.length > 0
        ? sidewaysReasons.slice(0, 3).join(' & ')
        : 'Low directional conviction'
    }`;
  } else if (bullishScore >= bearishScore + 2 && bar.close >= ema21Curr) {
    regime = 'TRENDING_BULLISH';
    tradable = true;
    reasonSummary = `Trending Bullish: ${bullReasons.slice(0, 4).join(' | ')}`;
  } else if (bearishScore >= bullishScore + 2 && bar.close <= ema21Curr) {
    regime = 'TRENDING_BEARISH';
    tradable = true;
    reasonSummary = `Trending Bearish: ${bearReasons.slice(0, 4).join(' | ')}`;
  } else {
    regime = 'SIDEWAYS_NO_TRADE';
    tradable = false;
    reasonSummary = `Blocked: ${
      sidewaysReasons.length > 0
        ? sidewaysReasons.slice(0, 2).join(' & ')
        : 'Mixed bull/bear scores'
    }`;
  }

  return {
    candleTime: bar.time,
    close: Number(bar.close.toFixed(2)),
    regime,
    tradable,
    reasonSummary,
    sidewaysScore,
    bullishScore,
    bearishScore,
    adx: Number(adxCurr.toFixed(2)),
    dmp: Number(dmpCurr.toFixed(2)),
    dmn: Number(dmnCurr.toFixed(2)),
    adxRising,
    adxSlopingDown,
    orbHigh,
    orbLow,
    orbStatus,
    ema9: Number(ema9Curr.toFixed(2)),
    ema21: Number(ema21Curr.toFixed(2)),
    emaSpreadPct: Number(emaSpreadPct.toFixed(4)),
    emaCrossCount,
    pivot,
    bc,
    tc,
    cprWidthPct,
    pdh,
    pdl,
    insidePrevDayRange,
    atr14: Number(atr14Curr.toFixed(2)),
    atrSma20: Number(atrSma20Curr.toFixed(2)),
    atrExpanding,
  };
}

export function formatRegimeShortLabel(regime: SpotRegimeLabel): string {
  if (regime === 'TRENDING_BULLISH') return 'TRENDING BULLISH';
  if (regime === 'TRENDING_BEARISH') return 'TRENDING BEARISH';
  return 'SIDEWAYS';
}

export function detectTodayTrendTransitions(
  bars: ComputedBar[]
): Array<{
  id: string;
  candleTime: string;
  spotClose: number;
  fromRegime: SpotRegimeLabel;
  toRegime: SpotRegimeLabel;
  transitionLabel: string;
  reasonSummary: string;
}> {
  if (bars.length < 24) return [];
  const latestDayPrefix = bars[bars.length - 1].time.split(' ')[0] ?? '';
  let firstTodayIdx = bars.findIndex((b) => b.time.startsWith(`${latestDayPrefix} `));
  if (firstTodayIdx < 0) firstTodayIdx = Math.max(22, bars.length - 26);

  const startIdx = Math.max(22, firstTodayIdx);
  const transitions: Array<{
    id: string;
    candleTime: string;
    spotClose: number;
    fromRegime: SpotRegimeLabel;
    toRegime: SpotRegimeLabel;
    transitionLabel: string;
    reasonSummary: string;
  }> = [];

  let prevRegime = classifySpotMarketRegime(bars, startIdx - 1).regime;
  for (let i = startIdx; i < bars.length; i++) {
    const assessment = classifySpotMarketRegime(bars, i);
    if (assessment.regime !== prevRegime) {
      transitions.push({
        id: `TREND|${assessment.candleTime}|${prevRegime}->${assessment.regime}`,
        candleTime: assessment.candleTime,
        spotClose: assessment.close,
        fromRegime: prevRegime,
        toRegime: assessment.regime,
        transitionLabel: `${formatRegimeShortLabel(prevRegime)} → ${formatRegimeShortLabel(assessment.regime)}`,
        reasonSummary: assessment.reasonSummary,
      });
      prevRegime = assessment.regime;
    }
  }
  return transitions;
}

export function generateOneYearFallbackCandles(): Candle[] {
  const candles: Candle[] = [];
  const monthNames = ['Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov'];
  let price = 23450;
  let dayCount = 0;

  for (let m = 0; m < 12; m++) {
    const daysInMonth = 21;
    const yearTag = m === 0 ? '25' : '26';
    for (let d = 0; d < daysInMonth; d++) {
      dayCount += 1;
      const dayNum = String(d + 1).padStart(2, '0');
      const dayTag = `${dayNum} ${monthNames[m]} ${yearTag}`;
      const dayRegime = (dayCount + m) % 5; // 0,1 = bull trend; 2 = sideways; 3,4 = bear/reversal

      for (let b = 0; b < 26; b++) {
        const totalMins = 9 * 60 + 15 + b * 15;
        const hh = String(Math.floor(totalMins / 60)).padStart(2, '0');
        const mm = String(totalMins % 60).padStart(2, '0');

        const wave = Math.sin((dayCount * 26 + b) * 0.27);
        const micro = Math.cos((b * 3 + d) * 0.85);
        let drift = 0;
        if (dayRegime === 0 || dayRegime === 1) {
          drift = 5.2 + wave * 14 + micro * 8;
        } else if (dayRegime === 2) {
          drift = wave * 9 + micro * 7;
        } else if (dayRegime === 3) {
          drift = -4.9 + wave * 14 + micro * 8;
        } else {
          drift = (b < 12 ? 5.8 : -7.2) + wave * 12 + micro * 7;
        }

        const open = Number(price.toFixed(2));
        const close = Number(Math.max(22000, open + drift).toFixed(2));
        const wickUp = 6 + ((b * 7 + d * 3) % 13);
        const wickDn = 6 + ((b * 5 + d * 2) % 12);
        const high = Number((Math.max(open, close) + wickUp).toFixed(2));
        const low = Number((Math.min(open, close) - wickDn).toFixed(2));
        const volume =
          135000 +
          ((dayCount * 1731 + b * 19381) % 110000) +
          (Math.abs(drift) > 14 ? 85000 : 0);

        candles.push({
          time: `${dayTag} ${hh}:${mm}`,
          open,
          high,
          low,
          close,
          volume,
        });
        price = close;
      }
    }
  }
  return candles;
}

export const generateSixMonthFallbackCandles = generateOneYearFallbackCandles;

export function checkTrendAlignment(
  regime: SpotRegimeLabel | null | undefined,
  direction: 'CE' | 'PE'
): { allowed: boolean; reason: string } {
  if (!regime || regime === 'SIDEWAYS_NO_TRADE') {
    return {
      allowed: false,
      reason: 'Entry blocked — trend not matching (market is SIDEWAYS / NO TRADE)',
    };
  }
  if (direction === 'CE' && regime !== 'TRENDING_BULLISH') {
    return {
      allowed: false,
      reason: 'Entry blocked — trend not matching (CE signal vs TRENDING BEARISH)',
    };
  }
  if (direction === 'PE' && regime !== 'TRENDING_BEARISH') {
    return {
      allowed: false,
      reason: 'Entry blocked — trend not matching (PE signal vs TRENDING BULLISH)',
    };
  }
  return { allowed: true, reason: '' };
}

function precomputeSpotRegimeLabels(bars: ComputedBar[]): SpotRegimeLabel[] {
  const n = bars.length;
  if (n === 0) return [];
  const { adx, dmp, dmn } = calcAdxSeries(bars, 14);
  const atrSeries = calcAtr(bars, 14);

  // Precompute day OHLC boundaries for ORB & Previous Day CPR/PDR
  const dayStats = new Map<
    string,
    { high: number; low: number; close: number; orbHigh: number | null; orbLow: number | null; firstTwo: ComputedBar[] }
  >();
  const dayOrder: string[] = [];

  for (let i = 0; i < n; i++) {
    const { dayKey, hhmm } = splitBarTime(bars[i].time);
    let st = dayStats.get(dayKey);
    if (!st) {
      st = {
        high: bars[i].high,
        low: bars[i].low,
        close: bars[i].close,
        orbHigh: null,
        orbLow: null,
        firstTwo: [],
      };
      dayStats.set(dayKey, st);
      dayOrder.push(dayKey);
    } else {
      st.high = Math.max(st.high, bars[i].high);
      st.low = Math.min(st.low, bars[i].low);
      st.close = bars[i].close;
    }
    if ((hhmm >= '09:15' && hhmm < '09:45') || st.firstTwo.length < 2) {
      if (st.firstTwo.length < 2) {
        st.firstTwo.push(bars[i]);
        if (st.firstTwo.length === 2) {
          st.orbHigh = Math.max(st.firstTwo[0].high, st.firstTwo[1].high);
          st.orbLow = Math.min(st.firstTwo[0].low, st.firstTwo[1].low);
        }
      }
    }
  }

  const dayIdxMap = new Map<string, number>();
  dayOrder.forEach((dk, idx) => dayIdxMap.set(dk, idx));

  const labels: SpotRegimeLabel[] = [];
  for (let i = 0; i < n; i++) {
    if (i < 21) {
      labels.push('SIDEWAYS_NO_TRADE');
      continue;
    }

    const bar = bars[i];
    const { dayKey, hhmm } = splitBarTime(bar.time);
    const adxCurr = adx[i] ?? 0;
    const adxPrev1 = adx[i - 1] ?? adxCurr;
    const adxPrev2 = adx[i - 2] ?? adxPrev1;
    const dmpCurr = dmp[i] ?? 0;
    const dmnCurr = dmn[i] ?? 0;

    const adxDown =
      (adxCurr < adxPrev1 && adxPrev1 < adxPrev2) ||
      (adxCurr < adxPrev1 && adxCurr < adxPrev2);
    const adxUp = adxCurr > adxPrev1 && adxCurr >= adxPrev2;

    const atrCurr = atrSeries[i] ?? 0;
    const atrStart = Math.max(0, i - 19);
    let atrSum = 0;
    for (let k = atrStart; k <= i; k++) atrSum += atrSeries[k] ?? 0;
    const atrSma = atrSum / Math.max(1, i - atrStart + 1);
    const atrExp = atrCurr > atrSma;

    const ema9Curr = bar.ema9;
    const ema21Curr = bar.ema21;
    const ema9Slope = ema9Curr - bars[i - 2].ema9;
    const ema21Slope = ema21Curr - bars[i - 2].ema21;
    const spreadPct = bar.close > 0 ? (Math.abs(ema9Curr - ema21Curr) / bar.close) * 100 : 0;

    let crossCnt = 0;
    const cs = Math.max(1, i - 9);
    for (let k = cs; k <= i; k++) {
      const pd = bars[k - 1].ema9 - bars[k - 1].ema21;
      const cd = bars[k].ema9 - bars[k].ema21;
      if ((pd > 0 && cd < 0) || (pd < 0 && cd > 0)) crossCnt += 1;
    }

    const currDay = dayStats.get(dayKey);
    const orbH = currDay?.orbHigh ?? null;
    const orbL = currDay?.orbLow ?? null;
    const prevClose = bars[i - 1].close;
    let orbState = 'ORB_FORMING';
    if (orbH !== null && orbL !== null) {
      if (bar.close > orbH) {
        orbState =
          prevClose > orbH || (bar.close - orbH) / Math.max(1, orbH) >= 0.0002
            ? 'SUSTAINED_ABOVE_ORB'
            : 'TESTING_ORB_HIGH';
      } else if (bar.close < orbL) {
        orbState =
          prevClose < orbL || (orbL - bar.close) / Math.max(1, orbL) >= 0.0002
            ? 'SUSTAINED_BELOW_ORB'
            : 'TESTING_ORB_LOW';
      } else if (hhmm >= '10:00') {
        orbState = 'INSIDE_ORB_AFTER_10AM';
      }
    }

    const dIdx = dayIdxMap.get(dayKey) ?? 0;
    const prevDayKey = dIdx > 0 ? dayOrder[dIdx - 1] : null;
    const prevDay = prevDayKey ? dayStats.get(prevDayKey) : null;

    let sideways = 0;
    let bull = 0;
    let bear = 0;

    if (adxCurr < 20 || adxDown) {
      if (adxCurr < 20) sideways += 3;
      if (adxDown) sideways += 2;
    } else if (adxCurr >= 22 && adxUp) {
      if (dmpCurr >= dmnCurr) bull += 3;
      else bear += 3;
    } else if (adxUp && adxCurr >= 20) {
      if (dmpCurr >= dmnCurr) bull += 1;
      else bear += 1;
    }

    if (orbState === 'INSIDE_ORB_AFTER_10AM') sideways += 2;
    else if (orbState === 'SUSTAINED_ABOVE_ORB') bull += 3;
    else if (orbState === 'SUSTAINED_BELOW_ORB') bear += 3;

    if (crossCnt >= 2 || spreadPct < 0.05) {
      if (crossCnt >= 2) sideways += 2;
      if (spreadPct < 0.05) sideways += 2;
    } else {
      if (ema9Curr > ema21Curr && ema9Slope > 0 && ema21Slope >= 0) bull += 2;
      else if (ema9Curr < ema21Curr && ema9Slope < 0 && ema21Slope <= 0) bear += 2;
    }

    if (prevDay) {
      const p = (prevDay.high + prevDay.low + prevDay.close) / 3;
      const bc = (prevDay.high + prevDay.low) / 2;
      const tc = 2 * p - bc;
      const cprW = p > 0 ? (Math.abs(tc - bc) / p) * 100 : 0;
      if (cprW > 0.35) sideways += 2;
      else if (cprW <= 0.25) {
        if (ema9Curr > ema21Curr) bull += 1;
        else if (ema9Curr < ema21Curr) bear += 1;
      }

      if (bar.close >= prevDay.low && bar.close <= prevDay.high) {
        sideways += 1;
        if (bar.close >= Math.min(bc, tc) && bar.close <= Math.max(bc, tc)) sideways += 1;
      } else if (bar.close > prevDay.high) {
        bull += 2;
      } else if (bar.close < prevDay.low) {
        bear += 2;
      }
    }

    if (atrExp) {
      if (bull >= bear && ema9Curr >= ema21Curr) bull += 2;
      else if (bear > bull && ema9Curr <= ema21Curr) bear += 2;
    } else {
      sideways += 1;
    }

    const hardChop =
      adxCurr < 20 && (orbState === 'INSIDE_ORB_AFTER_10AM' || crossCnt >= 2 || spreadPct < 0.05);
    const bestTrend = Math.max(bull, bear);

    if (hardChop || sideways >= bestTrend || bestTrend < 4) {
      labels.push('SIDEWAYS_NO_TRADE');
    } else if (bull >= bear + 2 && bar.close >= ema21Curr) {
      labels.push('TRENDING_BULLISH');
    } else if (bear >= bull + 2 && bar.close <= ema21Curr) {
      labels.push('TRENDING_BEARISH');
    } else {
      labels.push('SIDEWAYS_NO_TRADE');
    }
  }
  return labels;
}

function extractMonthLabel(timeStr: string): string {
  const parts = timeStr.trim().split(/\s+/);
  // Expect e.g. "05 Dec 26 09:15" or "05 Dec 09:15" or "Today 09:15"
  if (parts.length >= 4) return `${parts[1]} '${parts[2]}`;
  if (parts.length === 3) return parts[1];
  return parts[0] || 'Current';
}

export interface BacktestLiveOverrides {
  liveChain?: Record<
    number,
    {
      ceLtp: number | null;
      peLtp: number | null;
      ceSymbol?: string | null;
      peSymbol?: string | null;
    }
  >;
  liveExpiryIso?: string | null;
  realOptionCandlesBySymbol?: Record<string, Candle[]>;
  liveDayKey?: string | null;
}

function estimateHistoricalBarDteDays(timeStr: string, expiryWeekOffset = 0): number {
  const m = timeStr
    .trim()
    .match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{2,4})\s+(\d{1,2}):(\d{2})/);
  if (!m) return 3;
  const day = Number(m[1]);
  const monthIdx = [
    'jan', 'feb', 'mar', 'apr', 'may', 'jun',
    'jul', 'aug', 'sep', 'oct', 'nov', 'dec',
  ].indexOf(m[2].toLowerCase());
  if (monthIdx < 0) return 3;
  const rawYr = Number(m[3]);
  const year = rawYr < 100 ? 2000 + rawYr : rawYr;
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const utc = new Date(Date.UTC(year, monthIdx, day));
  const weekday = utc.getUTCDay(); // 0=Sun..6=Sat
  // NSE NIFTY 50 weekly expiry is Tuesday (weekday === 2)
  let daysAhead = (2 - weekday + 7) % 7;
  if (daysAhead === 0 && (hour > 15 || (hour === 15 && minute >= 30))) {
    daysAhead = 7;
  }
  const totalDaysAhead = daysAhead + Math.max(0, expiryWeekOffset) * 7;
  const nowMs = Date.UTC(year, monthIdx, day, hour, minute);
  const expMs = Date.UTC(year, monthIdx, day + totalDaysAhead, 15, 30);
  const hoursLeft = Math.max(1.5, (expMs - nowMs) / 3600000);
  return Number((hoursLeft / 24).toFixed(2));
}

function runSingleScannerSixMonth(
  scannerName: ScannerBacktestName,
  allBars: ComputedBar[],
  cfg: StrategyConfig,
  regimeLabels: SpotRegimeLabel[],
  applyRegimeGate: boolean,
  liveOverrides?: BacktestLiveOverrides
): ScannerSixMonthReport {
  const trades: BacktestTrade[] = [];
  const warmup = Math.min(60, Math.floor(allBars.length * 0.1));
  const qty = cfg.lotSize * cfg.lots;
  const lastAllBar = allBars[allBars.length - 1];
  const latestSpotAll = lastAllBar?.close ?? 0;
  const liveDayKey =
    liveOverrides?.liveDayKey ??
    (liveOverrides?.liveChain && lastAllBar ? splitBarTime(lastAllBar.time).dayKey : null);
  const liveExpiryDte = liveOverrides?.liveExpiryIso
    ? getWeeklyExpiryInfo(cfg.expiryWeekOffset, new Date(), liveOverrides.liveExpiryIso).dteDays
    : null;

  interface OpenPos {
    tradeNo: number;
    entryTime: string;
    dayKey: string;
    direction: 'CE' | 'PE';
    atmStrike: number;
    fyersSymbol: string;
    quantity: number;
    entrySpot: number;
    optionEntry: number;
    optionInitialSl: number;
    optionTsl: number;
    optionTarget: number;
    highSinceEntry: number;
    target120Alerted: boolean;
    capitalRequired: number;
    optRiskPts: number;
    logicReason: string;
  }

  let openPositions: OpenPos[] = [];
  let tradeNo = 0;
  const isBtstScanner = scannerName === 'BTST (3:15 PM)';
  const isRsiScanner = scannerName === 'RSI(4)/WMA(21)';
  const btstEnteredDays = new Set<string>();

  const mapOpt = (spot: number, entrySpot: number, entryOpt: number, dir: 'CE' | 'PE') => {
    const diff = dir === 'CE' ? spot - entrySpot : entrySpot - spot;
    return Number(Math.max(1, entryOpt + diff * cfg.optionDelta).toFixed(2));
  };

  let pendingRsiOptEntry: {
    direction: 'CE' | 'PE';
    armedTime: string;
    armedSpot: number;
    spotSl: number;
    strike: number;
  } | null = null;
  let currentDayStartIdx = 0;

  const resolveBarOptOhlc = (barIdx: number, strike: number, dir: 'CE' | 'PE') => {
    const bk = allBars[barIdx];
    const isCe = dir === 'CE';
    const bDayKey = splitBarTime(bk.time).dayKey;
    const isLiveDay = Boolean(liveDayKey && bDayKey === liveDayKey);

    if (isLiveDay) {
      const q = liveOverrides?.liveChain?.[strike];
      const sym = isCe ? q?.ceSymbol : q?.peSymbol;
      const liveLtp = isCe ? q?.ceLtp ?? null : q?.peLtp ?? null;
      const realRows = sym ? liveOverrides?.realOptionCandlesBySymbol?.[sym] : undefined;
      if (realRows && realRows.length > 0) {
        const bucket =
          typeof bk.ts === 'number' && Number.isFinite(bk.ts)
            ? Math.floor(bk.ts / 900) * 900
            : null;
        const rc =
          realRows.find((r) => r.time === bk.time) ??
          (bucket !== null
            ? realRows.find(
                (r) =>
                  typeof r.ts === 'number' &&
                  Number.isFinite(r.ts) &&
                  Math.floor(r.ts / 900) * 900 === bucket
              )
            : undefined);
        if (rc) {
          let open = Number(rc.open.toFixed(2));
          let high = Number(rc.high.toFixed(2));
          let low = Number(rc.low.toFixed(2));
          let close = Number(rc.close.toFixed(2));
          if (barIdx === allBars.length - 1 && liveLtp && liveLtp > 0) {
            close = Number(liveLtp.toFixed(2));
            high = Number(Math.max(high, close).toFixed(2));
            low = Number(Math.min(low, close).toFixed(2));
          }
          const vol =
            typeof rc.volume === 'number' && rc.volume > 0
              ? rc.volume
              : Math.max(0, bk.volume ?? 0);
          return { open, high, low, close, volume: vol };
        }
      }
      if (liveLtp && liveLtp > 0) {
        const mapLive = (spotVal: number) => {
          const diff = isCe ? spotVal - latestSpotAll : latestSpotAll - spotVal;
          return Number(Math.max(1, liveLtp + diff * cfg.optionDelta).toFixed(2));
        };
        const open = mapLive(bk.open);
        const close = mapLive(bk.close);
        const pHigh = mapLive(isCe ? bk.high : bk.low);
        const pLow = mapLive(isCe ? bk.low : bk.high);
        return {
          open,
          high: Number(Math.max(open, close, pHigh, pLow).toFixed(2)),
          low: Number(Math.min(open, close, pHigh, pLow).toFixed(2)),
          close,
          volume: Math.max(0, bk.volume ?? 0),
        };
      }
    }

    const dteDays =
      isLiveDay && liveExpiryDte !== null
        ? liveExpiryDte
        : estimateHistoricalBarDteDays(bk.time, cfg.expiryWeekOffset);
    const open = estimateOptionPremium(bk.open, strike, dir, dteDays, cfg.impliedVolatility);
    const close = estimateOptionPremium(bk.close, strike, dir, dteDays, cfg.impliedVolatility);
    const pHigh = estimateOptionPremium(
      isCe ? bk.high : bk.low,
      strike,
      dir,
      dteDays,
      cfg.impliedVolatility
    );
    const pLow = estimateOptionPremium(
      isCe ? bk.low : bk.high,
      strike,
      dir,
      dteDays,
      cfg.impliedVolatility
    );
    return {
      open,
      high: Number(Math.max(open, close, pHigh, pLow).toFixed(2)),
      low: Number(Math.min(open, close, pHigh, pLow).toFixed(2)),
      close,
      volume: Math.max(0, bk.volume ?? 0),
    };
  };

  const evalRsiOptionBarWithVwap = (
    strike: number,
    dir: 'CE' | 'PE',
    fromIdx: number,
    toIdx: number
  ) => {
    let cumPV = 0;
    let cumVol = 0;
    let tpSum = 0;
    let count = 0;
    let lastBar = { open: 1, high: 1, low: 1, close: 1, vwap: 1 };

    for (let k = fromIdx; k <= toIdx; k++) {
      const ob = resolveBarOptOhlc(k, strike, dir);
      const tp = (ob.high + ob.low + ob.close) / 3;
      const vol = Number.isFinite(ob.volume) && ob.volume > 0 ? ob.volume : 0;
      cumPV += tp * vol;
      cumVol += vol;
      tpSum += tp;
      count += 1;
      const vwap = Number((cumVol > 0 ? cumPV / cumVol : tpSum / Math.max(1, count)).toFixed(2));
      lastBar = { open: ob.open, high: ob.high, low: ob.low, close: ob.close, vwap };
    }

    return lastBar;
  };

  // Seed pendingRsiOptEntry from warmup bars so a carried-over armed setup is tracked cleanly
  if (isRsiScanner) {
    for (let k = 0; k < warmup; k++) {
      const bk = allBars[k];
      const dKey = splitBarTime(bk.time).dayKey;
      const prevDKey = k > 0 ? splitBarTime(allBars[k - 1].time).dayKey : dKey;
      if (k === 0 || bk.isDayFirstCandle || dKey !== prevDKey) {
        currentDayStartIdx = k;
      }
      if (bk.rsiCrossUp) {
        const atm = calculateAtmStrike(bk.close, cfg.strikeStep);
        pendingRsiOptEntry = {
          direction: 'CE',
          armedTime: bk.time,
          armedSpot: bk.close,
          spotSl: bk.low,
          strike: atm + RSI_STRIKE_OFFSET * cfg.strikeStep,
        };
      } else if (bk.rsiCrossDown) {
        const atm = calculateAtmStrike(bk.close, cfg.strikeStep);
        pendingRsiOptEntry = {
          direction: 'PE',
          armedTime: bk.time,
          armedSpot: bk.close,
          spotSl: bk.high,
          strike: atm - RSI_STRIKE_OFFSET * cfg.strikeStep,
        };
      }
    }
  }

  for (let i = warmup; i < allBars.length; i++) {
    const b = allBars[i];
    const { dayKey, hhmm } = splitBarTime(b.time);
    const isEodBar = hhmm >= cfg.eodReminderHhmm;
    const nextDayStarts =
      i > warmup && splitBarTime(allBars[i - 1].time).dayKey !== dayKey;

    if (i === 0 || nextDayStarts || b.isDayFirstCandle) {
      currentDayStartIdx = i;
    }

    // Force close any stray intraday open position at day change (BTST carries overnight to next morning)
    if (nextDayStarts && openPositions.length > 0 && !isBtstScanner) {
      const prevBar = allBars[i - 1];
      for (const pos of openPositions) {
        const optExit = isRsiScanner
          ? resolveBarOptOhlc(i - 1, pos.atmStrike, pos.direction).close
          : mapOpt(prevBar.close, pos.entrySpot, pos.optionEntry, pos.direction);
        const pnlPts = Number((optExit - pos.optionEntry).toFixed(2));
        trades.push({
          tradeNo: pos.tradeNo,
          entryTime: pos.entryTime,
          exitTime: prevBar.time,
          direction: pos.direction,
          atmStrike: pos.atmStrike,
          fyersSymbol: pos.fyersSymbol,
          quantity: pos.quantity,
          estPremium: pos.optionEntry,
          optionInitialSl: pos.optionInitialSl,
          optionTrailingSlExit: pos.optionTsl,
          optionTargetPrice: pos.optionTarget,
          optionExitPrice: optExit,
          highSinceEntry: pos.highSinceEntry,
          capitalRequired: pos.capitalRequired,
          entrySpot: pos.entrySpot,
          exitSpot: prevBar.close,
          exitReason: 'EOD_SQUAREOFF',
          logicReason: pos.logicReason,
          pnlPoints: pnlPts,
          pnlInr: Number((pnlPts * pos.quantity).toFixed(2)),
        });
      }
      openPositions = [];
    }

    // Manage active open positions
    const remaining: OpenPos[] = [];
    for (const pos of openPositions) {
      const isCe = pos.direction === 'CE';

      let optHigh: number;
      let optLow: number;
      let optClose: number;
      let exitTriggered = false;
      let exitPrice = 0;
      let exitReason = '';

      if (isBtstScanner) {
        const isNextDay = pos.dayKey !== dayKey;
        const holdDte = isNextDay ? 2.25 : 3.0;
        const optOpen = estimateOptionPremium(
          b.open,
          pos.atmStrike,
          pos.direction,
          holdDte,
          cfg.impliedVolatility
        );
        optHigh = estimateOptionPremium(
          isCe ? b.high : b.low,
          pos.atmStrike,
          pos.direction,
          holdDte,
          cfg.impliedVolatility
        );
        optLow = estimateOptionPremium(
          isCe ? b.low : b.high,
          pos.atmStrike,
          pos.direction,
          holdDte,
          cfg.impliedVolatility
        );
        optClose = estimateOptionPremium(
          b.close,
          pos.atmStrike,
          pos.direction,
          holdDte,
          cfg.impliedVolatility
        );
        pos.highSinceEntry = Math.max(pos.highSinceEntry, optHigh, optOpen);

        if (isNextDay) {
          if (optOpen <= pos.optionTsl) {
            exitTriggered = true;
            exitPrice = optOpen;
            exitReason = 'BTST_GAP_SL';
          } else if (optOpen >= pos.optionTarget) {
            exitTriggered = true;
            exitPrice = optOpen;
            exitReason = 'BTST_GAP_TARGET';
          } else if (optLow <= pos.optionTsl) {
            exitTriggered = true;
            exitPrice = pos.optionTsl;
            exitReason = 'BTST_MORNING_SL';
          } else if (optHigh >= pos.optionTarget) {
            exitTriggered = true;
            exitPrice = pos.optionTarget;
            exitReason = 'BTST_MORNING_TARGET';
          } else if (hhmm >= '09:30' || i === allBars.length - 1) {
            exitTriggered = true;
            exitPrice = optClose;
            exitReason = 'BTST_0930_EXIT';
          }
        } else if (i === allBars.length - 1) {
          exitTriggered = true;
          exitPrice = optClose;
          exitReason = 'END_OF_BACKTEST';
        }
      } else {
        if (isRsiScanner) {
          const ob = resolveBarOptOhlc(i, pos.atmStrike, pos.direction);
          optHigh = ob.high;
          optLow = ob.low;
          optClose = ob.close;
        } else {
          optHigh = mapOpt(isCe ? b.high : b.low, pos.entrySpot, pos.optionEntry, pos.direction);
          optLow = mapOpt(isCe ? b.low : b.high, pos.entrySpot, pos.optionEntry, pos.direction);
          optClose = mapOpt(b.close, pos.entrySpot, pos.optionEntry, pos.direction);
        }
        pos.highSinceEntry = Math.max(pos.highSinceEntry, optHigh);
        exitPrice = optClose;

        if (scannerName === 'EMA+ST') {
          const riskEval = evaluateOptionRiskTs({
            optionType: pos.direction,
            entryPrice: pos.optionEntry,
            initialSl: pos.optionInitialSl,
            trailingSl: pos.optionTsl,
            highSinceEntry: pos.highSinceEntry,
            target120Alerted: pos.target120Alerted,
            optionHigh: optHigh,
            optionLow: optLow,
            optionClose: optClose,
            st1Green: b.stFastDir === 1,
            cfg,
          });
          pos.highSinceEntry = riskEval.newHighSinceEntry;
          pos.optionTsl = riskEval.newTrailingSl;
          if (riskEval.target120Milestone) pos.target120Alerted = true;
          if (riskEval.exitTriggered) {
            exitTriggered = true;
            exitPrice = riskEval.exitPrice ?? optClose;
            exitReason = riskEval.exitReason;
          }
        } else if (scannerName === 'RSI(4)/WMA(21)') {
          // RSI(4)/WMA(21) 1:3 Target + Dynamic TSL:
          // Target 1 (1:1) reached -> TSL moves to Entry (0R)
          // Target 2 (1:2) reached -> TSL moves to 1.5R
          // Target 3 (1:3) reached -> TSL moves to 2.5R (keep riding until TSL hit)
          const target1Val = Number((pos.optionEntry + pos.optRiskPts).toFixed(2));
          const target2Val = Number((pos.optionEntry + pos.optRiskPts * 2).toFixed(2));
          const target3Val = Number((pos.optionEntry + pos.optRiskPts * 3).toFixed(2));
          const tslBe = Number(pos.optionEntry.toFixed(2));
          const tsl15R = Number((pos.optionEntry + pos.optRiskPts * 1.5).toFixed(2));
          const tsl25R = Number((pos.optionEntry + pos.optRiskPts * 2.5).toFixed(2));

          const prevTsl = pos.optionTsl;
          if (optLow <= prevTsl) {
            exitTriggered = true;
            exitPrice = prevTsl;
            exitReason =
              prevTsl >= pos.optionEntry + pos.optRiskPts * 2.45
                ? 'TSL_2.5R_HIT'
                : prevTsl >= pos.optionEntry + pos.optRiskPts * 1.45
                  ? 'TSL_1.5R_HIT'
                  : prevTsl > pos.optionInitialSl + 0.05
                    ? 'TSL_ENTRY_BE'
                    : 'SL_HIT';
          } else {
            if (optHigh >= target3Val) {
              pos.optionTsl = Math.max(pos.optionTsl, tsl25R);
            } else if (optHigh >= target2Val) {
              pos.optionTsl = Math.max(pos.optionTsl, tsl15R);
            } else if (optHigh >= target1Val) {
              pos.optionTsl = Math.max(pos.optionTsl, tslBe);
            }

            if (pos.optionTsl > prevTsl + 0.01 && optClose <= pos.optionTsl) {
              exitTriggered = true;
              exitPrice = pos.optionTsl;
              exitReason =
                pos.optionTsl >= pos.optionEntry + pos.optRiskPts * 2.45
                  ? 'TSL_2.5R_HIT'
                  : pos.optionTsl >= pos.optionEntry + pos.optRiskPts * 1.45
                    ? 'TSL_1.5R_HIT'
                    : 'TSL_ENTRY_BE';
            }
          }
        } else {
          // Keltner dynamic TSL rules:
          // Hit 1:1 -> TSL moves to 50% of 1:1 (+0.5R)
          // Hit 1:2 -> TSL moves to 1:1.5 (+1.5R) or target exit at 1:2 (+2.0R)
          const oneToOneVal = Number((pos.optionEntry + pos.optRiskPts).toFixed(2));
          const tslAt1R = Number((pos.optionEntry + pos.optRiskPts * 0.5).toFixed(2));
          const tslAt2R = Number((pos.optionEntry + pos.optRiskPts * 1.5).toFixed(2));

          if (optLow <= pos.optionTsl) {
            exitTriggered = true;
            exitPrice = pos.optionTsl;
            exitReason =
              pos.optionTsl > pos.optionInitialSl + 0.2 ? 'TSL_EXIT' : 'SL_HIT';
          } else {
            if (optHigh >= pos.optionTarget) {
              pos.optionTsl = Math.max(pos.optionTsl, tslAt2R);
              exitTriggered = true;
              exitPrice = pos.optionTarget;
              exitReason = 'TARGET_1_2_HIT';
            } else if (optHigh >= oneToOneVal) {
              pos.optionTsl = Math.max(pos.optionTsl, tslAt1R);
            }
          }
        }

        if (!exitTriggered && (isEodBar || i === allBars.length - 1)) {
          exitTriggered = true;
          exitPrice = optClose;
          exitReason = isEodBar ? 'EOD_1515_EXIT' : 'END_OF_BACKTEST';
        }
      }

      if (exitTriggered) {
        const pnlPts = Number((exitPrice - pos.optionEntry).toFixed(2));
        trades.push({
          tradeNo: pos.tradeNo,
          entryTime: pos.entryTime,
          exitTime: b.time,
          direction: pos.direction,
          atmStrike: pos.atmStrike,
          fyersSymbol: pos.fyersSymbol,
          quantity: pos.quantity,
          estPremium: pos.optionEntry,
          optionInitialSl: pos.optionInitialSl,
          optionTrailingSlExit: pos.optionTsl,
          optionTargetPrice: pos.optionTarget,
          optionExitPrice: exitPrice,
          highSinceEntry: pos.highSinceEntry,
          capitalRequired: pos.capitalRequired,
          entrySpot: pos.entrySpot,
          exitSpot: b.close,
          exitReason,
          logicReason: pos.logicReason,
          pnlPoints: pnlPts,
          pnlInr: Number((pnlPts * pos.quantity).toFixed(2)),
        });
      } else {
        remaining.push(pos);
      }
    }
    openPositions = remaining;

    // For RSI(4)/WMA(21), always track the latest spot armed candle even outside entry window or at max positions
    if (isRsiScanner) {
      if (b.rsiCrossUp) {
        const atm = calculateAtmStrike(b.close, cfg.strikeStep);
        pendingRsiOptEntry = {
          direction: 'CE',
          armedTime: b.time,
          armedSpot: b.close,
          spotSl: b.low,
          strike: atm + RSI_STRIKE_OFFSET * cfg.strikeStep,
        };
      } else if (b.rsiCrossDown) {
        const atm = calculateAtmStrike(b.close, cfg.strikeStep);
        pendingRsiOptEntry = {
          direction: 'PE',
          armedTime: b.time,
          armedSpot: b.close,
          spotSl: b.high,
          strike: atm - RSI_STRIKE_OFFSET * cfg.strikeStep,
        };
      }
    }

    if (i >= allBars.length - 1) continue;

    if (isBtstScanner) {
      if (hhmm < '15:20' || hhmm > '15:30') continue;
      if (openPositions.length > 0 || btstEnteredDays.has(dayKey)) continue;
    } else {
      // Intraday entry window (09:15 to 15:00 IST)
      if (hhmm > cfg.entryEndHhmm) continue;
      const allowNewEntry = isRsiScanner
        ? openPositions.length < 2
        : openPositions.length === 0;
      if (!allowNewEntry) continue;
    }

    let triggered = false;
    let direction: 'CE' | 'PE' = 'CE';
    let entrySpot = b.close;
    let riskEntrySpot = b.close;
    let spotSl = b.low;
    let logicReason = '';
    let rsiLockedStrike: number | null = null;
    let rsiLockedOptEntry: number | null = null;

    if (scannerName === 'EMA+ST' && (b.bullTrigger || b.bearTrigger)) {
      triggered = true;
      direction = b.bullTrigger ? 'CE' : 'PE';
      entrySpot = b.close;
      riskEntrySpot = b.close;
      const spotMoveSl = cfg.stopLossPoints / Math.max(0.2, cfg.optionDelta);
      spotSl = Number((direction === 'CE' ? entrySpot - spotMoveSl : entrySpot + spotMoveSl).toFixed(2));
      logicReason = b.triggerReason;
    } else if (scannerName === 'Keltner (50,1)' && (b.kcBullTrigger || b.kcBearTrigger)) {
      triggered = true;
      direction = b.kcBullTrigger ? 'CE' : 'PE';
      const lvl = direction === 'CE' ? b.kcSetupHigh : b.kcSetupLow;
      entrySpot =
        lvl !== null
          ? Number((direction === 'CE' ? Math.max(lvl, b.open) : Math.min(lvl, b.open)).toFixed(2))
          : b.close;
      riskEntrySpot = entrySpot;
      spotSl = b.kcMiddle;
      logicReason = b.kcReason;
    } else if (
      isRsiScanner &&
      pendingRsiOptEntry !== null &&
      pendingRsiOptEntry.armedTime !== b.time
    ) {
      const pending = pendingRsiOptEntry;
      const optBar = evalRsiOptionBarWithVwap(
        pending.strike,
        pending.direction,
        currentDayStartIdx,
        i
      );
      if (doesBarTouchLevel(optBar, optBar.vwap, RSI_OPTION_VWAP_TOLERANCE)) {
        triggered = true;
        direction = pending.direction;
        entrySpot = b.close;
        riskEntrySpot = pending.armedSpot;
        spotSl = pending.spotSl;
        rsiLockedStrike = pending.strike;
        rsiLockedOptEntry = Number(
          Math.min(optBar.high, Math.max(optBar.low, optBar.vwap)).toFixed(2)
        );
        const atmTag =
          pending.direction === 'CE'
            ? `ATM+${RSI_STRIKE_OFFSET}`
            : `ATM-${RSI_STRIKE_OFFSET}`;
        logicReason = `Spot armed ${pending.armedTime} (${pending.direction}) · ${pending.strike} ${pending.direction} (${atmTag}) touched Option VWAP ₹${optBar.vwap.toFixed(1)} (±₹${RSI_OPTION_VWAP_TOLERANCE}) [spot ignored]`;
      }
    } else if (isBtstScanner) {
      if (b.rsi4 > 70) {
        triggered = true;
        direction = 'CE';
        entrySpot = b.close;
        riskEntrySpot = b.close;
        spotSl = b.low;
        logicReason = `5m BTST Alert after 3:20 PM (${b.time}): RSI(${cfg.rsiPeriod}) ${b.rsi4.toFixed(1)} > 70 -> ATM CE`;
      } else if (b.rsi4 < 30) {
        triggered = true;
        direction = 'PE';
        entrySpot = b.close;
        riskEntrySpot = b.close;
        spotSl = b.high;
        logicReason = `5m BTST Alert after 3:20 PM (${b.time}): RSI(${cfg.rsiPeriod}) ${b.rsi4.toFixed(1)} < 30 -> ATM PE`;
      }
    }

    if (!triggered) continue;

    if (applyRegimeGate) {
      const reg = regimeLabels[i] ?? 'SIDEWAYS_NO_TRADE';
      if (direction === 'CE' && reg !== 'TRENDING_BULLISH') continue;
      if (direction === 'PE' && reg !== 'TRENDING_BEARISH') continue;
    }

    if (isBtstScanner) btstEnteredDays.add(dayKey);
    if (isRsiScanner) pendingRsiOptEntry = null;

    const effectiveOffset = isBtstScanner
      ? 0
      : isRsiScanner
        ? RSI_STRIKE_OFFSET
        : cfg.strikeOffset;
    const atm = calculateAtmStrike(entrySpot, cfg.strikeStep);
    const strike =
      rsiLockedStrike ??
      (direction === 'CE'
        ? atm + effectiveOffset * cfg.strikeStep
        : atm - effectiveOffset * cfg.strikeStep);
    const barDte =
      liveDayKey && dayKey === liveDayKey && liveExpiryDte !== null
        ? liveExpiryDte
        : estimateHistoricalBarDteDays(b.time, cfg.expiryWeekOffset);
    const liveStrikeQuote =
      liveDayKey && dayKey === liveDayKey ? liveOverrides?.liveChain?.[strike] : undefined;
    const liveStrikeLtp =
      direction === 'CE' ? liveStrikeQuote?.ceLtp ?? null : liveStrikeQuote?.peLtp ?? null;
    const estEntry =
      rsiLockedOptEntry ??
      (liveStrikeLtp && liveStrikeLtp > 0
        ? Number(
            Math.max(
              1,
              liveStrikeLtp +
                (direction === 'CE' ? entrySpot - latestSpotAll : latestSpotAll - entrySpot) *
                  cfg.optionDelta
            ).toFixed(2)
          )
        : estimateOptionPremium(entrySpot, strike, direction, barDte, cfg.impliedVolatility));

    let optSl: number;
    let optTgt: number;
    let optRiskPts: number;

    if (scannerName === 'EMA+ST') {
      const lvls = calculateOptionLevels(estEntry, cfg.stopLossPoints, cfg.targetPoints);
      optSl = lvls.optionSlValue;
      optTgt = lvls.optionTargetValue;
      optRiskPts = Math.max(1, estEntry - optSl);
    } else {
      const rsk =
        scannerName === 'Keltner (50,1)'
          ? calculateKeltnerOptionRisk({
              optionEntry: estEntry,
              entrySpot: riskEntrySpot,
              kcMiddleSpot: spotSl,
              optionType: direction,
              optionDelta: cfg.optionDelta,
            })
          : calculateRsiWmaOptionRisk({
              optionEntry: estEntry,
              entrySpot: riskEntrySpot,
              candleSlSpot: spotSl,
              optionType: direction,
              optionDelta: cfg.optionDelta,
              mode: isBtstScanner ? 'btst' : 'rsi_wma',
            });
      optSl = rsk.optionSlValue;
      optTgt = rsk.optionTargetValue;
      optRiskPts = rsk.optionRiskPts;
    }

    tradeNo += 1;
    openPositions.push({
      tradeNo,
      entryTime: b.time,
      dayKey,
      direction,
      atmStrike: strike,
      fyersSymbol: `NIFTY ${strike} ${direction}`,
      quantity: qty,
      entrySpot,
      optionEntry: estEntry,
      optionInitialSl: optSl,
      optionTsl: optSl,
      optionTarget: optTgt,
      highSinceEntry: estEntry,
      target120Alerted: false,
      capitalRequired: Number((estEntry * qty).toFixed(2)),
      optRiskPts,
      logicReason,
    });
  }

  // Compute P&L, Win Rate, Drawdown, Profit Factor, Expectancy & Monthly Breakdown
  let cumPts = 0;
  let cumInr = 0;
  let peakPts = 0;
  let peakInr = 0;
  let maxDdPts = 0;
  let maxDdInr = 0;

  const fullCurve: Array<{ label: string; equityInr: number; points: number; drawdownInr: number }> = [
    { label: 'Start', equityInr: 0, points: 0, drawdownInr: 0 },
  ];

  const monthMap = new Map<
    string,
    { trades: number; wins: number; losses: number; netPts: number; netInr: number; cumInr: number; peakInr: number; maxDdInr: number }
  >();
  const monthOrder: string[] = [];

  for (const t of trades) {
    cumPts = Number((cumPts + t.pnlPoints).toFixed(2));
    cumInr = Number((cumInr + t.pnlInr).toFixed(2));
    peakPts = Math.max(peakPts, cumPts);
    peakInr = Math.max(peakInr, cumInr);
    const ddPts = Number((peakPts - cumPts).toFixed(2));
    const ddInr = Number((peakInr - cumInr).toFixed(2));
    maxDdPts = Math.max(maxDdPts, ddPts);
    maxDdInr = Math.max(maxDdInr, ddInr);

    fullCurve.push({
      label: t.entryTime.split(' ').slice(0, 2).join(' '),
      equityInr: cumInr,
      points: cumPts,
      drawdownInr: ddInr,
    });

    const mKey = extractMonthLabel(t.entryTime);
    let ms = monthMap.get(mKey);
    if (!ms) {
      ms = { trades: 0, wins: 0, losses: 0, netPts: 0, netInr: 0, cumInr: 0, peakInr: 0, maxDdInr: 0 };
      monthMap.set(mKey, ms);
      monthOrder.push(mKey);
    }
    ms.trades += 1;
    if (t.pnlPoints > 0) ms.wins += 1;
    else ms.losses += 1;
    ms.netPts = Number((ms.netPts + t.pnlPoints).toFixed(2));
    ms.netInr = Number((ms.netInr + t.pnlInr).toFixed(2));
    ms.cumInr = Number((ms.cumInr + t.pnlInr).toFixed(2));
    ms.peakInr = Math.max(ms.peakInr, ms.cumInr);
    ms.maxDdInr = Math.max(ms.maxDdInr, Number((ms.peakInr - ms.cumInr).toFixed(2)));
  }

  // Downsample curve cleanly to <= 90 points for fast SVG rendering
  const equityCurve =
    fullCurve.length <= 90
      ? fullCurve
      : fullCurve.filter(
          (_, idx) =>
            idx === 0 ||
            idx === fullCurve.length - 1 ||
            idx % Math.ceil(fullCurve.length / 90) === 0
        );

  const winsArr = trades.filter((t) => t.pnlPoints > 0);
  const lossArr = trades.filter((t) => t.pnlPoints <= 0);
  const wins = winsArr.length;
  const losses = lossArr.length;
  const ceList = trades.filter((t) => t.direction === 'CE');
  const peList = trades.filter((t) => t.direction === 'PE');
  const ceWins = ceList.filter((t) => t.pnlPoints > 0).length;
  const peWins = peList.filter((t) => t.pnlPoints > 0).length;

  const grossProfitInr = Number(
    winsArr.reduce((s, t) => s + Math.max(0, t.pnlInr), 0).toFixed(2)
  );
  const grossLossInr = Number(
    Math.abs(lossArr.reduce((s, t) => s + Math.min(0, t.pnlInr), 0)).toFixed(2)
  );
  const profitFactor =
    grossLossInr > 0
      ? Number((grossProfitInr / grossLossInr).toFixed(2))
      : grossProfitInr > 0
        ? 9.99
        : 0;

  const avgWinInr =
    wins > 0 ? Number((grossProfitInr / wins).toFixed(0)) : 0;
  const avgLossInr =
    losses > 0 ? Number((grossLossInr / losses).toFixed(0)) : 0;
  const expectancyInr =
    trades.length > 0 ? Number((cumInr / trades.length).toFixed(0)) : 0;
  const avgRr =
    avgLossInr > 0 ? Number((avgWinInr / avgLossInr).toFixed(2)) : avgWinInr > 0 ? 2 : 0;

  const avgCapitalRequired =
    trades.length > 0
      ? Number(
          (
            trades.reduce((s, t) => s + t.capitalRequired, 0) / trades.length
          ).toFixed(0)
        )
      : Number((cfg.estimatedAtmPremium * qty).toFixed(0));

  const roiPercent =
    avgCapitalRequired > 0
      ? Number(((cumInr / avgCapitalRequired) * 100).toFixed(1))
      : 0;
  const maxDrawdownPct =
    avgCapitalRequired > 0
      ? Number(((maxDdInr / avgCapitalRequired) * 100).toFixed(1))
      : 0;

  const bestTradeInr =
    trades.length > 0 ? Math.max(...trades.map((t) => t.pnlInr)) : 0;
  const worstTradeInr =
    trades.length > 0 ? Math.min(...trades.map((t) => t.pnlInr)) : 0;

  const monthlyBreakdown: MonthlyBacktestStat[] = monthOrder.map((m) => {
    const ms = monthMap.get(m)!;
    return {
      month: m,
      trades: ms.trades,
      wins: ms.wins,
      losses: ms.losses,
      winRate: ms.trades > 0 ? Number(((ms.wins / ms.trades) * 100).toFixed(1)) : 0,
      netPoints: ms.netPts,
      netInr: ms.netInr,
      maxDrawdownInr: ms.maxDdInr,
    };
  });

  return {
    scannerName,
    barsTested: Math.max(0, allBars.length - warmup),
    totalTrades: trades.length,
    wins,
    losses,
    winRate: trades.length > 0 ? Number(((wins / trades.length) * 100).toFixed(1)) : 0,
    ceTrades: ceList.length,
    peTrades: peList.length,
    ceWinRate: ceList.length > 0 ? Number(((ceWins / ceList.length) * 100).toFixed(1)) : 0,
    peWinRate: peList.length > 0 ? Number(((peWins / peList.length) * 100).toFixed(1)) : 0,
    netPoints: cumPts,
    netInr: cumInr,
    grossProfitInr,
    grossLossInr,
    profitFactor,
    maxDrawdownPoints: maxDdPts,
    maxDrawdownInr: maxDdInr,
    maxDrawdownPct,
    avgWinInr,
    avgLossInr,
    expectancyInr,
    avgRr,
    avgCapitalRequired,
    roiPercent,
    bestTradeInr,
    worstTradeInr,
    monthlyBreakdown,
    equityCurve,
    trades,
  };
}

export function runMultiScannerSixMonthBacktest(
  candles: Candle[],
  cfg: StrategyConfig,
  applyRegimeGate = true,
  btstCandles5m?: Candle[],
  rsiCandles60m?: Candle[],
  liveOverrides?: BacktestLiveOverrides
): MultiScannerBacktestSummary {
  const allBars = computeBars(candles, cfg);
  const regimeLabels = precomputeSpotRegimeLabels(allBars);
  const uniqueDays = new Set(allBars.map((b) => splitBarTime(b.time).dayKey).filter(Boolean));

  const hasDedicated5m = Array.isArray(btstCandles5m) && btstCandles5m.length >= 100;
  const btstBars = hasDedicated5m ? computeBars(btstCandles5m, cfg) : allBars;
  const btstRegimes = hasDedicated5m
    ? precomputeSpotRegimeLabels(btstBars)
    : regimeLabels;

  const hasDedicated60m = Array.isArray(rsiCandles60m) && rsiCandles60m.length >= 80;
  const rsiBars = hasDedicated60m ? computeBars(rsiCandles60m, cfg) : allBars;
  // Align RSI(4)/WMA(21) 1h bars to the 15m spot regime (matching the live screener MarketRegimeBanner)
  const rsiRegimes = hasDedicated60m
    ? rsiBars.map((rb) => {
        const exactIdx = allBars.findIndex((ab) => ab.time === rb.time);
        if (exactIdx >= 0) return regimeLabels[exactIdx] ?? 'SIDEWAYS_NO_TRADE';
        const rDay = splitBarTime(rb.time).dayKey;
        const rHhmm = splitBarTime(rb.time).hhmm;
        let matchIdx = -1;
        for (let k = 0; k < allBars.length; k++) {
          const p = splitBarTime(allBars[k].time);
          if (p.dayKey === rDay && p.hhmm <= rHhmm) matchIdx = k;
        }
        return matchIdx >= 0
          ? regimeLabels[matchIdx] ?? 'SIDEWAYS_NO_TRADE'
          : 'SIDEWAYS_NO_TRADE';
      })
    : regimeLabels;

  const fromDate = allBars[0]?.time.split(' ').slice(0, 3).join(' ') ?? '';
  const toDate = allBars[allBars.length - 1]?.time.split(' ').slice(0, 3).join(' ') ?? '';

  const rsiOverrides: BacktestLiveOverrides | undefined = liveOverrides
    ? (() => {
        if (!hasDedicated60m || !liveOverrides.realOptionCandlesBySymbol) {
          return liveOverrides;
        }
        const hourlyMap: Record<string, Candle[]> = {};
        for (const [sym, rows] of Object.entries(liveOverrides.realOptionCandlesBySymbol)) {
          if (Array.isArray(rows) && rows.length > 0) {
            hourlyMap[sym] = aggregateCandlesTo1h(rows);
          }
        }
        return { ...liveOverrides, realOptionCandlesBySymbol: hourlyMap };
      })()
    : undefined;

  const btstOverrides: BacktestLiveOverrides | undefined = liveOverrides
    ? { ...liveOverrides, realOptionCandlesBySymbol: undefined }
    : undefined;

  return {
    fromDate,
    toDate,
    totalBars: allBars.length,
    tradingDays: uniqueDays.size,
    applyRegimeGate,
    reports: {
      'EMA+ST': runSingleScannerSixMonth(
        'EMA+ST',
        allBars,
        cfg,
        regimeLabels,
        applyRegimeGate,
        liveOverrides
      ),
      'Keltner (50,1)': runSingleScannerSixMonth(
        'Keltner (50,1)',
        allBars,
        cfg,
        regimeLabels,
        applyRegimeGate,
        liveOverrides
      ),
      'RSI(4)/WMA(21)': runSingleScannerSixMonth(
        'RSI(4)/WMA(21)',
        rsiBars,
        cfg,
        rsiRegimes,
        applyRegimeGate,
        rsiOverrides
      ),
      'BTST (3:15 PM)': runSingleScannerSixMonth(
        'BTST (3:15 PM)',
        btstBars,
        cfg,
        btstRegimes,
        false,
        btstOverrides
      ),
    },
  };
}

export function calcCapitalPct(
  deltaValue: number,
  baseCapitalOrEntry: number
): number {
  if (
    !Number.isFinite(deltaValue) ||
    !Number.isFinite(baseCapitalOrEntry) ||
    baseCapitalOrEntry <= 0
  ) {
    return 0;
  }
  return Number(((deltaValue / baseCapitalOrEntry) * 100).toFixed(1));
}

export function formatSignedPct(pct: number): string {
  const safe = Number.isFinite(pct) ? pct : 0;
  return `${safe >= 0 ? '+' : ''}${safe.toFixed(1)}%`;
}
