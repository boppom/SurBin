export type ExecutionMode = 'ALERT' | 'FYERS';
export type OptionDirection = 'CE' | 'PE' | 'HOLD';
export type MarketRegime =
  | 'LIVE_60'
  | 'TWO_WAY_SWING'
  | 'SCREENSHOT_TREND'
  | 'BEAR_REVERSAL';

export interface StrategyConfig {
  emaFast: number;
  emaMid: number;
  emaSlow: number;
  hullLength: number;
  hullMult: number;
  hullMtfMinutes: number;
  stFastPeriod: number;
  stFastMult: number;
  stSlowPeriod: number;
  stSlowMult: number;
  renkoAtrPeriod: number;
  renkoAtrMult: number;
  renkoLookback: number;
  smcSwingLength: number;
  smcInternalLength: number;
  volumeSmaPeriod: number;
  kcPeriod: number;
  kcMult: number;
  kcVolumeMult: number;
  rsiPeriod: number;
  rsiWmaPeriod: number;
  requireDualSupertrend: boolean;
  requireEma71Filter: boolean;
  checkFromDayFirstCandle: boolean;
  strikeStep: number;
  strikeOffset: number;
  expiryWeekOffset: number;
  impliedVolatility: number;
  lotSize: number;
  lots: number;
  estimatedAtmPremium: number;
  stopLossPoints: number;
  targetPoints: number;
  trailingSlPoints: number;
  breakevenTriggerPoints: number;
  trailStepPoints: number;
  targetLockPoints: number;
  optionDelta: number;
  maxTradesPerDay: number;
  entryStartHhmm: string;
  entryEndHhmm: string;
  eodReminderHhmm: string;
  executionMode: ExecutionMode;
  enableTelegram: boolean;
  enableWebhook: boolean;
  webhookUrl: string;
}

export interface Candle {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  ts?: number;
  isClosed?: boolean;
}

export interface ComputedBar extends Candle {
  isClosed: boolean;
  isDayFirstCandle: boolean;
  ema9: number;
  ema14: number;
  ema21: number;
  ema71: number;
  hull: number;
  hullBull: boolean;
  stFast: number;
  stFastDir: 1 | -1;
  stSlow: number;
  stSlowDir: 1 | -1;
  renkoDir: 1 | -1;
  smcBias: 1 | -1 | 0;
  smcEvent: string;
  volSma: number;
  kcUpper: number;
  kcMiddle: number;
  kcLower: number;
  kcAtr: number;
  kcGoodVolume: boolean;
  kcBullSetup: boolean;
  kcBearSetup: boolean;
  kcBullTrigger: boolean;
  kcBearTrigger: boolean;
  kcSetupHigh: number | null;
  kcSetupLow: number | null;
  kcReason: string;
  rsi4: number;
  rsiWma21: number;
  rsiCrossUp: boolean;
  rsiCrossDown: boolean;
  rsiBullTrigger: boolean;
  rsiBearTrigger: boolean;
  rsiSetupHigh: number | null;
  rsiSetupLow: number | null;
  rsiSlLevel: number | null;
  rsiSetupTime?: string | null;
  rsiReason: string;
  vwap?: number;
  emaBull: boolean;
  emaBear: boolean;
  emaCrossUp: boolean;
  emaCrossDown: boolean;
  stGreen: boolean;
  stRed: boolean;
  bullAligned: boolean;
  bearAligned: boolean;
  bullTrigger: boolean;
  bearTrigger: boolean;
  triggerReason: string;
  bullScore: number;
  bearScore: number;
  direction: OptionDirection;
}

export interface KeltnerScanResult {
  dayPrefix: string;
  dayBars: ComputedBar[];
  status: 'TRIGGERED' | 'ARMED' | 'WAIT';
  direction: 'CE' | 'PE';
  signalTime: string;
  entrySpot: number;
  setupTriggerLevel: number | null;
  spotSl: number;
  spotRisk: number;
  spotTarget: number;
  reason: string;
  latestBar: ComputedBar;
}

export interface RsiWmaScanResult {
  dayPrefix: string;
  dayBars: ComputedBar[];
  status: 'TRIGGERED' | 'ARMED' | 'WAIT';
  direction: 'CE' | 'PE';
  signalTime: string;
  setupTime: string;
  entrySpot: number;
  setupTriggerLevel: number | null;
  spotSl: number;
  spotRisk: number;
  spotTarget: number;
  reason: string;
  latestBar: ComputedBar;
}

export interface BtstScanResult {
  dayPrefix: string;
  dayBars: ComputedBar[];
  status: 'TRIGGERED' | 'ARMED' | 'WAIT';
  direction: 'CE' | 'PE';
  inBtstWindow: boolean;
  windowLabel: string;
  signalTime: string;
  setupTime: string;
  entrySpot: number;
  setupTriggerLevel: number | null;
  spotSl: number;
  spotRisk: number;
  spotTarget: number;
  strikeOffset: number;
  reason: string;
  latestBar: ComputedBar;
}

export interface NseMarketStatus {
  isOpen: boolean;
  isPreOpen: boolean;
  isWeekend: boolean;
  statusLabel: string;
  detailText: string;
  istTimeLabel: string;
}

export interface IndicatorCheck {
  label: string;
  bullish: boolean;
  bearish: boolean;
  valueText: string;
}

export interface OptionBar {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  ema9: number;
  ema14: number;
  vwap?: number;
  rsi4: number;
  rsiWma21: number;
  optRsiCrossUp: boolean;
  optRsiCrossDown: boolean;
  optRsiBullTrigger: boolean;
  optRsiSetupHigh: number | null;
  optRsiSlLevel: number | null;
  spotRsiBullTrigger: boolean;
  spotRsiBearTrigger: boolean;
  spotRsiCrossUp: boolean;
  spotRsiCrossDown: boolean;
  kcBullTrigger: boolean;
  kcBearTrigger: boolean;
  bullTrigger: boolean;
  bearTrigger: boolean;
  isDayFirstCandle: boolean;
}

export interface AlertOrder {
  orderId: string;
  scannerName?: 'EMA+ST' | 'Keltner (50,1)' | 'RSI(4)/WMA(21)' | 'BTST (3:15 PM)';
  timestamp: string;
  armedTime?: string;
  exitTime?: string;
  mode: ExecutionMode;
  action: 'BUY' | 'EXIT';
  symbol: string;
  displayName: string;
  strike: number;
  optionType: 'CE' | 'PE';
  quantity: number;
  estPremium: number;
  currentOptionPrice?: number;
  optionSlValue: number;
  trailingSlOption: number;
  highSinceEntry: number;
  optionTargetValue: number;
  capitalRequired: number;
  spotPrice: number;
  currentSpot?: number;
  exitSpot?: number;
  exitOptionPrice?: number;
  stopLossSpot: number;
  trailingSlSpot: number;
  targetSpot: number;
  spotMovedPts?: number;
  riskInr?: number;
  rewardTargetInr?: number;
  pnlPoints: number;
  pnlInr: number;
  status: string;
  logicReason: string;
}

export interface TodayTradeEntry {
  tradeNo: number;
  scannerName: 'EMA+ST' | 'Keltner (50,1)' | 'RSI(4)/WMA(21)' | 'BTST (3:15 PM)';
  armedTime: string;
  entryTime: string;
  exitTime: string;
  isOpen: boolean;
  direction: 'CE' | 'PE';
  strike: number;
  displayName: string;
  fyersSymbol: string;
  quantity: number;
  entrySpot: number;
  currentSpot: number;
  spotMovedPts: number;
  optionEntry: number;
  optionCurrent: number;
  optionMovedPts: number;
  peakOptionPts: number;
  capitalRequired: number;
  optionSlValue: number;
  optionTslValue: number;
  optionTargetValue: number;
  spotSl: number;
  spotTarget: number;
  riskInr: number;
  rewardTargetInr: number;
  rrAchieved: number;
  pnlPoints: number;
  pnlInr: number;
  status: string;
  reason: string;
}

export interface BacktestTrade {
  tradeNo: number;
  entryTime: string;
  exitTime: string;
  direction: 'CE' | 'PE';
  atmStrike: number;
  fyersSymbol: string;
  quantity: number;
  estPremium: number;
  optionInitialSl: number;
  optionTrailingSlExit: number;
  optionTargetPrice: number;
  optionExitPrice: number;
  highSinceEntry: number;
  capitalRequired: number;
  entrySpot: number;
  exitSpot: number;
  exitReason: string;
  logicReason: string;
  pnlPoints: number;
  pnlInr: number;
}

export interface BacktestSummary {
  barsTested: number;
  totalTrades: number;
  wins: number;
  losses: number;
  winRate: number;
  netPoints: number;
  netInr: number;
  maxDrawdownPoints: number;
  avgCapitalRequired: number;
  roiPercent: number;
  trades: BacktestTrade[];
  equityCurve: Array<{ label: string; equityInr: number; points: number }>;
}

export interface PythonFileItem {
  filename: string;
  title: string;
  description: string;
  content: string;
}

export type SpotRegimeLabel =
  | 'TRENDING_BULLISH'
  | 'TRENDING_BEARISH'
  | 'SIDEWAYS_NO_TRADE';

export interface SpotRegimeAssessment {
  candleTime: string;
  close: number;
  regime: SpotRegimeLabel;
  tradable: boolean;
  reasonSummary: string;
  sidewaysScore: number;
  bullishScore: number;
  bearishScore: number;
  adx: number;
  dmp: number;
  dmn: number;
  adxRising: boolean;
  adxSlopingDown: boolean;
  orbHigh: number | null;
  orbLow: number | null;
  orbStatus: string;
  ema9: number;
  ema21: number;
  emaSpreadPct: number;
  emaCrossCount: number;
  pivot: number | null;
  bc: number | null;
  tc: number | null;
  cprWidthPct: number | null;
  pdh: number | null;
  pdl: number | null;
  insidePrevDayRange: boolean | null;
  atr14: number;
  atrSma20: number;
  atrExpanding: boolean;
}

export type ScannerBacktestName =
  | 'EMA+ST'
  | 'Keltner (50,1)'
  | 'RSI(4)/WMA(21)'
  | 'BTST (3:15 PM)';

export interface MonthlyBacktestStat {
  month: string;
  trades: number;
  wins: number;
  losses: number;
  winRate: number;
  netPoints: number;
  netInr: number;
  maxDrawdownInr: number;
}

export interface ScannerSixMonthReport {
  scannerName: ScannerBacktestName;
  barsTested: number;
  totalTrades: number;
  wins: number;
  losses: number;
  winRate: number;
  ceTrades: number;
  peTrades: number;
  ceWinRate: number;
  peWinRate: number;
  netPoints: number;
  netInr: number;
  grossProfitInr: number;
  grossLossInr: number;
  profitFactor: number;
  maxDrawdownPoints: number;
  maxDrawdownInr: number;
  maxDrawdownPct: number;
  avgWinInr: number;
  avgLossInr: number;
  expectancyInr: number;
  avgRr: number;
  avgCapitalRequired: number;
  roiPercent: number;
  bestTradeInr: number;
  worstTradeInr: number;
  monthlyBreakdown: MonthlyBacktestStat[];
  equityCurve: Array<{ label: string; equityInr: number; points: number; drawdownInr: number }>;
  trades: BacktestTrade[];
}

export interface MultiScannerBacktestSummary {
  fromDate: string;
  toDate: string;
  totalBars: number;
  tradingDays: number;
  applyRegimeGate: boolean;
  reports: Record<ScannerBacktestName, ScannerSixMonthReport>;
}

export interface TrendTransitionEvent {
  id: string;
  candleTime: string;
  spotClose: number;
  fromRegime: SpotRegimeLabel;
  toRegime: SpotRegimeLabel;
  transitionLabel: string;
  reasonSummary: string;
}

export type AlertSourceTag =
  | 'TREND'
  | 'DIVERSION'
  | 'EMA+ST'
  | 'Keltner (50,1)'
  | 'RSI(4)/WMA(21)'
  | 'BTST (3:15 PM)';

export interface AlertFeedItem {
  id: string;
  source: AlertSourceTag;
  kind: 'trend_bull' | 'trend_bear' | 'trend_sideways' | 'armed' | 'entry' | 'diversion';
  direction: 'CE' | 'PE' | 'SIDEWAYS';
  timestamp: string;
  title: string;
  detail: string;
  strikeLabel?: string;
  tabTarget?: 'screener' | 'keltner' | 'rsi_wma' | 'btst';
}

export type IndexColorState = 'GREEN' | 'RED' | 'FLAT';

export type DiversionState =
  | 'NIFTY_GREEN_BNF_RED'
  | 'NIFTY_RED_BNF_GREEN'
  | 'BOTH_GREEN'
  | 'BOTH_RED'
  | 'FLAT';

export interface IndexTickPoint {
  ts: number;
  dayKey: string;
  hhmm: string;
  niftySpot: number;
  niftyChange: number;
  niftyChangePct: number;
  niftyColor: IndexColorState;
  bankNiftySpot: number;
  bankNiftyChange: number;
  bankNiftyChangePct: number;
  bankNiftyColor: IndexColorState;
  diversionState: DiversionState;
  isDivergent: boolean;
}

export interface DiversionSegment {
  fromTime: string;
  toTime: string;
  state: DiversionState;
  isDivergent: boolean;
  tickCount: number;
  startNifty: number;
  startNiftyPct: number;
  startBankNifty: number;
  startBankNiftyPct: number;
  endNifty: number;
  endNiftyPct: number;
  endBankNifty: number;
  endBankNiftyPct: number;
}

export interface IndexDiversionDaySummary {
  dayKey: string;
  label: string;
  isToday: boolean;
  niftyPrevClose: number;
  bankNiftyPrevClose: number;
  niftyCloseOrLive: number;
  bankNiftyCloseOrLive: number;
  niftyChange: number;
  niftyChangePct: number;
  bankNiftyChange: number;
  bankNiftyChangePct: number;
  niftyColor: IndexColorState;
  bankNiftyColor: IndexColorState;
  totalTicks: number;
  diversionTicks: number;
  niftyGreenBnfRedTicks: number;
  niftyRedBnfGreenTicks: number;
  hadDiversion: boolean;
  closedInDiversion: boolean;
  currentOrCloseState: DiversionState;
  segments: DiversionSegment[];
  ticks: IndexTickPoint[];
}

export interface IndexDivergencePayload {
  ok: boolean;
  source: string;
  lastUpdatedIst: string;
  latestTick: IndexTickPoint | null;
  days: IndexDiversionDaySummary[];
}

export type BreadthSentiment = 'BULLISH' | 'BEARISH' | 'MIXED';

export interface BreadthIndexEntry {
  key: string;
  label: string;
  indexName: string;
  last: number;
  percentChange: number;
  advances: number;
  declines: number;
  unchanged: number;
  total: number;
  adRatio: number | null;
  advancePct: number;
  declinePct: number;
  sentiment: BreadthSentiment;
}

export interface AdvanceDeclinePayload {
  ok: boolean;
  source: string;
  exchangeTimestamp: string;
  lastUpdatedIst: string;
  indices: BreadthIndexEntry[];
  sectors: BreadthIndexEntry[];
}
