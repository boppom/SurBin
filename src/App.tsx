import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  BellRing,
  BookOpen,
  Check,
  Clock,
  Code2,
  Copy,
  Download,
  Image as ImageIcon,
  Layers,
  Menu,
  Moon,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  TrendingUp,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

import niftySignalEnginePy from '../python_bot/nifty_signal_engine.py?raw';
import keltnerScannerPy from '../python_bot/keltner_scanner.py?raw';
import rsiWmaScannerPy from '../python_bot/rsi_wma_scanner.py?raw';
import dataFeedPy from '../python_bot/data_feed.py?raw';
import indicatorsPy from '../python_bot/indicators.py?raw';
import marketRegimeClassifierPy from '../python_bot/market_regime_classifier.py?raw';
import tslManagerPy from '../python_bot/tsl_manager.py?raw';
import alertsLoggerPy from '../python_bot/alerts_logger.py?raw';
import backtestPy from '../python_bot/backtest.py?raw';
import requirementsTxt from '../python_bot/requirements.txt?raw';
import readmeMd from '../python_bot/README.md?raw';

import { AdvanceDeclineCard } from './components/AdvanceDeclineCard';
import { BacktestView } from './components/BacktestView';
import { BtstScannerView } from './components/BtstScannerView';
import { CandlestickChart } from './components/CandlestickChart';
import { ChartMappingView } from './components/ChartMappingView';
import { CodeViewer } from './components/CodeViewer';
import { CopyStrikeButton } from './components/CopyStrikeButton';
import { IndexDivergenceCard } from './components/IndexDivergenceCard';
import { KeltnerScannerView } from './components/KeltnerScannerView';
import { MarketRegimeBanner } from './components/MarketRegimeBanner';
import { OptionStrikeChart } from './components/OptionStrikeChart';
import { RsiWmaScannerView } from './components/RsiWmaScannerView';
import { StrategyConfigPanel } from './components/StrategyConfigPanel';
import { TodayTradesPnLCard } from './components/TodayTradesPnLCard';
import { FyersConnectionCard, FyersSessionStatus } from './components/FyersConnectionCard';
import {
  AdvanceDeclinePayload,
  AlertFeedItem,
  AlertOrder,
  AlertSourceTag,
  Candle,
  IndexDivergencePayload,
  PythonFileItem,
  ScannerBacktestName,
  SpotRegimeLabel,
  StrategyConfig,
  TodayTradeEntry,
} from './types/screener';
import { generateConfigPy } from './utils/configGenerator';
import {
  aggregateCandlesTo1h,
  buildTodayTradesForScanner,
  calcCapitalPct,
  calculateKeltnerOptionRisk,
  calculateOptionLevels,
  calculateRsiWmaOptionRisk,
  checkTrendAlignment,
  classifySpotMarketRegime,
  computeBars,
  computeOptionBars,
  DEFAULT_CONFIG,
  detectTodayTrendTransitions,
  evaluateOptionRiskTs,
  formatFyersOptionSymbol,
  formatRegimeShortLabel,
  formatSignedPct,
  generateNiftyDataset,
  generateOneYearFallbackCandles,
  getNseMarketStatus,
  getRealtimeEmaVerdict,
  RSI_STRIKE_OFFSET,
  runMultiScannerSixMonthBacktest,
  scanBtstScanner,
  scanDayFromFirstCandle,
  scanKeltnerScanner,
  scanRsiWmaScanner,
} from './utils/screenerEngine';
import { createZipBlob } from './utils/zipBuilder';

type NavTab =
  | 'screener'
  | 'keltner'
  | 'rsi_wma'
  | 'btst'
  | 'backtest'
  | 'journal'
  | 'code'
  | 'config'
  | 'mapping';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'screener', label: 'EMA + ST Screener', icon: Activity },
  { id: 'keltner', label: 'Keltner (50,1) Scanner', icon: Layers },
  { id: 'rsi_wma', label: 'RSI(4) + WMA(21) (1h)', icon: TrendingUp },
  { id: 'btst', label: 'BTST (3:20 PM · 5m)', icon: Clock },
  { id: 'backtest', label: '1-Year Backtest', icon: BarChart3 },
  { id: 'journal', label: 'Trade Journal', icon: BookOpen },
  { id: 'code', label: 'Python Codebase', icon: Code2 },
  { id: 'config', label: 'Strategy & Alerts', icon: SlidersHorizontal },
  { id: 'mapping', label: 'Chart Mapping', icon: ImageIcon },
];

let sharedAudioCtx: AudioContext | null = null;

function getSharedAudioContext(): AudioContext | null {
  try {
    if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
      return sharedAudioCtx;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    sharedAudioCtx = new AudioCtx();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export type AlertSoundChannel =
  | 'TREND_BULLISH'
  | 'TREND_BEARISH'
  | 'TREND_SIDEWAYS'
  | 'DIVERGENCE'
  | 'EMA_ST'
  | 'KELTNER'
  | 'RSI_WMA'
  | 'BTST';

function speakAlertTag(spokenText?: string) {
  try {
    if (!spokenText || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const utter = new SpeechSynthesisUtterance(spokenText);
    utter.rate = 1.08;
    utter.pitch = 1.0;
    utter.volume = 1.0;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore speech synthesis errors
  }
}

function playAlertSound(
  channel: AlertSoundChannel,
  isBull: boolean,
  kind: 'alert' | 'entry' = 'alert',
  spokenText?: string
) {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-10, ctx.currentTime);
    compressor.knee.setValueAtTime(12, ctx.currentTime);
    compressor.ratio.setValueAtTime(6, ctx.currentTime);
    compressor.attack.setValueAtTime(0.003, ctx.currentTime);
    compressor.release.setValueAtTime(0.15, ctx.currentTime);
    compressor.connect(ctx.destination);

    const scheduleNote = (
      freq: number,
      startOffset: number,
      duration: number,
      peakGain: number,
      wave: OscillatorType,
      overtoneWave?: OscillatorType,
      overtoneFreqMult = 1,
      endFreq?: number
    ) => {
      const t0 = ctx.currentTime + startOffset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, t0);
      if (endFreq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t0 + duration);
      }

      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(peakGain, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);

      osc.connect(gain);
      gain.connect(compressor);
      osc.start(t0);
      osc.stop(t0 + duration + 0.02);

      if (overtoneWave) {
        const osc2 = ctx.createOscillator();
        const gain2 = ctx.createGain();
        osc2.type = overtoneWave;
        osc2.frequency.setValueAtTime(freq * overtoneFreqMult, t0);
        if (endFreq) {
          osc2.frequency.exponentialRampToValueAtTime(
            Math.max(40, endFreq * overtoneFreqMult),
            t0 + duration
          );
        }
        gain2.gain.setValueAtTime(0.001, t0);
        gain2.gain.linearRampToValueAtTime(peakGain * 0.45, t0 + 0.015);
        gain2.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
        osc2.connect(gain2);
        gain2.connect(compressor);
        osc2.start(t0);
        osc2.stop(t0 + duration + 0.02);
      }
    };

    if (channel === 'TREND_BULLISH') {
      // Bright ascending 4-note chord swell -> Trending Bullish
      [440, 554.37, 659.25, 880].forEach((f, idx) =>
        scheduleNote(f, idx * 0.1, idx === 3 ? 0.45 : 0.16, 0.56, 'sine', 'triangle', 2)
      );
    } else if (channel === 'TREND_BEARISH') {
      // Crisp descending 4-note cascade -> Trending Bearish
      [659.25, 523.25, 440, 329.63].forEach((f, idx) =>
        scheduleNote(f, idx * 0.1, idx === 3 ? 0.45 : 0.16, 0.56, 'triangle', 'sawtooth', 0.5)
      );
    } else if (channel === 'TREND_SIDEWAYS') {
      // Flat neutral warning pulse -> Sideways
      scheduleNote(466.16, 0.0, 0.14, 0.48, 'square', 'triangle', 1);
      scheduleNote(466.16, 0.19, 0.14, 0.48, 'square', 'triangle', 1);
      scheduleNote(440.0, 0.38, 0.28, 0.44, 'triangle');
    } else if (channel === 'EMA_ST') {
      // Harmonic Bell Dual-Chime (D5/A5/D6) -> EMA + SuperTrend Screener
      if (kind === 'entry') {
        const freqs = isBull ? [587.33, 880, 1174.66] : [880, 587.33, 440];
        scheduleNote(freqs[0], 0.0, 0.16, 0.56, 'triangle', 'sine', 2);
        scheduleNote(freqs[1], 0.13, 0.18, 0.6, 'triangle', 'sine', 2);
        scheduleNote(freqs[2], 0.27, 0.42, 0.68, 'triangle', 'sine', 2);
      } else {
        const freqs = isBull ? [783.99, 1046.5] : [659.25, 493.88];
        scheduleNote(freqs[0], 0.0, 0.15, 0.45, 'sine', 'triangle', 1);
        scheduleNote(freqs[1], 0.18, 0.22, 0.48, 'sine', 'triangle', 1);
      }
    } else if (channel === 'KELTNER') {
      // Staccato Sonar Radar Square Pips -> Keltner (50,1) Screener
      if (kind === 'entry') {
        const freqs = isBull
          ? [783.99, 987.77, 1174.66, 1567.98]
          : [987.77, 783.99, 587.33, 392.0];
        freqs.forEach((f, idx) =>
          scheduleNote(f, idx * 0.09, idx === 3 ? 0.26 : 0.08, 0.42, 'square', 'sine', 1)
        );
      } else {
        const f = isBull ? 1046.5 : 523.25;
        scheduleNote(f, 0.0, 0.09, 0.38, 'square');
        scheduleNote(f, 0.14, 0.09, 0.42, 'square');
      }
    } else if (channel === 'RSI_WMA') {
      // Bouncy Sawtooth Synth Sweep / Chirp -> RSI(4)/WMA(21) Screener
      if (kind === 'entry') {
        const freqs = isBull ? [523.25, 783.99, 1046.5] : [783.99, 523.25, 349.23];
        scheduleNote(freqs[0], 0.0, 0.13, 0.52, 'sawtooth', 'triangle', 1);
        scheduleNote(freqs[1], 0.12, 0.14, 0.56, 'sawtooth', 'triangle', 1);
        scheduleNote(freqs[2], 0.24, 0.36, 0.64, 'sawtooth', 'triangle', 2);
      } else {
        const startF = isBull ? 620 : 880;
        const endF = isBull ? 1040 : 480;
        scheduleNote(startF, 0.0, 0.14, 0.44, 'sawtooth', undefined, 1, endF);
        scheduleNote(startF, 0.19, 0.18, 0.48, 'sawtooth', undefined, 1, endF);
      }
    } else if (channel === 'BTST') {
      // Closing-Bell Urgent Triple Strike -> BTST (3:15 PM) Screener
      if (kind === 'entry') {
        const freqs = isBull
          ? [1318.51, 987.77, 1318.51, 1567.98]
          : [987.77, 659.25, 987.77, 523.25];
        freqs.forEach((f, idx) =>
          scheduleNote(f, idx * 0.11, idx === 3 ? 0.45 : 0.12, 0.56, 'triangle', 'sawtooth', 1)
        );
      } else {
        const freqs = isBull ? [1174.66, 1479.98] : [783.99, 587.33];
        scheduleNote(freqs[0], 0.0, 0.16, 0.5, 'triangle', 'sine', 2);
        scheduleNote(freqs[1], 0.18, 0.26, 0.54, 'triangle', 'sine', 2);
      }
    } else if (channel === 'DIVERGENCE') {
      // Alternating split-tone pulse -> NIFTY 50 vs BANK NIFTY Diversion Alert
      const pair = isBull ? [783.99, 523.25] : [523.25, 783.99];
      scheduleNote(pair[0], 0.0, 0.14, 0.52, 'square', 'triangle', 1);
      scheduleNote(pair[1], 0.16, 0.14, 0.52, 'square', 'triangle', 1);
      scheduleNote(pair[0], 0.32, 0.26, 0.58, 'triangle', 'sine', 2);
    }

    if (spokenText) {
      setTimeout(() => speakAlertTag(spokenText), 420);
    }
  } catch {
    // Ignore audio restrictions
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('screener');
  const [chartView, setChartView] = useState<'both' | 'option' | 'spot'>('both');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [config, setConfig] = useState<StrategyConfig>(DEFAULT_CONFIG);
  const [fyersStatus, setFyersStatus] = useState<FyersSessionStatus>({
    loading: true,
    connected: false,
    configured: false,
    proxyConfigured: false,
    proxyHost: null,
    appIdMasked: '',
    redirectUriConfigured: false,
    redirectUri: null,
    expiresAtIst: null,
    missingEnv: [],
    notice: null,
  });

  const refreshFyersStatus = async (
    noticeOverride?: { type: 'success' | 'error'; text: string } | null
  ) => {
    try {
      const res = await fetch('/api/fyers/status', { credentials: 'include' });
      const data = (await res.json()) as {
        ok?: boolean;
        connected?: boolean;
        configured?: boolean;
        proxyConfigured?: boolean;
        proxyHost?: string | null;
        appIdMasked?: string;
        redirectUriConfigured?: boolean;
        redirectUri?: string | null;
        expiresAtIst?: string | null;
        missingEnv?: string[];
      };
      setFyersStatus((prev) => ({
        loading: false,
        connected: Boolean(data.connected),
        configured: Boolean(data.configured),
        proxyConfigured: Boolean(data.proxyConfigured),
        proxyHost: data.proxyHost ?? null,
        appIdMasked: data.appIdMasked ?? '',
        redirectUriConfigured: Boolean(data.redirectUriConfigured),
        redirectUri: data.redirectUri ?? null,
        expiresAtIst: data.expiresAtIst ?? null,
        missingEnv: Array.isArray(data.missingEnv) ? data.missingEnv : [],
        notice: noticeOverride !== undefined ? noticeOverride : prev.notice,
      }));
    } catch {
      setFyersStatus((prev) => ({ ...prev, loading: false }));
    }
  };

  const handleLogoutFyers = async () => {
    try {
      await fetch('/api/fyers/logout', { method: 'POST', credentials: 'include' });
    } finally {
      await refreshFyersStatus({ type: 'success', text: 'Fyers session disconnected.' });
    }
  };

  useEffect(() => {
    let initialNotice: { type: 'success' | 'error'; text: string } | null = null;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const fyersFlag = params.get('fyers');
      const fyersMsg = params.get('fyers_msg');
      if (fyersFlag === 'connected') {
        initialNotice = {
          type: 'success',
          text: 'Fyers API v3 connected securely. Session expires daily at 6:30 AM IST.',
        };
        setActiveTab('rsi_wma');
      } else if (fyersFlag === 'error') {
        initialNotice = {
          type: 'error',
          text: fyersMsg || 'Fyers login failed. Please try again.',
        };
      }
      if (fyersFlag || fyersMsg) {
        params.delete('fyers');
        params.delete('fyers_msg');
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    }
    void refreshFyersStatus(initialNotice);

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const payload = event.data as { type?: string; success?: boolean; error?: string } | null;
      if (payload?.type !== 'FYERS_OAUTH_RESULT') return;
      if (payload.success) {
        void refreshFyersStatus({
          type: 'success',
          text: 'Fyers API v3 connected securely. Session expires daily at 6:30 AM IST.',
        });
      } else {
        void refreshFyersStatus({
          type: 'error',
          text: payload.error || 'Fyers login failed.',
        });
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  const [sixMonthCandles, setSixMonthCandles] = useState<Candle[]>(() =>
    generateOneYearFallbackCandles()
  );
  const [sixMonthMeta, setSixMonthMeta] = useState<{
    sourceLabel: string;
    real15mCount: number;
    expanded60mCount: number;
    loading: boolean;
    error: string | null;
  }>({
    sourceLabel: '1-Year Fallback Dataset',
    real15mCount: 0,
    expanded60mCount: 0,
    loading: false,
    error: null,
  });
  const [btstYearCandles5m, setBtstYearCandles5m] = useState<Candle[] | undefined>(
    undefined
  );
  const [btstYearMeta, setBtstYearMeta] = useState<{
    sourceLabel: string;
    barCount: number;
    tradingDays: number;
    fromDate: string;
    toDate: string;
    loading: boolean;
    error: string | null;
  }>({
    sourceLabel: 'BTST 5m 1Y Feed',
    barCount: 0,
    tradingDays: 0,
    fromDate: '',
    toDate: '',
    loading: false,
    error: null,
  });
  const [sixMonthHourlyCandles, setSixMonthHourlyCandles] = useState<Candle[] | undefined>(
    undefined
  );
  const [backtestScanner, setBacktestScanner] =
    useState<ScannerBacktestName>('RSI(4)/WMA(21)');
  const [backtestApplyRegimeGate, setBacktestApplyRegimeGate] = useState(true);
  const hasFetchedSixMonthRef = useRef(false);
  const [candles, setCandles] = useState<Candle[]>(() =>
    generateNiftyDataset('TWO_WAY_SWING')
  );
  const [candles5m, setCandles5m] = useState<Candle[]>(() =>
    generateNiftyDataset('TWO_WAY_SWING')
  );
  const [candles60m, setCandles60m] = useState<Candle[]>(() =>
    generateNiftyDataset('TWO_WAY_SWING')
  );
  const [nowTick, setNowTick] = useState<Date>(() => new Date());
  const marketStatus = useMemo(() => getNseMarketStatus(nowTick), [nowTick]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('nifty_screener_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [showSoundLab, setShowSoundLab] = useState(false);
  const [showAlertLog, setShowAlertLog] = useState(false);
  const [isLiveAutoScan, setIsLiveAutoScan] = useState(true);
  const [copiedType, setCopiedType] = useState<'strike' | 'symbol' | null>(null);

  interface LiveChainQuote {
    ceLtp: number | null;
    peLtp: number | null;
    ceSymbol: string | null;
    peSymbol: string | null;
  }

  const [liveChainByWeek, setLiveChainByWeek] = useState<
    Record<number, Record<number, LiveChainQuote>>
  >({});
  const [liveExpiryByWeek, setLiveExpiryByWeek] = useState<Record<number, string>>({});
  const [liveOptionCandlesBySymbol, setLiveOptionCandlesBySymbol] = useState<
    Record<string, Candle[]>
  >({});
  const [liveFeedActive, setLiveFeedActive] = useState(false);
  const [syncingLive, setSyncingLive] = useState(false);
  const [lastSyncedIst, setLastSyncedIst] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const lastEmaSignalKeyRef = useRef<string>('');
  const lastKcSignalKeyRef = useRef<string>('');
  const lastRsiSignalKeyRef = useRef<string>('');
  const lastBtstSignalKeyRef = useRef<string>('');
  const lastKcArmedKeyRef = useRef<string>('');
  const lastRsiArmedKeyRef = useRef<string>('');
  const lastBtstArmedKeyRef = useRef<string>('');
  const lastEmaBlockedKeyRef = useRef<string>('');
  const lastKcBlockedKeyRef = useRef<string>('');
  const lastRsiBlockedKeyRef = useRef<string>('');
  const lastTrendRegimeRef = useRef<SpotRegimeLabel | ''>('');
  const lastTrendTransitionIdRef = useRef<string>('');
  const lastDiversionKeyRef = useRef<string>('');
  const [indexDivergence, setIndexDivergence] = useState<IndexDivergencePayload | null>(null);
  const [divergenceLoading, setDivergenceLoading] = useState(false);
  const [divergenceError, setDivergenceError] = useState<string | null>(null);
  const [advanceDecline, setAdvanceDecline] = useState<AdvanceDeclinePayload | null>(null);
  const [adLoading, setAdLoading] = useState(false);
  const [adError, setAdError] = useState<string | null>(null);
  const [alertFeed, setAlertFeed] = useState<AlertFeedItem[]>([]);

  const [armedAlert, setArmedAlert] = useState<{
    scannerName: 'Keltner (50,1)' | 'RSI(4)/WMA(21)' | 'BTST (3:15 PM)';
    status?: 'ARMED' | 'TRIGGERED';
    rsiValue?: number;
    direction: 'CE' | 'PE';
    candleTime: string;
    triggerLevel: number;
    spotSl: number;
    strikeLabel: string;
    ltp: number;
    optionSl: number;
    optionTarget: number;
    capitalRequired: number;
    blockedReason?: string;
  } | null>(null);
  const [journalTab, setJournalTab] = useState<
    'RSI(4)/WMA(21)' | 'BTST (3:15 PM)' | 'Keltner (50,1)' | 'EMA+ST'
  >('RSI(4)/WMA(21)');

  const [regimeGateEnabled, setRegimeGateEnabled] = useState(true);
  const [liveAlert, setLiveAlert] = useState<AlertOrder | null>(null);
  const [journal, setJournal] = useState<AlertOrder[]>([]);

  useEffect(() => {
    const unlock = () => {
      const ctx = getSharedAudioContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume();
      }
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('nifty_screener_theme', theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    const id = setInterval(() => {
      setNowTick(new Date());
    }, 30000);
    return () => clearInterval(id);
  }, []);

  const computedBars = useMemo(() => computeBars(candles, config), [candles, config]);
  const computedBars5m = useMemo(() => computeBars(candles5m, config), [candles5m, config]);
  const computedBars60m = useMemo(() => computeBars(candles60m, config), [candles60m, config]);
  const latestBar = computedBars[computedBars.length - 1];
  const spotRegime = useMemo(() => classifySpotMarketRegime(computedBars), [computedBars]);
  const todayTrendTransitions = useMemo(
    () => detectTodayTrendTransitions(computedBars),
    [computedBars]
  );
  const todayScan = useMemo(
    () => scanDayFromFirstCandle(candles, config),
    [candles, config]
  );
  const emaVerdict = useMemo(() => getRealtimeEmaVerdict(todayScan), [todayScan]);
  const kcScan = useMemo(
    () => scanKeltnerScanner(computedBars, config),
    [computedBars, config]
  );
  const rsiScan = useMemo(
    () => scanRsiWmaScanner(computedBars60m, config),
    [computedBars60m, config]
  );
  const btstScan = useMemo(
    () => scanBtstScanner(computedBars5m, config),
    [computedBars5m, config]
  );

  const emaTodayTrades = useMemo(
    () =>
      buildTodayTradesForScanner({
        scannerName: 'EMA+ST',
        bars: computedBars,
        cfg: config,
        liveChain: liveChainByWeek[config.expiryWeekOffset],
        liveExpiryIso: liveExpiryByWeek[config.expiryWeekOffset],
        regimeGateEnabled,
      }),
    [computedBars, config, liveChainByWeek, liveExpiryByWeek, regimeGateEnabled]
  );

  const hourlyOptionCandlesBySymbol = useMemo(() => {
    const out: Record<string, Candle[]> = {};
    for (const [sym, rows] of Object.entries(liveOptionCandlesBySymbol)) {
      if (Array.isArray(rows) && rows.length > 0) {
        out[sym] = aggregateCandlesTo1h(rows);
      }
    }
    return out;
  }, [liveOptionCandlesBySymbol]);

  const multiBacktestSummary = useMemo(() => {
    const mergeLiveCandles = (history: Candle[] | undefined, live: Candle[]): Candle[] | undefined => {
      if (!history || history.length === 0) return history;
      if (!live || live.length === 0) return history;
      const byTime = new Map<string, Candle>();
      const order: string[] = [];
      for (const bar of history) {
        if (!byTime.has(bar.time)) order.push(bar.time);
        byTime.set(bar.time, bar);
      }
      for (const bar of live) {
        if (!byTime.has(bar.time)) order.push(bar.time);
        byTime.set(bar.time, {
          time: bar.time,
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
          volume: bar.volume,
          ts: bar.ts,
        });
      }
      const merged = order.map((k) => byTime.get(k)!);
      const hasTs = merged.every((c) => typeof c.ts === 'number' && Number.isFinite(c.ts));
      return hasTs ? merged.sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0)) : merged;
    };

    const merged15m = mergeLiveCandles(sixMonthCandles, computedBars) ?? sixMonthCandles;
    const merged60m = mergeLiveCandles(sixMonthHourlyCandles, computedBars60m);
    const merged5m = mergeLiveCandles(btstYearCandles5m, computedBars5m);
    const latestLiveTime =
      computedBars60m[computedBars60m.length - 1]?.time ??
      computedBars[computedBars.length - 1]?.time ??
      '';
    const timeParts = latestLiveTime.trim().split(/\s+/);
    const liveDayKey = timeParts.length > 1 ? timeParts.slice(0, -1).join(' ') : null;

    return runMultiScannerSixMonthBacktest(
      merged15m,
      config,
      backtestApplyRegimeGate,
      merged5m,
      merged60m,
      {
        liveChain: liveChainByWeek[config.expiryWeekOffset],
        liveExpiryIso: liveExpiryByWeek[config.expiryWeekOffset],
        realOptionCandlesBySymbol: liveOptionCandlesBySymbol,
        liveDayKey,
      }
    );
  }, [
    sixMonthCandles,
    sixMonthHourlyCandles,
    btstYearCandles5m,
    computedBars,
    computedBars60m,
    computedBars5m,
    config,
    backtestApplyRegimeGate,
    liveChainByWeek,
    liveExpiryByWeek,
    liveOptionCandlesBySymbol,
  ]);

  const fetchBtstYearBacktest = async () => {
    setBtstYearMeta((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const resp = await fetch('/api/btst-backtest');
      const data = (await resp.json()) as {
        ok: boolean;
        source?: string;
        barCount?: number;
        tradingDays?: number;
        fromDate?: string;
        toDate?: string;
        candles?: Candle[];
        error?: string;
      };
      if (!resp.ok || !data.ok || !data.candles || data.candles.length < 100) {
        throw new Error(
          typeof data.error === 'string'
            ? data.error
            : '1-year 5m BTST history feed unavailable'
        );
      }
      setBtstYearCandles5m(data.candles);
      setBtstYearMeta({
        sourceLabel: data.source ?? 'Real 5m NIFTY 1Y Feed',
        barCount: data.barCount ?? data.candles.length,
        tradingDays: data.tradingDays ?? 0,
        fromDate: data.fromDate ?? '',
        toDate: data.toDate ?? '',
        loading: false,
        error: null,
      });
    } catch (err) {
      setBtstYearMeta((prev) => ({
        ...prev,
        loading: false,
        error:
          err instanceof Error
            ? err.message
            : 'Unable to fetch 1-year 5m BTST history',
      }));
    }
  };

  const fetchSixMonthBacktest = async () => {
    setSixMonthMeta((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const resp = await fetch('/api/nifty-backtest');
      const data = (await resp.json()) as {
        ok: boolean;
        source?: string;
        real15mCount?: number;
        expanded60mCount?: number;
        candles?: Candle[];
        hourlyCandles?: Candle[];
        error?: string;
      };
      if (!resp.ok || !data.ok || !data.candles || data.candles.length < 100) {
        throw new Error(data.error ?? '1-year history feed unavailable');
      }
      setSixMonthCandles(data.candles);
      if (data.hourlyCandles && data.hourlyCandles.length >= 80) {
        setSixMonthHourlyCandles(data.hourlyCandles);
      }
      setSixMonthMeta({
        sourceLabel: 'Yahoo Finance Live Hybrid (60d 15m + 1Y 60m)',
        real15mCount: data.real15mCount ?? 0,
        expanded60mCount: data.expanded60mCount ?? 0,
        loading: false,
        error: null,
      });
    } catch (err) {
      setSixMonthMeta((prev) => ({
        ...prev,
        loading: false,
        error:
          err instanceof Error
            ? err.message
            : 'Unable to fetch 1-year NIFTY history',
      }));
    }
  };

  useEffect(() => {
    if (activeTab === 'backtest' && !hasFetchedSixMonthRef.current) {
      hasFetchedSixMonthRef.current = true;
      void fetchSixMonthBacktest();
      void fetchBtstYearBacktest();
    }
  }, [activeTab]);

  const activeSide: 'CE' | 'PE' =
    emaVerdict.status === 'BUY_CE'
      ? 'CE'
      : emaVerdict.status === 'BUY_PE'
        ? 'PE'
        : emaVerdict.direction;

  const signalSpot = latestBar.close;
  const signalAtm = Math.round(signalSpot / config.strikeStep) * config.strikeStep;
  const targetStrike =
    activeSide === 'CE'
      ? signalAtm + config.strikeOffset * config.strikeStep
      : signalAtm - config.strikeOffset * config.strikeStep;

  const currWkLiveQuote = liveChainByWeek[0]?.[targetStrike];
  const nextWkLiveQuote = liveChainByWeek[1]?.[targetStrike];
  const currWkLiveLtp =
    activeSide === 'CE' ? currWkLiveQuote?.ceLtp ?? null : currWkLiveQuote?.peLtp ?? null;
  const nextWkLiveLtp =
    activeSide === 'CE' ? nextWkLiveQuote?.ceLtp ?? null : nextWkLiveQuote?.peLtp ?? null;
  const liveMatchedLtp =
    config.expiryWeekOffset === 0 ? currWkLiveLtp : nextWkLiveLtp;

  const atmContract = useMemo(
    () =>
      formatFyersOptionSymbol(
        signalSpot,
        activeSide,
        config.strikeStep,
        config.strikeOffset,
        config.lotSize,
        config.lots,
        config.estimatedAtmPremium,
        liveMatchedLtp,
        config.expiryWeekOffset,
        config.impliedVolatility,
        liveExpiryByWeek[config.expiryWeekOffset]
      ),
    [
      signalSpot,
      activeSide,
      config.strikeStep,
      config.strikeOffset,
      config.lotSize,
      config.lots,
      config.estimatedAtmPremium,
      liveMatchedLtp,
      config.expiryWeekOffset,
      config.impliedVolatility,
      liveExpiryByWeek,
    ]
  );

  const nextWeekPreview = useMemo(
    () =>
      formatFyersOptionSymbol(
        signalSpot,
        activeSide,
        config.strikeStep,
        config.strikeOffset,
        config.lotSize,
        config.lots,
        config.estimatedAtmPremium,
        nextWkLiveLtp,
        1,
        config.impliedVolatility,
        liveExpiryByWeek[1]
      ),
    [
      signalSpot,
      activeSide,
      config.strikeStep,
      config.strikeOffset,
      config.lotSize,
      config.lots,
      config.estimatedAtmPremium,
      nextWkLiveLtp,
      config.impliedVolatility,
      liveExpiryByWeek,
    ]
  );

  const currentWeekPreview = useMemo(
    () =>
      formatFyersOptionSymbol(
        signalSpot,
        activeSide,
        config.strikeStep,
        config.strikeOffset,
        config.lotSize,
        config.lots,
        config.estimatedAtmPremium,
        currWkLiveLtp,
        0,
        config.impliedVolatility,
        liveExpiryByWeek[0]
      ),
    [
      signalSpot,
      activeSide,
      config.strikeStep,
      config.strikeOffset,
      config.lotSize,
      config.lots,
      config.estimatedAtmPremium,
      currWkLiveLtp,
      config.impliedVolatility,
      liveExpiryByWeek,
    ]
  );

  const optionLevels = useMemo(
    () =>
      calculateOptionLevels(
        atmContract.estimatedPremium,
        config.stopLossPoints,
        config.targetPoints
      ),
    [atmContract.estimatedPremium, config.stopLossPoints, config.targetPoints]
  );

  const optionBars = useMemo(
    () =>
      computeOptionBars(
        computedBars,
        atmContract.strike,
        activeSide,
        atmContract.expiryInfo.dteDays,
        liveMatchedLtp,
        config.optionDelta,
        config.impliedVolatility,
        config.rsiPeriod,
        config.rsiWmaPeriod
      ),
    [
      computedBars,
      atmContract.strike,
      activeSide,
      atmContract.expiryInfo.dteDays,
      liveMatchedLtp,
      config.optionDelta,
      config.impliedVolatility,
      config.rsiPeriod,
      config.rsiWmaPeriod,
    ]
  );

  const spotTradeLevels = useMemo(() => {
    const entrySpot =
      emaVerdict.status !== 'WAIT' && liveAlert && liveAlert.optionType === activeSide
        ? liveAlert.spotPrice
        : latestBar.close;
    const isCe = activeSide === 'CE';
    const spotMoveSl = config.stopLossPoints / Math.max(0.2, config.optionDelta);
    const spotMoveTgt = config.targetPoints / Math.max(0.2, config.optionDelta);
    return {
      entryPrice: entrySpot,
      slPrice: Number((isCe ? entrySpot - spotMoveSl : entrySpot + spotMoveSl).toFixed(2)),
      targetPrice: Number((isCe ? entrySpot + spotMoveTgt : entrySpot - spotMoveTgt).toFixed(2)),
      side: activeSide,
    };
  }, [
    emaVerdict.status,
    liveAlert,
    latestBar.close,
    activeSide,
    config.stopLossPoints,
    config.targetPoints,
    config.optionDelta,
  ]);

  const kcVerdictAtm = Math.round(kcScan.entrySpot / config.strikeStep) * config.strikeStep;
  const kcVerdictStrike =
    kcScan.direction === 'CE'
      ? kcVerdictAtm + config.strikeOffset * config.strikeStep
      : kcVerdictAtm - config.strikeOffset * config.strikeStep;
  const kcQuote = liveChainByWeek[config.expiryWeekOffset]?.[kcVerdictStrike];
  const kcLiveLtp =
    kcScan.direction === 'CE' ? kcQuote?.ceLtp ?? null : kcQuote?.peLtp ?? null;
  const kcContract = useMemo(
    () =>
      formatFyersOptionSymbol(
        kcScan.entrySpot,
        kcScan.direction,
        config.strikeStep,
        config.strikeOffset,
        config.lotSize,
        config.lots,
        config.estimatedAtmPremium,
        kcLiveLtp,
        config.expiryWeekOffset,
        config.impliedVolatility,
        liveExpiryByWeek[config.expiryWeekOffset]
      ),
    [
      kcScan.entrySpot,
      kcScan.direction,
      config.strikeStep,
      config.strikeOffset,
      config.lotSize,
      config.lots,
      config.estimatedAtmPremium,
      kcLiveLtp,
      config.expiryWeekOffset,
      config.impliedVolatility,
      liveExpiryByWeek,
    ]
  );
  const kcVerdictRisk = useMemo(
    () =>
      calculateKeltnerOptionRisk({
        optionEntry: kcContract.estimatedPremium,
        entrySpot: kcScan.entrySpot,
        kcMiddleSpot: kcScan.spotSl,
        optionType: kcScan.direction,
        optionDelta: config.optionDelta,
      }),
    [
      kcContract.estimatedPremium,
      kcScan.entrySpot,
      kcScan.spotSl,
      kcScan.direction,
      config.optionDelta,
    ]
  );

  const rsiVerdictAtm = Math.round(rsiScan.entrySpot / config.strikeStep) * config.strikeStep;
  const rsiVerdictStrike =
    rsiScan.direction === 'CE'
      ? rsiVerdictAtm + RSI_STRIKE_OFFSET * config.strikeStep
      : rsiVerdictAtm - RSI_STRIKE_OFFSET * config.strikeStep;
  const rsiQuote = liveChainByWeek[config.expiryWeekOffset]?.[rsiVerdictStrike];
  const rsiLiveLtp =
    rsiScan.direction === 'CE' ? rsiQuote?.ceLtp ?? null : rsiQuote?.peLtp ?? null;
  const rsiContract = useMemo(
    () =>
      formatFyersOptionSymbol(
        rsiScan.entrySpot,
        rsiScan.direction,
        config.strikeStep,
        RSI_STRIKE_OFFSET,
        config.lotSize,
        config.lots,
        config.estimatedAtmPremium,
        rsiLiveLtp,
        config.expiryWeekOffset,
        config.impliedVolatility,
        liveExpiryByWeek[config.expiryWeekOffset]
      ),
    [
      rsiScan.entrySpot,
      rsiScan.direction,
      config.strikeStep,
      config.lotSize,
      config.lots,
      config.estimatedAtmPremium,
      rsiLiveLtp,
      config.expiryWeekOffset,
      config.impliedVolatility,
      liveExpiryByWeek,
    ]
  );
  const rsiVerdictRisk = useMemo(
    () =>
      calculateRsiWmaOptionRisk({
        optionEntry: rsiContract.estimatedPremium,
        entrySpot: rsiScan.entrySpot,
        candleSlSpot: rsiScan.spotSl,
        optionType: rsiScan.direction,
        optionDelta: config.optionDelta,
        mode: 'rsi_wma',
      }),
    [
      rsiContract.estimatedPremium,
      rsiScan.entrySpot,
      rsiScan.spotSl,
      rsiScan.direction,
      config.optionDelta,
    ]
  );

  const btstVerdictAtm = Math.round(btstScan.entrySpot / config.strikeStep) * config.strikeStep;
  const btstVerdictStrike = btstVerdictAtm;
  const btstQuote = liveChainByWeek[config.expiryWeekOffset]?.[btstVerdictStrike];
  const btstLiveLtp =
    btstScan.direction === 'CE' ? btstQuote?.ceLtp ?? null : btstQuote?.peLtp ?? null;
  const btstContract = useMemo(
    () =>
      formatFyersOptionSymbol(
        btstScan.entrySpot,
        btstScan.direction,
        config.strikeStep,
        0,
        config.lotSize,
        config.lots,
        config.estimatedAtmPremium,
        btstLiveLtp,
        config.expiryWeekOffset,
        config.impliedVolatility,
        liveExpiryByWeek[config.expiryWeekOffset]
      ),
    [
      btstScan.entrySpot,
      btstScan.direction,
      config.strikeStep,
      config.lotSize,
      config.lots,
      config.estimatedAtmPremium,
      btstLiveLtp,
      config.expiryWeekOffset,
      config.impliedVolatility,
      liveExpiryByWeek,
    ]
  );
  const btstVerdictRisk = useMemo(
    () =>
      calculateRsiWmaOptionRisk({
        optionEntry: btstContract.estimatedPremium,
        entrySpot: btstScan.entrySpot,
        candleSlSpot: btstScan.spotSl,
        optionType: btstScan.direction,
        optionDelta: config.optionDelta,
        mode: 'btst',
      }),
    [
      btstContract.estimatedPremium,
      btstScan.entrySpot,
      btstScan.spotSl,
      btstScan.direction,
      config.optionDelta,
    ]
  );

  const pythonFiles: PythonFileItem[] = useMemo(
    () => [
      {
        filename: 'nifty_signal_engine.py',
        title: 'Main 15m Signal & Option TSL Engine',
        description:
          'Monitors closed 15m spot candles (09:30–15:00 IST), tracks Option 20/40/80 TSL & 15:15 IST reminder.',
        content: niftySignalEnginePy,
      },
      {
        filename: 'keltner_scanner.py',
        title: 'Keltner Channel (50, 1) + Volume Scanner',
        description:
          'Breakout beyond KC(50,1) + Volume, High/Low trigger for ATM CE/PE, KC Middle Band SL, and 1:2 Target.',
        content: keltnerScannerPy,
      },
      {
        filename: 'rsi_wma_scanner.py',
        title: 'RSI(4) + WMA(21) Oscillator Scanner',
        description:
          'RSI(4) cross above/below WMA(21) on 15m spot, crossover candle High/Low entry trigger, same-candle SL, and 1:2 Target.',
        content: rsiWmaScannerPy,
      },
      {
        filename: 'indicators.py',
        title: 'Spot Indicators Engine (pandas_ta)',
        description:
          'EMA 9 & EMA 21 crossovers + SuperTrend (21, 1) & SuperTrend (14, 2) evaluation.',
        content: indicatorsPy,
      },
      {
        filename: 'market_regime_classifier.py',
        title: 'Market Regime Classifier & Entry Gate',
        description:
          'ADX(14), 30-min ORB, EMA 9/21 spread & crosses, CPR/PDH-PDL, and ATR(14) gate blocking sideways chop.',
        content: marketRegimeClassifierPy,
      },
      {
        filename: 'tsl_manager.py',
        title: 'Option Chart Exit & Step TSL Manager',
        description:
          'Implements -20p initial SL, +40p 1st target (+20p lock), +20p step trail, +60p lock at +80p 2nd target & ST(21,1) reversal.',
        content: tslManagerPy,
      },
      {
        filename: 'data_feed.py',
        title: 'Modular Data Layer (yfinance -> FYERS v3)',
        description:
          'Placeholder fetch_live_candles() & fetch_option_ltp() wrappers ready for FYERS API v3 drop-in.',
        content: dataFeedPy,
      },
      {
        filename: 'alerts_logger.py',
        title: 'Telegram Bot API, CSV Journal & State JSON',
        description:
          'Dispatches Telegram HTML alerts, prints IST console logs, saves active_trade_state.json & trade_alerts.csv.',
        content: alertsLoggerPy,
      },
      {
        filename: 'backtest.py',
        title: '60-Candle Backtest Runner',
        description:
          'Runs a 60-candle NIFTY50 backtest using exact Option 20/40/80 TSL rules and Lot 65 sizing.',
        content: backtestPy,
      },
      {
        filename: 'config.py',
        title: 'Live-Synced Bot Configuration',
        description:
          'Dynamically synced with your Strategy & Alerts settings (EMA 9/21, Lot 65, 20-pt SL, T1 +40p, T2 +80p).',
        content: generateConfigPy(config),
      },
      {
        filename: 'requirements.txt',
        title: 'Python Dependencies',
        description: 'pandas, pandas-ta, numpy, yfinance, tzdata + optional fyers-apiv3.',
        content: requirementsTxt,
      },
      {
        filename: 'README.md',
        title: 'Setup & FYERS Integration Guide',
        description:
          'Environment variables (BOT_TOKEN, CHAT_ID) and quick-start instructions.',
        content: readmeMd,
      },
    ],
    [config]
  );

  const handleCopyBrokerText = async (type: 'strike' | 'symbol', value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedType(type);
    setTimeout(() => setCopiedType(null), 1800);
  };

  const syncFnRef = useRef<
    (
      weekOffsetOverride?: number,
      options?: { silent?: boolean; initialLoad?: boolean }
    ) => Promise<void>
  >(async () => {});

  const fetchIndexDivergence = async (options?: {
    silent?: boolean;
    initialLoad?: boolean;
  }) => {
    const showLoading = !options?.silent || !indexDivergence;
    if (showLoading) {
      setDivergenceLoading(true);
    }
    if (!options?.silent) {
      setDivergenceError(null);
    }
    try {
      let payload: IndexDivergencePayload | null = null;
      let lastErr: Error | null = null;

      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const resp = await fetch(`/api/index-divergence?t=${Date.now()}`, {
            headers: { Accept: 'application/json' },
            cache: 'no-store',
          });
          const rawText = await resp.text();
          const trimmed = rawText.trim();
          if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
            throw new Error(
              `Feed gateway returned non-JSON response (HTTP ${resp.status}). Please retry in a moment.`
            );
          }
          const parsed = JSON.parse(trimmed) as IndexDivergencePayload & {
            error?: string | { message?: string; code?: string };
          };
          if (!resp.ok || !parsed.ok) {
            const errMsg =
              typeof parsed.error === 'string'
                ? parsed.error
                : parsed.error?.message ?? `Index divergence feed returned HTTP ${resp.status}`;
            throw new Error(errMsg);
          }
          payload = parsed;
          break;
        } catch (err) {
          lastErr = err instanceof Error ? err : new Error('Unable to load index divergence');
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          }
        }
      }

      if (!payload) {
        throw lastErr ?? new Error('Unable to load index divergence');
      }

      setIndexDivergence(payload);
      setDivergenceError(null);

      const latestTick = payload.latestTick;
      if (latestTick) {
        const divKey = `${latestTick.dayKey}|${latestTick.diversionState}`;
        const buildDivItem = (): AlertFeedItem => {
          const label =
            latestTick.diversionState === 'NIFTY_GREEN_BNF_RED'
              ? 'NIFTY GREEN / BANK NIFTY RED'
              : 'NIFTY RED / BANK NIFTY GREEN';
          return {
            id: `DIV|${latestTick.dayKey}|${latestTick.hhmm}|${latestTick.diversionState}`,
            source: 'DIVERSION',
            kind: 'diversion',
            direction: latestTick.niftyColor === 'GREEN' ? 'CE' : 'PE',
            timestamp: `${latestTick.hhmm} IST`,
            title: `INDEX DIVERSION · ${label}`,
            detail: `NIFTY ${latestTick.niftySpot.toFixed(2)} (${latestTick.niftyChangePct >= 0 ? '+' : ''}${latestTick.niftyChangePct.toFixed(2)}%) vs BNF ${latestTick.bankNiftySpot.toFixed(2)} (${latestTick.bankNiftyChangePct >= 0 ? '+' : ''}${latestTick.bankNiftyChangePct.toFixed(2)}%)`,
            tabTarget: 'screener',
          };
        };

        if (options?.initialLoad && lastDiversionKeyRef.current === '') {
          lastDiversionKeyRef.current = divKey;
          if (latestTick.isDivergent) {
            const divItem = buildDivItem();
            setAlertFeed((prev) => {
              if (prev.some((p) => p.id === divItem.id)) return prev;
              return [divItem, ...prev].slice(0, 20);
            });
          }
        } else if (divKey !== lastDiversionKeyRef.current) {
          lastDiversionKeyRef.current = divKey;
          if (latestTick.isDivergent) {
            const divItem = buildDivItem();
            setAlertFeed((prev) => {
              if (prev.some((p) => p.id === divItem.id)) return prev;
              return [divItem, ...prev].slice(0, 20);
            });
            if (soundEnabled && !options?.initialLoad) {
              const spoken = voiceEnabled
                ? `Index diversion alert: Nifty ${latestTick.niftyColor === 'GREEN' ? 'green' : 'red'}, Bank Nifty ${latestTick.bankNiftyColor === 'GREEN' ? 'green' : 'red'}`
                : undefined;
              playAlertSound(
                'DIVERGENCE',
                latestTick.niftyColor === 'GREEN',
                'entry',
                spoken
              );
            }
          }
        }
      }
    } catch (err) {
      if (!options?.silent || !indexDivergence) {
        setDivergenceError(
          err instanceof Error ? err.message : 'Unable to fetch NIFTY vs BANK NIFTY ticks'
        );
      }
    } finally {
      setDivergenceLoading(false);
    }
  };

  const fetchAdvanceDecline = async (options?: {
    silent?: boolean;
    initialLoad?: boolean;
  }) => {
    if (!options?.silent) {
      setAdLoading(true);
      setAdError(null);
    }
    try {
      let payload: AdvanceDeclinePayload | null = null;
      let lastErr: Error | null = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const resp = await fetch(`/api/advance-decline?t=${Date.now()}`, {
            headers: { Accept: 'application/json' },
            cache: 'no-store',
          });
          const rawText = await resp.text();
          const trimmed = rawText.trim();
          if (!trimmed.startsWith('{')) {
            throw new Error(`Breadth feed returned non-JSON response (HTTP ${resp.status}).`);
          }
          const parsed = JSON.parse(trimmed) as AdvanceDeclinePayload & { error?: string };
          if (!resp.ok || !parsed.ok) {
            throw new Error(parsed.error || `Advance/Decline feed returned HTTP ${resp.status}`);
          }
          payload = parsed;
          break;
        } catch (err) {
          lastErr = err instanceof Error ? err : new Error('Unable to load Advance / Decline');
          if (attempt < 1) {
            await new Promise((r) => setTimeout(r, 600));
          }
        }
      }
      if (!payload) {
        throw lastErr ?? new Error('Unable to load Advance / Decline');
      }
      setAdvanceDecline(payload);
      setAdError(null);
    } catch (err) {
      if (!options?.silent) {
        setAdError(
          err instanceof Error ? err.message : 'Unable to fetch live Advance / Decline breadth'
        );
      }
    } finally {
      setAdLoading(false);
    }
  };

  const handleSyncLiveMarket = async (
    weekOffsetOverride?: number,
    options?: { silent?: boolean; initialLoad?: boolean }
  ) => {
    void fetchIndexDivergence(options);
    void fetchAdvanceDecline(options);
    const expIdx = weekOffsetOverride ?? config.expiryWeekOffset;
    const otherIdx = expIdx === 0 ? 1 : 0;
    setSyncingLive(true);
    if (!options?.silent) {
      setSyncNotice(null);
    }
    try {
      const reqStrike =
        activeTab === 'rsi_wma'
          ? rsiVerdictStrike
          : activeTab === 'btst'
            ? btstVerdictStrike
            : activeTab === 'keltner'
              ? kcVerdictStrike
              : targetStrike;
      const reqSide =
        activeTab === 'rsi_wma'
          ? rsiScan.direction
          : activeTab === 'btst'
            ? btstScan.direction
            : activeTab === 'keltner'
              ? kcScan.direction
              : activeSide;

      const knownPrimarySyms = Array.from(
        new Set(
          [
            rsiScan.direction === 'CE'
              ? liveChainByWeek[expIdx]?.[rsiVerdictStrike]?.ceSymbol
              : liveChainByWeek[expIdx]?.[rsiVerdictStrike]?.peSymbol,
            btstScan.direction === 'CE'
              ? liveChainByWeek[expIdx]?.[btstVerdictStrike]?.ceSymbol
              : liveChainByWeek[expIdx]?.[btstVerdictStrike]?.peSymbol,
            activeSide === 'CE'
              ? liveChainByWeek[expIdx]?.[targetStrike]?.ceSymbol
              : liveChainByWeek[expIdx]?.[targetStrike]?.peSymbol,
          ].filter((s): s is string => Boolean(s))
        )
      );
      const primaryContractsQ =
        knownPrimarySyms.length > 0
          ? `&contracts=${encodeURIComponent(knownPrimarySyms.join(','))}`
          : '';

      const [primaryResp, secondaryResp] = await Promise.all([
        fetch(
          `/api/nifty-live?strike=${reqStrike}&type=${reqSide}&expiryIndex=${expIdx}${primaryContractsQ}`
        ),
        fetch(
          `/api/nifty-live?strike=${reqStrike}&type=${reqSide}&expiryIndex=${otherIdx}`
        ),
      ]);

      const primaryData = (await primaryResp.json()) as {
        ok: boolean;
        spot?: number;
        optionLtp?: number | null;
        optionSource?: string;
        weeklyExpiry?: string | null;
        optionChain?: Record<number, LiveChainQuote>;
        optionCandlesBySymbol?: Record<string, Candle[]>;
        lastUpdatedIst?: string;
        candles?: Candle[];
        candles5m?: Candle[];
        candles60m?: Candle[];
        error?: string;
      };

      if (!primaryResp.ok || !primaryData.ok || !primaryData.candles || primaryData.candles.length < 30) {
        throw new Error(primaryData.error ?? 'Market feed unavailable');
      }

      const nextChains: Record<number, Record<number, LiveChainQuote>> = {
        ...liveChainByWeek,
      };
      const nextExpiries: Record<number, string> = { ...liveExpiryByWeek };
      const mergedOptionCandles: Record<string, Candle[]> = {
        ...liveOptionCandlesBySymbol,
        ...(primaryData.optionCandlesBySymbol ?? {}),
      };

      if (primaryData.optionChain) {
        nextChains[expIdx] = primaryData.optionChain;
      }
      if (primaryData.weeklyExpiry) {
        nextExpiries[expIdx] = primaryData.weeklyExpiry;
      }

      if (secondaryResp.ok) {
        const secData = (await secondaryResp.json()) as {
          ok: boolean;
          weeklyExpiry?: string | null;
          optionChain?: Record<number, LiveChainQuote>;
          optionCandlesBySymbol?: Record<string, Candle[]>;
        };
        if (secData.ok && secData.optionChain) {
          nextChains[otherIdx] = secData.optionChain;
        }
        if (secData.ok && secData.weeklyExpiry) {
          nextExpiries[otherIdx] = secData.weeklyExpiry;
        }
        if (secData.ok && secData.optionCandlesBySymbol) {
          Object.assign(mergedOptionCandles, secData.optionCandlesBySymbol);
        }
      }

      setLiveChainByWeek(nextChains);
      setLiveExpiryByWeek(nextExpiries);
      setLiveOptionCandlesBySymbol(mergedOptionCandles);
      setLiveFeedActive(true);
      setLastSyncedIst(
        primaryData.lastUpdatedIst ??
          `${new Intl.DateTimeFormat('en-IN', {
            timeZone: 'Asia/Kolkata',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
          }).format(new Date())} IST`
      );
      setCandles(primaryData.candles);
      if (primaryData.candles5m && primaryData.candles5m.length >= 30) {
        setCandles5m(primaryData.candles5m);
      } else {
        setCandles5m(primaryData.candles);
      }
      if (primaryData.candles60m && primaryData.candles60m.length >= 30) {
        setCandles60m(primaryData.candles60m);
      } else {
        setCandles60m(primaryData.candles);
      }

      const scan = scanDayFromFirstCandle(primaryData.candles, config);
      const verdict = getRealtimeEmaVerdict(scan);
      const liveComputed = computeBars(primaryData.candles, config);
      const liveComputed5m =
        primaryData.candles5m && primaryData.candles5m.length >= 30
          ? computeBars(primaryData.candles5m, config)
          : liveComputed;
      const liveComputed60m =
        primaryData.candles60m && primaryData.candles60m.length >= 30
          ? computeBars(primaryData.candles60m, config)
          : liveComputed;
      const kcLive = scanKeltnerScanner(liveComputed, config);
      const rsiLive = scanRsiWmaScanner(liveComputed60m, config);
      const btstLive = scanBtstScanner(liveComputed5m, config);
      const currBar = scan.latestBar;
      const dir = verdict.direction;
      const barAtm = Math.round(currBar.close / config.strikeStep) * config.strikeStep;
      const barStrike =
        dir === 'CE'
          ? barAtm + config.strikeOffset * config.strikeStep
          : barAtm - config.strikeOffset * config.strikeStep;
      const matchedQuote = nextChains[expIdx]?.[barStrike];
      const matchedLtp =
        dir === 'CE' ? matchedQuote?.ceLtp ?? null : matchedQuote?.peLtp ?? null;

      if (matchedLtp && matchedLtp > 0) {
        setSyncNotice(
          `Synced Spot ${primaryData.spot?.toFixed(2)} · Chain ${nextExpiries[expIdx] ?? ''} ${barStrike} ${dir} LTP ₹${matchedLtp.toFixed(2)}`
        );
      } else {
        setSyncNotice(
          `Synced Spot ${primaryData.spot?.toFixed(2)} · Weekly expiry ${nextExpiries[expIdx] ?? atmContract.expiryInfo.expiryLabel}`
        );
      }

      // 1. Update open live orders for the selected scanner with live Option Chain LTP & Option TSL
      const updateOpenOrder = (order: AlertOrder): AlertOrder => {
        if (activeTab === 'rsi_wma' && order.status === 'RSI_OPEN_ALERT') {
          const rQuote = nextChains[expIdx]?.[order.strike];
          const rLive =
            order.optionType === 'CE' ? rQuote?.ceLtp ?? null : rQuote?.peLtp ?? null;
          if (!rLive || rLive <= 0) return order;
          const riskPts = Math.max(1, order.estPremium - order.optionSlValue);
          const nextHigh = Math.max(order.highSinceEntry, rLive);
          const maxGain = nextHigh - order.estPremium;
          let nextTsl = order.trailingSlOption;
          if (maxGain >= riskPts * 3) {
            nextTsl = Math.max(nextTsl, Number((order.estPremium + riskPts * 2.5).toFixed(2)));
          } else if (maxGain >= riskPts * 2) {
            nextTsl = Math.max(nextTsl, Number((order.estPremium + riskPts * 1.5).toFixed(2)));
          } else if (maxGain >= riskPts) {
            nextTsl = Math.max(nextTsl, Number(order.estPremium.toFixed(2)));
          }
          const pts = Number((rLive - order.estPremium).toFixed(2));
          const hitTsl = rLive <= nextTsl;
          return {
            ...order,
            action: hitTsl ? 'EXIT' : order.action,
            exitTime: hitTsl ? currBar.time : order.exitTime,
            exitSpot: hitTsl ? currBar.close : order.exitSpot,
            exitOptionPrice: hitTsl ? nextTsl : order.exitOptionPrice,
            trailingSlOption: nextTsl,
            highSinceEntry: nextHigh,
            pnlPoints: hitTsl ? Number((nextTsl - order.estPremium).toFixed(2)) : pts,
            pnlInr: hitTsl
              ? Number(((nextTsl - order.estPremium) * order.quantity).toFixed(2))
              : Number((pts * order.quantity).toFixed(2)),
            status: hitTsl
              ? nextTsl >= order.estPremium + riskPts * 2.45
                ? 'RSI_TSL_2.5R'
                : nextTsl >= order.estPremium + riskPts * 1.45
                  ? 'RSI_TSL_1.5R'
                  : nextTsl >= order.estPremium - 0.05
                    ? 'RSI_TSL_ENTRY_BE'
                    : 'RSI_SL_HIT'
              : order.status,
          };
        }

        if (activeTab === 'btst' && order.status === 'BTST_OPEN_ALERT') {
          const rQuote = nextChains[expIdx]?.[order.strike];
          const rLive =
            order.optionType === 'CE' ? rQuote?.ceLtp ?? null : rQuote?.peLtp ?? null;
          if (!rLive || rLive <= 0) return order;
          const riskPts = Math.max(1, order.estPremium - order.optionSlValue);
          const nextHigh = Math.max(order.highSinceEntry, rLive);
          const maxGain = nextHigh - order.estPremium;
          let nextTsl = order.trailingSlOption;
          if (maxGain >= riskPts * 2) {
            nextTsl = Math.max(nextTsl, Number((order.estPremium + riskPts * 1.5).toFixed(2)));
          } else if (maxGain > riskPts) {
            nextTsl = Math.max(nextTsl, Number((order.estPremium + riskPts * 0.5).toFixed(2)));
          }
          const pts = Number((rLive - order.estPremium).toFixed(2));
          const hitTsl = rLive <= nextTsl;
          return {
            ...order,
            action: hitTsl ? 'EXIT' : order.action,
            exitTime: hitTsl ? currBar.time : order.exitTime,
            exitSpot: hitTsl ? currBar.close : order.exitSpot,
            exitOptionPrice: hitTsl ? nextTsl : order.exitOptionPrice,
            trailingSlOption: nextTsl,
            highSinceEntry: nextHigh,
            pnlPoints: hitTsl ? Number((nextTsl - order.estPremium).toFixed(2)) : pts,
            pnlInr: hitTsl
              ? Number(((nextTsl - order.estPremium) * order.quantity).toFixed(2))
              : Number((pts * order.quantity).toFixed(2)),
            status: hitTsl
              ? nextTsl >= order.estPremium + riskPts * 1.45
                ? 'BTST_TSL_1:1.5'
                : nextTsl > order.optionSlValue
                  ? 'BTST_TSL_0.5R'
                  : 'BTST_SL_HIT'
              : order.status,
          };
        }

        if (activeTab === 'keltner' && order.status === 'KC_OPEN_ALERT') {
          const kQuote = nextChains[expIdx]?.[order.strike];
          const kLive =
            order.optionType === 'CE' ? kQuote?.ceLtp ?? null : kQuote?.peLtp ?? null;
          if (!kLive || kLive <= 0) return order;
          const pts = Number((kLive - order.estPremium).toFixed(2));
          const hitSl = kLive <= order.optionSlValue;
          const hitTgt = kLive >= order.optionTargetValue;
          return {
            ...order,
            action: hitSl || hitTgt ? 'EXIT' : order.action,
            exitTime: hitSl || hitTgt ? currBar.time : order.exitTime,
            exitSpot: hitSl || hitTgt ? currBar.close : order.exitSpot,
            exitOptionPrice: hitSl || hitTgt ? kLive : order.exitOptionPrice,
            highSinceEntry: Math.max(order.highSinceEntry, kLive),
            pnlPoints: pts,
            pnlInr: Number((pts * order.quantity).toFixed(2)),
            status: hitTgt
              ? 'KC_TARGET_1:2'
              : hitSl
                ? 'KC_SL_HIT'
                : order.status,
          };
        }

        if (
          activeTab === 'screener' &&
          (order.status === 'OPEN_ALERT' ||
            order.status === 'TARGET_2_LOCKED' ||
            order.status === 'TARGET_120_LOCKED')
        ) {
          const q = nextChains[expIdx]?.[order.strike];
          const chainOptLtp =
            order.optionType === 'CE' ? q?.ceLtp ?? null : q?.peLtp ?? null;
          const isCe = order.optionType === 'CE';
          const fallbackOptClose = Number(
            Math.max(
              1,
              order.estPremium +
                (isCe ? currBar.close - order.spotPrice : order.spotPrice - currBar.close) *
                  config.optionDelta
            ).toFixed(2)
          );
          const liveOptPrice =
            chainOptLtp && chainOptLtp > 0 ? chainOptLtp : fallbackOptClose;

          const riskEval = evaluateOptionRiskTs({
            optionType: order.optionType,
            entryPrice: order.estPremium,
            initialSl: order.optionSlValue,
            trailingSl: order.trailingSlOption,
            highSinceEntry: order.highSinceEntry,
            target120Alerted:
              order.status === 'TARGET_2_LOCKED' || order.status === 'TARGET_120_LOCKED',
            optionHigh: Math.max(liveOptPrice, order.highSinceEntry),
            optionLow: liveOptPrice,
            optionClose: liveOptPrice,
            st1Green: currBar.stFastDir === 1,
            cfg: config,
          });

          if (riskEval.exitTriggered && riskEval.exitPrice !== null) {
            const pts = Number((riskEval.exitPrice - order.estPremium).toFixed(2));
            return {
              ...order,
              action: 'EXIT',
              exitTime: currBar.time,
              exitSpot: currBar.close,
              exitOptionPrice: riskEval.exitPrice,
              trailingSlOption: riskEval.newTrailingSl,
              highSinceEntry: riskEval.newHighSinceEntry,
              pnlPoints: pts,
              pnlInr: Number((pts * order.quantity).toFixed(2)),
              status: riskEval.exitReason,
            };
          }

          const livePts = Number((liveOptPrice - order.estPremium).toFixed(2));
          return {
            ...order,
            trailingSlOption: riskEval.newTrailingSl,
            highSinceEntry: riskEval.newHighSinceEntry,
            pnlPoints: livePts,
            pnlInr: Number((livePts * order.quantity).toFixed(2)),
            status: riskEval.target120Milestone ? 'TARGET_2_LOCKED' : order.status,
          };
        }

        return order;
      };

      if (activeTab === 'screener') {
        setLiveAlert((prev) => (prev ? updateOpenOrder(prev) : prev));
      }
      setJournal((prev) => prev.map(updateOpenOrder));

      // Fetch real option OHLC for all intraday RSI(4)/WMA(21) (1h) trade strikes & active RSI setup if not yet cached
      const mergedHourlyOptionCandles: Record<string, Candle[]> = {};
      for (const [sym, rows] of Object.entries(mergedOptionCandles)) {
        if (Array.isArray(rows) && rows.length > 0) {
          mergedHourlyOptionCandles[sym] = aggregateCandlesTo1h(rows);
        }
      }
      const rsiDayTradesPreview = buildTodayTradesForScanner({
        scannerName: 'RSI(4)/WMA(21)',
        bars: liveComputed60m,
        cfg: config,
        liveChain: nextChains[expIdx],
        liveExpiryIso: nextExpiries[expIdx],
        realOptionCandlesBySymbol: mergedHourlyOptionCandles,
        regimeGateEnabled,
        spotRegimeBars: liveComputed,
      });
      const rsiAtmNow =
        Math.round(rsiLive.entrySpot / config.strikeStep) * config.strikeStep;
      const rsiStrikeNow =
        rsiLive.direction === 'CE'
          ? rsiAtmNow + RSI_STRIKE_OFFSET * config.strikeStep
          : rsiAtmNow - RSI_STRIKE_OFFSET * config.strikeStep;
      const rsiQuoteNow = nextChains[expIdx]?.[rsiStrikeNow];
      const rsiActiveSym =
        rsiLive.direction === 'CE'
          ? rsiQuoteNow?.ceSymbol ?? null
          : rsiQuoteNow?.peSymbol ?? null;

      const btstAtmNow =
        Math.round(btstLive.entrySpot / config.strikeStep) * config.strikeStep;
      const btstQuoteNow = nextChains[expIdx]?.[btstAtmNow];
      const btstActiveSym =
        btstLive.direction === 'CE'
          ? btstQuoteNow?.ceSymbol ?? null
          : btstQuoteNow?.peSymbol ?? null;

      const missingRsiSymbols = Array.from(
        new Set(
          [
            ...(rsiActiveSym ? [rsiActiveSym] : []),
            ...(btstActiveSym ? [btstActiveSym] : []),
            ...rsiDayTradesPreview.map((t) => {
              const q = nextChains[expIdx]?.[t.strike];
              return t.direction === 'CE' ? q?.ceSymbol : q?.peSymbol;
            }),
          ]
            .filter((s): s is string => Boolean(s))
            .filter((s) => !mergedOptionCandles[s] || mergedOptionCandles[s].length === 0)
        )
      ).slice(0, 6);

      if (missingRsiSymbols.length > 0) {
        try {
          const extraResp = await fetch(
            `/api/nifty-live?expiryIndex=${expIdx}&contracts=${encodeURIComponent(
              missingRsiSymbols.join(',')
            )}`
          );
          if (extraResp.ok) {
            const extraJson = (await extraResp.json()) as {
              ok: boolean;
              optionCandlesBySymbol?: Record<string, Candle[]>;
            };
            if (extraJson.ok && extraJson.optionCandlesBySymbol) {
              Object.assign(mergedOptionCandles, extraJson.optionCandlesBySymbol);
              setLiveOptionCandlesBySymbol({ ...mergedOptionCandles });
            }
          }
        } catch {
          // Optional option OHLC enrichment
        }
      }

      const syncAllScannerJournals = () => {
        const scanners: Array<
          'EMA+ST' | 'Keltner (50,1)' | 'RSI(4)/WMA(21)' | 'BTST (3:15 PM)'
        > = [
          'RSI(4)/WMA(21)',
          'BTST (3:15 PM)',
          'Keltner (50,1)',
          'EMA+ST',
        ];
        const syncHourlyOptionCandles: Record<string, Candle[]> = {};
        for (const [sym, rows] of Object.entries(mergedOptionCandles)) {
          if (Array.isArray(rows) && rows.length > 0) {
            syncHourlyOptionCandles[sym] = aggregateCandlesTo1h(rows);
          }
        }
        const autoSynced = scanners.flatMap((targetScanner) =>
          buildTodayTradesForScanner({
            scannerName: targetScanner,
            bars:
              targetScanner === 'BTST (3:15 PM)'
                ? liveComputed5m
                : targetScanner === 'RSI(4)/WMA(21)'
                  ? liveComputed60m
                  : liveComputed,
            cfg: config,
            liveChain: nextChains[expIdx],
            liveExpiryIso: nextExpiries[expIdx],
            realOptionCandlesBySymbol:
              targetScanner === 'RSI(4)/WMA(21)'
                ? syncHourlyOptionCandles
                : mergedOptionCandles,
            regimeGateEnabled,
            spotRegimeBars: liveComputed,
          })
            .slice()
            .reverse()
            .map((t) => todayEntryToAlertOrder(t))
        );
        if (autoSynced.length === 0) return;
        setJournal((prev) => {
          const manualOrders = prev.filter((o) => !o.orderId.includes('-T'));
          return [...autoSynced, ...manualOrders].slice(0, 120);
        });
      };
      syncAllScannerJournals();

      const liveRegime = classifySpotMarketRegime(liveComputed);
      const liveTransitions = detectTodayTrendTransitions(liveComputed);
      const latestShift =
        liveTransitions.length > 0 ? liveTransitions[liveTransitions.length - 1] : null;
      const newFeedItems: AlertFeedItem[] = [];
      const pushFeedItem = (item: AlertFeedItem) => {
        newFeedItems.push(item);
      };

      // 2. Detect ANY Trend Change (Sideways <-> Trending Bullish <-> Trending Bearish)
      if (options?.initialLoad && lastTrendRegimeRef.current === '') {
        lastTrendRegimeRef.current = liveRegime.regime;
        if (latestShift) {
          lastTrendTransitionIdRef.current = latestShift.id;
        }
        if (liveTransitions.length > 0) {
          const seededTrends: AlertFeedItem[] = liveTransitions
            .slice()
            .reverse()
            .slice(0, 5)
            .map((t) => ({
              id: t.id,
              source: 'TREND',
              kind:
                t.toRegime === 'TRENDING_BULLISH'
                  ? 'trend_bull'
                  : t.toRegime === 'TRENDING_BEARISH'
                    ? 'trend_bear'
                    : 'trend_sideways',
              direction:
                t.toRegime === 'TRENDING_BULLISH'
                  ? 'CE'
                  : t.toRegime === 'TRENDING_BEARISH'
                    ? 'PE'
                    : 'SIDEWAYS',
              timestamp: t.candleTime,
              title: `TREND CHANGE · ${t.transitionLabel}`,
              detail: `Spot ₹${t.spotClose.toFixed(2)} · ${t.reasonSummary}`,
              tabTarget: 'screener',
            }));
          setAlertFeed((prev) => {
            const existingIds = new Set(prev.map((p) => p.id));
            return [...seededTrends.filter((s) => !existingIds.has(s.id)), ...prev].slice(0, 20);
          });
        }
      } else {
        const prevRegime = lastTrendRegimeRef.current || liveRegime.regime;
        const regimeChanged =
          lastTrendRegimeRef.current !== '' && liveRegime.regime !== lastTrendRegimeRef.current;
        const newTransitionRecorded =
          latestShift !== null && latestShift.id !== lastTrendTransitionIdRef.current;

        if (regimeChanged || newTransitionRecorded) {
          const fromReg = regimeChanged
            ? (prevRegime as SpotRegimeLabel)
            : latestShift!.fromRegime;
          const toReg = regimeChanged ? liveRegime.regime : latestShift!.toRegime;
          const transitionLabel = `${formatRegimeShortLabel(fromReg)} → ${formatRegimeShortLabel(toReg)}`;
          const tsLabel = regimeChanged ? currBar.time : latestShift!.candleTime;
          const spotPx = regimeChanged ? currBar.close : latestShift!.spotClose;
          const tId =
            latestShift && !regimeChanged
              ? latestShift.id
              : `TREND|${tsLabel}|${fromReg}->${toReg}`;

          lastTrendRegimeRef.current = toReg;
          if (latestShift) lastTrendTransitionIdRef.current = latestShift.id;

          const trendChannel: AlertSoundChannel =
            toReg === 'TRENDING_BULLISH'
              ? 'TREND_BULLISH'
              : toReg === 'TRENDING_BEARISH'
                ? 'TREND_BEARISH'
                : 'TREND_SIDEWAYS';
          const spoken = voiceEnabled
            ? `Trend alert: changed from ${formatRegimeShortLabel(fromReg).toLowerCase()} to ${formatRegimeShortLabel(toReg).toLowerCase()}`
            : undefined;

          pushFeedItem({
            id: tId,
            source: 'TREND',
            kind:
              toReg === 'TRENDING_BULLISH'
                ? 'trend_bull'
                : toReg === 'TRENDING_BEARISH'
                  ? 'trend_bear'
                  : 'trend_sideways',
            direction:
              toReg === 'TRENDING_BULLISH'
                ? 'CE'
                : toReg === 'TRENDING_BEARISH'
                  ? 'PE'
                  : 'SIDEWAYS',
            timestamp: tsLabel,
            title: `TREND CHANGE · ${transitionLabel}`,
            detail: `Spot ₹${spotPx.toFixed(2)} · ${liveRegime.reasonSummary}`,
            tabTarget: 'screener',
          });

          if (soundEnabled && !options?.initialLoad) {
            playAlertSound(trendChannel, toReg === 'TRENDING_BULLISH', 'entry', spoken);
          }
        } else {
          lastTrendRegimeRef.current = liveRegime.regime;
        }
      }

      // 3. Evaluate EMA+ST Screener across tabs (bell dual-chime)
      if (activeTab === 'screener') {
        setArmedAlert(null);
      }
      const emaTrendCheck = checkTrendAlignment(liveRegime.regime, verdict.direction);
      const regimeAllowsEma = !regimeGateEnabled || emaTrendCheck.allowed;

      if (
        (verdict.status === 'BUY_CE' || verdict.status === 'BUY_PE') &&
        verdict.entryCandleClosed &&
        verdict.signalBar.isClosed !== false &&
        !regimeAllowsEma
      ) {
        const emaBlockedKey = `EMA-BLOCKED|${verdict.signalTime}|${verdict.direction}|${liveRegime.regime}`;
        if (emaBlockedKey !== lastEmaBlockedKeyRef.current) {
          lastEmaBlockedKeyRef.current = emaBlockedKey;
          pushFeedItem({
            id: emaBlockedKey,
            source: 'EMA+ST',
            kind: 'armed',
            direction: verdict.direction,
            timestamp: verdict.signalTime,
            title: `EMA+ST ENTRY BLOCKED · Trend Not Matching`,
            detail: `${emaTrendCheck.reason} · ${verdict.reason}`,
            tabTarget: 'screener',
          });
        }
      } else if (
        (verdict.status === 'BUY_CE' || verdict.status === 'BUY_PE') &&
        verdict.entryCandleClosed &&
        verdict.signalBar.isClosed !== false &&
        regimeAllowsEma
      ) {
        const emaSignalKey = `EMA|${verdict.signalTime}|${verdict.direction}`;
        if (emaSignalKey !== lastEmaSignalKeyRef.current) {
          lastEmaSignalKeyRef.current = emaSignalKey;
          const sigAtm =
            Math.round(verdict.signalSpot / config.strikeStep) * config.strikeStep;
          const sigStrike =
            verdict.direction === 'CE'
              ? sigAtm + config.strikeOffset * config.strikeStep
              : sigAtm - config.strikeOffset * config.strikeStep;
          const sigQuote = nextChains[expIdx]?.[sigStrike];
          const sigLtp =
            verdict.direction === 'CE'
              ? sigQuote?.ceLtp ?? null
              : sigQuote?.peLtp ?? null;

          pushFeedItem({
            id: emaSignalKey,
            source: 'EMA+ST',
            kind: 'entry',
            direction: verdict.direction,
            timestamp: verdict.signalTime,
            title: `EMA+ST ENTRY · BUY ${sigStrike} ${verdict.direction}`,
            detail: `${liveRegime.regime} | ${verdict.reason}`,
            strikeLabel: `NIFTY ${sigStrike} ${verdict.direction}`,
            tabTarget: 'screener',
          });

          if (activeTab === 'screener') {
            triggerAlertOrder(
              verdict.signalSpot,
              verdict.signalTime,
              verdict.direction,
              `${liveRegime.regime} | ${verdict.reason}`,
              sigLtp,
              { playChime: !options?.initialLoad },
              nextExpiries[expIdx]
            );
          } else if (soundEnabled && !options?.initialLoad) {
            playAlertSound(
              'EMA_ST',
              verdict.direction === 'CE',
              'entry',
              voiceEnabled ? `EMA SuperTrend entry ${verdict.direction}` : undefined
            );
          }
        }
      }

      // 4. Evaluate Keltner (50,1) Screener across tabs (radar sonar pips)
      const kcAtm =
        Math.round(kcLive.entrySpot / config.strikeStep) * config.strikeStep;
      const kcStrk =
        kcLive.direction === 'CE'
          ? kcAtm + config.strikeOffset * config.strikeStep
          : kcAtm - config.strikeOffset * config.strikeStep;
      const kcQ = nextChains[expIdx]?.[kcStrk];
      const kcLtpVal =
        kcLive.direction === 'CE' ? kcQ?.ceLtp ?? null : kcQ?.peLtp ?? null;
      const kcCon = formatFyersOptionSymbol(
        kcLive.entrySpot,
        kcLive.direction,
        config.strikeStep,
        config.strikeOffset,
        config.lotSize,
        config.lots,
        config.estimatedAtmPremium,
        kcLtpVal,
        expIdx,
        config.impliedVolatility,
        nextExpiries[expIdx]
      );

      const kcTrendCheck = checkTrendAlignment(liveRegime.regime, kcLive.direction);
      const kcBlockedByTrend = regimeGateEnabled && !kcTrendCheck.allowed;

      if (kcLive.status === 'ARMED' && kcLive.setupTriggerLevel !== null) {
        if (activeTab === 'keltner') {
          const kcRsk = calculateKeltnerOptionRisk({
            optionEntry: kcCon.estimatedPremium,
            entrySpot: kcLive.entrySpot,
            kcMiddleSpot: kcLive.spotSl,
            optionType: kcLive.direction,
            optionDelta: config.optionDelta,
          });
          setArmedAlert({
            scannerName: 'Keltner (50,1)',
            direction: kcLive.direction,
            candleTime: kcLive.signalTime,
            triggerLevel: kcLive.setupTriggerLevel,
            spotSl: kcLive.spotSl,
            strikeLabel: kcCon.displayName,
            ltp: kcCon.estimatedPremium,
            optionSl: kcRsk.optionSlValue,
            optionTarget: kcRsk.optionTargetValue,
            capitalRequired: kcCon.capitalRequired,
            blockedReason: kcBlockedByTrend ? kcTrendCheck.reason : undefined,
          });
        }
        const armedKey = `KC-ARMED|${kcLive.signalTime}|${kcLive.direction}|${kcBlockedByTrend ? 'BLK' : 'OK'}`;
        if (armedKey !== lastKcArmedKeyRef.current) {
          lastKcArmedKeyRef.current = armedKey;
          pushFeedItem({
            id: armedKey,
            source: 'Keltner (50,1)',
            kind: 'armed',
            direction: kcLive.direction,
            timestamp: kcLive.signalTime,
            title: kcBlockedByTrend
              ? `KELTNER ENTRY BLOCKED · Trend Not Matching`
              : `KELTNER ARMED ${kcLive.direction} · ${kcCon.displayName}`,
            detail: kcBlockedByTrend ? `${kcTrendCheck.reason} · ${kcLive.reason}` : kcLive.reason,
            strikeLabel: kcCon.displayName,
            tabTarget: 'keltner',
          });
          if (!kcBlockedByTrend && soundEnabled && !options?.initialLoad) {
            playAlertSound(
              'KELTNER',
              kcLive.direction === 'CE',
              'alert',
              voiceEnabled ? `Keltner armed ${kcLive.direction}` : undefined
            );
          }
        }
      } else if (activeTab === 'keltner') {
        setArmedAlert(null);
      }

      if (kcLive.status === 'TRIGGERED') {
        if (kcBlockedByTrend) {
          const kcBlockedKey = `KC-BLOCKED|${kcLive.signalTime}|${kcLive.direction}|${liveRegime.regime}`;
          if (kcBlockedKey !== lastKcBlockedKeyRef.current) {
            lastKcBlockedKeyRef.current = kcBlockedKey;
            pushFeedItem({
              id: kcBlockedKey,
              source: 'Keltner (50,1)',
              kind: 'armed',
              direction: kcLive.direction,
              timestamp: kcLive.signalTime,
              title: `KELTNER ENTRY BLOCKED · Trend Not Matching`,
              detail: `${kcTrendCheck.reason} · ${kcLive.reason}`,
              strikeLabel: kcCon.displayName,
              tabTarget: 'keltner',
            });
          }
        } else {
          const kcSignalKey = `KC|${kcLive.signalTime}|${kcLive.direction}`;
          if (kcSignalKey !== lastKcSignalKeyRef.current) {
            lastKcSignalKeyRef.current = kcSignalKey;
            pushFeedItem({
              id: kcSignalKey,
              source: 'Keltner (50,1)',
              kind: 'entry',
              direction: kcLive.direction,
              timestamp: kcLive.signalTime,
              title: `KELTNER ENTRY · BUY ${kcCon.displayName}`,
              detail: kcLive.reason,
              strikeLabel: kcCon.displayName,
              tabTarget: 'keltner',
            });
            if (soundEnabled && !options?.initialLoad) {
              playAlertSound(
                'KELTNER',
                kcLive.direction === 'CE',
                'entry',
                voiceEnabled ? `Keltner entry ${kcLive.direction}` : undefined
              );
            }
          }
        }
      }

      // 5. Evaluate RSI(4)+WMA(21) Screener across tabs (sawtooth synth chirp)
      const rsiAtm =
        Math.round(rsiLive.entrySpot / config.strikeStep) * config.strikeStep;
      const rsiStrk =
        rsiLive.direction === 'CE'
          ? rsiAtm + RSI_STRIKE_OFFSET * config.strikeStep
          : rsiAtm - RSI_STRIKE_OFFSET * config.strikeStep;
      const rsiQ = nextChains[expIdx]?.[rsiStrk];
      const rsiLtpVal =
        rsiLive.direction === 'CE' ? rsiQ?.ceLtp ?? null : rsiQ?.peLtp ?? null;
      const rsiCon = formatFyersOptionSymbol(
        rsiLive.entrySpot,
        rsiLive.direction,
        config.strikeStep,
        RSI_STRIKE_OFFSET,
        config.lotSize,
        config.lots,
        config.estimatedAtmPremium,
        rsiLtpVal,
        expIdx,
        config.impliedVolatility,
        nextExpiries[expIdx]
      );
      const rsiTrendCheck = checkTrendAlignment(liveRegime.regime, rsiLive.direction);
      const rsiBlockedByTrend = regimeGateEnabled && !rsiTrendCheck.allowed;

      if (rsiLive.status === 'ARMED' && rsiLive.setupTriggerLevel !== null) {
        if (activeTab === 'rsi_wma') {
          const rsiRsk = calculateRsiWmaOptionRisk({
            optionEntry: rsiCon.estimatedPremium,
            entrySpot: rsiLive.entrySpot,
            candleSlSpot: rsiLive.spotSl,
            optionType: rsiLive.direction,
            optionDelta: config.optionDelta,
          });
          setArmedAlert({
            scannerName: 'RSI(4)/WMA(21)',
            direction: rsiLive.direction,
            candleTime: rsiLive.signalTime,
            triggerLevel: rsiLive.setupTriggerLevel,
            spotSl: rsiLive.spotSl,
            strikeLabel: rsiCon.displayName,
            ltp: rsiCon.estimatedPremium,
            optionSl: rsiRsk.optionSlValue,
            optionTarget: rsiRsk.optionTargetValue,
            capitalRequired: rsiCon.capitalRequired,
            blockedReason: rsiBlockedByTrend ? rsiTrendCheck.reason : undefined,
          });
        }
        const armedKey = `RSI-ARMED|${rsiLive.signalTime}|${rsiLive.direction}|${rsiBlockedByTrend ? 'BLK' : 'OK'}`;
        if (armedKey !== lastRsiArmedKeyRef.current) {
          lastRsiArmedKeyRef.current = armedKey;
          pushFeedItem({
            id: armedKey,
            source: 'RSI(4)/WMA(21)',
            kind: 'armed',
            direction: rsiLive.direction,
            timestamp: rsiLive.signalTime,
            title: rsiBlockedByTrend
              ? `RSI/WMA (1h) ENTRY BLOCKED · Trend Not Matching`
              : `RSI/WMA (1h) ARMED ${rsiLive.direction} · ${rsiCon.displayName}`,
            detail: rsiBlockedByTrend ? `${rsiTrendCheck.reason} · ${rsiLive.reason}` : rsiLive.reason,
            strikeLabel: rsiCon.displayName,
            tabTarget: 'rsi_wma',
          });
          if (!rsiBlockedByTrend && soundEnabled && !options?.initialLoad) {
            playAlertSound(
              'RSI_WMA',
              rsiLive.direction === 'CE',
              'alert',
              voiceEnabled ? `RSI WMA 1 hour armed ${rsiLive.direction}` : undefined
            );
          }
        }
      } else if (activeTab === 'rsi_wma') {
        setArmedAlert(null);
      }

      if (rsiLive.status === 'TRIGGERED') {
        if (rsiBlockedByTrend) {
          const rsiBlockedKey = `RSI-BLOCKED|${rsiLive.signalTime}|${rsiLive.direction}|${liveRegime.regime}`;
          if (rsiBlockedKey !== lastRsiBlockedKeyRef.current) {
            lastRsiBlockedKeyRef.current = rsiBlockedKey;
            pushFeedItem({
              id: rsiBlockedKey,
              source: 'RSI(4)/WMA(21)',
              kind: 'armed',
              direction: rsiLive.direction,
              timestamp: rsiLive.signalTime,
              title: `RSI/WMA (1h) ENTRY BLOCKED · Trend Not Matching`,
              detail: `${rsiTrendCheck.reason} · ${rsiLive.reason}`,
              strikeLabel: rsiCon.displayName,
              tabTarget: 'rsi_wma',
            });
          }
        } else {
          const rsiSignalKey = `RSI|${rsiLive.signalTime}|${rsiLive.direction}`;
          if (rsiSignalKey !== lastRsiSignalKeyRef.current) {
            lastRsiSignalKeyRef.current = rsiSignalKey;
            pushFeedItem({
              id: rsiSignalKey,
              source: 'RSI(4)/WMA(21)',
              kind: 'entry',
              direction: rsiLive.direction,
              timestamp: rsiLive.signalTime,
              title: `RSI/WMA (1h) ENTRY · BUY ${rsiCon.displayName}`,
              detail: rsiLive.reason,
              strikeLabel: rsiCon.displayName,
              tabTarget: 'rsi_wma',
            });
            if (soundEnabled && !options?.initialLoad) {
              playAlertSound(
                'RSI_WMA',
                rsiLive.direction === 'CE',
                'entry',
                voiceEnabled ? `RSI WMA 1 hour entry ${rsiLive.direction}` : undefined
              );
            }
          }
        }
      }

      // 6. Emit BTST (3:15 PM) ATM RSI(>70 CE / <30 PE) alerts (closing-bell strike)
      if (btstLive.status === 'ARMED' || btstLive.status === 'TRIGGERED') {
        const btstAtm =
          Math.round(btstLive.entrySpot / config.strikeStep) * config.strikeStep;
        const btstQ = nextChains[expIdx]?.[btstAtm];
        const btstLtpVal =
          btstLive.direction === 'CE' ? btstQ?.ceLtp ?? null : btstQ?.peLtp ?? null;
        const btstCon = formatFyersOptionSymbol(
          btstLive.entrySpot,
          btstLive.direction,
          config.strikeStep,
          0,
          config.lotSize,
          config.lots,
          config.estimatedAtmPremium,
          btstLtpVal,
          expIdx,
          config.impliedVolatility,
          nextExpiries[expIdx]
        );
        const btstRsk = calculateRsiWmaOptionRisk({
          optionEntry: btstCon.estimatedPremium,
          entrySpot: btstLive.entrySpot,
          candleSlSpot: btstLive.spotSl,
          optionType: btstLive.direction,
          optionDelta: config.optionDelta,
          mode: 'btst',
        });

        if (activeTab === 'btst') {
          setArmedAlert({
            scannerName: 'BTST (3:15 PM)',
            status: btstLive.status,
            rsiValue: btstLive.latestBar.rsi4,
            direction: btstLive.direction,
            candleTime: btstLive.signalTime,
            triggerLevel: btstLive.setupTriggerLevel ?? btstLive.entrySpot,
            spotSl: btstLive.spotSl,
            strikeLabel: btstCon.displayName,
            ltp: btstCon.estimatedPremium,
            optionSl: btstRsk.optionSlValue,
            optionTarget: btstRsk.optionTargetValue,
            capitalRequired: btstCon.capitalRequired,
          });
        }

        if (btstLive.status === 'ARMED') {
          const armedKey = `BTST-ARMED|${btstLive.signalTime}|${btstLive.direction}`;
          if (armedKey !== lastBtstArmedKeyRef.current) {
            lastBtstArmedKeyRef.current = armedKey;
            pushFeedItem({
              id: armedKey,
              source: 'BTST (3:15 PM)',
              kind: 'armed',
              direction: btstLive.direction,
              timestamp: btstLive.signalTime,
              title: `BTST (5m) PRE-ALERT · ${btstCon.displayName}`,
              detail: btstLive.reason,
              strikeLabel: btstCon.displayName,
              tabTarget: 'btst',
            });
            if (soundEnabled && !options?.initialLoad) {
              playAlertSound(
                'BTST',
                btstLive.direction === 'CE',
                'alert',
                voiceEnabled ? `BTST 5 minute pre-alert ${btstLive.direction}` : undefined
              );
            }
          }
        }

        if (btstLive.status === 'TRIGGERED') {
          const btstSignalKey = `BTST|${btstLive.signalTime}|${btstLive.direction}`;
          if (btstSignalKey !== lastBtstSignalKeyRef.current) {
            lastBtstSignalKeyRef.current = btstSignalKey;
            const btstOrder: AlertOrder = {
              orderId: `BTST-${Date.now().toString().slice(-6)}`,
              scannerName: 'BTST (3:15 PM)',
              timestamp: btstLive.signalTime,
              mode: config.executionMode,
              action: 'BUY',
              symbol: btstCon.symbol,
              displayName: btstCon.displayName,
              strike: btstCon.strike,
              optionType: btstLive.direction,
              quantity: btstCon.quantity,
              estPremium: btstCon.estimatedPremium,
              optionSlValue: btstRsk.optionSlValue,
              trailingSlOption: btstRsk.optionSlValue,
              highSinceEntry: btstCon.estimatedPremium,
              optionTargetValue: btstRsk.optionTargetValue,
              capitalRequired: btstCon.capitalRequired,
              spotPrice: btstLive.entrySpot,
              stopLossSpot: btstLive.spotSl,
              trailingSlSpot: btstLive.spotSl,
              targetSpot: btstLive.spotTarget,
              pnlPoints: 0,
              pnlInr: 0,
              status: 'BTST_OPEN_ALERT',
              logicReason: btstLive.reason,
            };
            setLiveAlert(btstOrder);
            pushFeedItem({
              id: btstSignalKey,
              source: 'BTST (3:15 PM)',
              kind: 'entry',
              direction: btstLive.direction,
              timestamp: btstLive.signalTime,
              title: `BTST 3:20 PM (5m) ENTRY · BUY ${btstCon.displayName}`,
              detail: btstLive.reason,
              strikeLabel: btstCon.displayName,
              tabTarget: 'btst',
            });
            if (soundEnabled && !options?.initialLoad) {
              playAlertSound(
                'BTST',
                btstLive.direction === 'CE',
                'entry',
                voiceEnabled ? `BTST 3:20 PM 5 minute entry ${btstLive.direction}` : undefined
              );
            }
          }
        }
      } else if (activeTab === 'btst') {
        setArmedAlert(null);
      }

      if (newFeedItems.length > 0) {
        setAlertFeed((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const uniqueNew = newFeedItems
            .slice()
            .reverse()
            .filter((item) => !existingIds.has(item.id));
          if (uniqueNew.length === 0) return prev;
          return [...uniqueNew, ...prev].slice(0, 20);
        });
      }
    } catch (err) {
      if (!options?.silent) {
        setSyncNotice(
          err instanceof Error
            ? `Live feed note: ${err.message}`
            : 'Unable to reach live option chain feed.'
        );
      }
    } finally {
      setSyncingLive(false);
    }
  };

  syncFnRef.current = handleSyncLiveMarket;

  useEffect(() => {
    void syncFnRef.current(DEFAULT_CONFIG.expiryWeekOffset, {
      silent: true,
      initialLoad: true,
    });
  }, []);

  useEffect(() => {
    if (
      activeTab === 'screener' ||
      activeTab === 'keltner' ||
      activeTab === 'rsi_wma' ||
      activeTab === 'btst'
    ) {
      void syncFnRef.current(undefined, { silent: true });
    }
  }, [activeTab]);

  useEffect(() => {
    const rsiSym =
      rsiScan.direction === 'CE'
        ? rsiQuote?.ceSymbol ?? null
        : rsiQuote?.peSymbol ?? null;
    const btstSym =
      btstScan.direction === 'CE'
        ? btstQuote?.ceSymbol ?? null
        : btstQuote?.peSymbol ?? null;
    const toFetch = [rsiSym, btstSym]
      .filter((s): s is string => Boolean(s))
      .filter((s) => !liveOptionCandlesBySymbol[s]?.length);
    if (toFetch.length === 0) return;
    let cancelled = false;
    fetch(
      `/api/nifty-live?expiryIndex=${config.expiryWeekOffset}&contracts=${encodeURIComponent(
        Array.from(new Set(toFetch)).join(',')
      )}`
    )
      .then((r) => r.json())
      .then((d: { ok?: boolean; optionCandlesBySymbol?: Record<string, Candle[]> }) => {
        if (!cancelled && d.ok && d.optionCandlesBySymbol) {
          setLiveOptionCandlesBySymbol((prev) => ({
            ...prev,
            ...d.optionCandlesBySymbol,
          }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [
    config.expiryWeekOffset,
    rsiScan.direction,
    rsiQuote?.ceSymbol,
    rsiQuote?.peSymbol,
    btstScan.direction,
    btstQuote?.ceSymbol,
    btstQuote?.peSymbol,
    liveOptionCandlesBySymbol,
  ]);

  useEffect(() => {
    if (!isLiveAutoScan || !marketStatus.isOpen) return;
    const id = setInterval(() => {
      void syncFnRef.current(undefined, { silent: true });
    }, 15000);
    return () => clearInterval(id);
  }, [isLiveAutoScan, marketStatus.isOpen]);

  const handleDownloadZip = () => {
    const blob = createZipBlob(
      pythonFiles.map((f) => ({
        name: `nifty50_signal_engine/${f.filename}`,
        content: f.content,
      }))
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nifty50_signal_engine.zip';
    a.click();
    URL.revokeObjectURL(url);
  };

  const todayEntryToAlertOrder = (t: TodayTradeEntry): AlertOrder => ({
    orderId: `${
      t.scannerName === 'Keltner (50,1)'
        ? 'KC'
        : t.scannerName === 'RSI(4)/WMA(21)'
          ? 'RSI'
          : t.scannerName === 'BTST (3:15 PM)'
            ? 'BTST'
            : 'EMA'
    }-T${String(t.tradeNo).padStart(2, '0')}-${t.entryTime.replace(/[^0-9A-Za-z]/g, '')}`,
    scannerName: t.scannerName,
    timestamp: t.entryTime,
    armedTime: t.armedTime,
    exitTime: t.exitTime,
    mode: config.executionMode,
    action: t.isOpen ? 'BUY' : 'EXIT',
    symbol: t.fyersSymbol,
    displayName: t.displayName,
    strike: t.strike,
    optionType: t.direction,
    quantity: t.quantity,
    estPremium: t.optionEntry,
    currentOptionPrice: t.optionCurrent,
    optionSlValue: t.optionSlValue,
    trailingSlOption: t.optionTslValue,
    highSinceEntry: Number((t.optionEntry + t.peakOptionPts).toFixed(2)),
    optionTargetValue: t.optionTargetValue,
    capitalRequired: t.capitalRequired,
    spotPrice: t.entrySpot,
    currentSpot: t.currentSpot,
    exitSpot: t.isOpen ? undefined : t.currentSpot,
    exitOptionPrice: t.isOpen ? undefined : t.optionCurrent,
    stopLossSpot: t.spotSl,
    trailingSlSpot: t.spotSl,
    targetSpot: t.spotTarget,
    spotMovedPts: t.spotMovedPts,
    riskInr: t.riskInr,
    rewardTargetInr: t.rewardTargetInr,
    pnlPoints: t.pnlPoints,
    pnlInr: t.pnlInr,
    status: t.status,
    logicReason: t.reason,
  });

  const handleSyncScannerTradesToJournal = (
    targetScanner: 'EMA+ST' | 'Keltner (50,1)' | 'RSI(4)/WMA(21)' | 'BTST (3:15 PM)',
    entries: TodayTradeEntry[]
  ) => {
    const mapped = entries
      .slice()
      .reverse()
      .map((t) => todayEntryToAlertOrder(t));
    setJournal((prev) => {
      const otherOrders = prev.filter(
        (o) =>
          (o.scannerName ?? 'EMA+ST') !== targetScanner ||
          !o.orderId.includes('-T')
      );
      return [...mapped, ...otherOrders].slice(0, 80);
    });
    setJournalTab(targetScanner);
  };

  const handleExportJournalCsv = () => {
    const activeOrders = journal.filter(
      (o) => (o.scannerName ?? 'EMA+ST') === journalTab
    );
    const headers = [
      'OrderID',
      'Scanner',
      'ArmedTime',
      'EntryTime',
      'ExitTime',
      'Mode',
      'Action',
      'Symbol',
      'Strike',
      'Type',
      'Qty',
      'OptionEntry',
      'OptionCurrentOrExit',
      'OptionInitialSL',
      'OptionTrailingSL',
      'OptionTarget',
      'CapitalRequiredINR',
      'EntrySpot',
      'CurrentOrExitSpot',
      'SpotMovedPts',
      'RiskINR',
      'TargetRewardINR',
      'PnLOptionPoints',
      'PnLINR',
      'PnLPctOfCap',
      'Status',
      'LogicReason',
    ];
    const rows = activeOrders.map((j) => {
      const pnlPct = calcCapitalPct(j.pnlInr, j.capitalRequired);
      return [
        j.orderId,
        j.scannerName ?? 'EMA+ST',
        `"${j.armedTime ?? j.timestamp}"`,
        `"${j.timestamp}"`,
        `"${j.exitTime ?? (j.action === 'BUY' ? 'Open' : '')}"`,
        j.mode,
        j.action,
        j.symbol,
        j.strike,
        j.optionType,
        j.quantity,
        j.estPremium,
        j.currentOptionPrice ?? j.exitOptionPrice ?? j.estPremium,
        j.optionSlValue,
        j.trailingSlOption,
        j.optionTargetValue,
        j.capitalRequired,
        j.spotPrice,
        j.currentSpot ?? j.exitSpot ?? j.spotPrice,
        j.spotMovedPts ?? 0,
        j.riskInr ?? 0,
        j.rewardTargetInr ?? 0,
        j.pnlPoints,
        j.pnlInr,
        pnlPct.toFixed(1),
        j.status,
        `"${j.logicReason}"`,
      ].join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${journalTab.replace(/[^a-zA-Z0-9]+/g, '_').toLowerCase()}_journal.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const triggerAlertOrder = (
    barClose: number,
    barTime: string,
    dir: 'CE' | 'PE',
    logicReason: string,
    ltpOverrideVal?: number | null,
    opts?: { playChime?: boolean },
    liveExpiryIsoOverride?: string | null
  ) => {
    const atm = Math.round(barClose / config.strikeStep) * config.strikeStep;
    const strike =
      dir === 'CE'
        ? atm + config.strikeOffset * config.strikeStep
        : atm - config.strikeOffset * config.strikeStep;
    const chainQuote = liveChainByWeek[config.expiryWeekOffset]?.[strike];
    const chainLtp =
      dir === 'CE' ? chainQuote?.ceLtp ?? null : chainQuote?.peLtp ?? null;
    const resolvedLtp =
      ltpOverrideVal !== undefined ? ltpOverrideVal : chainLtp;

    const contract = formatFyersOptionSymbol(
      barClose,
      dir,
      config.strikeStep,
      config.strikeOffset,
      config.lotSize,
      config.lots,
      config.estimatedAtmPremium,
      resolvedLtp,
      config.expiryWeekOffset,
      config.impliedVolatility,
      liveExpiryIsoOverride ?? liveExpiryByWeek[config.expiryWeekOffset]
    );
    const optLvls = calculateOptionLevels(
      contract.estimatedPremium,
      config.stopLossPoints,
      config.targetPoints
    );
    const spotMoveSl = config.stopLossPoints / Math.max(0.2, config.optionDelta);
    const spotMoveTgt = config.targetPoints / Math.max(0.2, config.optionDelta);
    const slSpot =
      dir === 'CE'
        ? Number((barClose - spotMoveSl).toFixed(2))
        : Number((barClose + spotMoveSl).toFixed(2));
    const tgtSpot =
      dir === 'CE'
        ? Number((barClose + spotMoveTgt).toFixed(2))
        : Number((barClose - spotMoveTgt).toFixed(2));

    const newOrder: AlertOrder = {
      orderId: `${config.executionMode === 'FYERS' ? 'FYR' : 'ALT'}-${Date.now().toString().slice(-6)}`,
      scannerName: 'EMA+ST',
      timestamp: barTime,
      mode: config.executionMode,
      action: 'BUY',
      symbol: contract.symbol,
      displayName: contract.displayName,
      strike: contract.strike,
      optionType: dir,
      quantity: contract.quantity,
      estPremium: contract.estimatedPremium,
      optionSlValue: optLvls.optionSlValue,
      trailingSlOption: optLvls.optionSlValue,
      highSinceEntry: contract.estimatedPremium,
      optionTargetValue: optLvls.optionTargetValue,
      capitalRequired: contract.capitalRequired,
      spotPrice: barClose,
      stopLossSpot: slSpot,
      trailingSlSpot: slSpot,
      targetSpot: tgtSpot,
      pnlPoints: 0,
      pnlInr: 0,
      status: 'OPEN_ALERT',
      logicReason,
    };

    setLiveAlert(newOrder);
    if (soundEnabled && opts?.playChime !== false) {
      playAlertSound(
        'EMA_ST',
        dir === 'CE',
        'entry',
        voiceEnabled ? `EMA SuperTrend entry ${dir}` : undefined
      );
    }
    setJournal((prev) => [newOrder, ...prev].slice(0, 40));
  };

  const handleResetSimulation = () => {
    setSyncNotice(null);
    setArmedAlert(null);
    setAlertFeed([]);
    lastEmaSignalKeyRef.current = '';
    lastKcSignalKeyRef.current = '';
    lastRsiSignalKeyRef.current = '';
    lastBtstSignalKeyRef.current = '';
    lastKcArmedKeyRef.current = '';
    lastRsiArmedKeyRef.current = '';
    lastBtstArmedKeyRef.current = '';
    lastEmaBlockedKeyRef.current = '';
    lastKcBlockedKeyRef.current = '';
    lastRsiBlockedKeyRef.current = '';
    lastTrendRegimeRef.current = '';
    lastTrendTransitionIdRef.current = '';
    void handleSyncLiveMarket(config.expiryWeekOffset);
  };

  const handleCheckFromDayFirstCandle = () => {
    const scan = scanDayFromFirstCandle(candles, config);
    const triggered = scan.dayBars.filter(
      (b) => b.isClosed !== false && (b.bullTrigger || b.bearTrigger)
    );
    if (triggered.length === 0) {
      setSyncNotice(
        'No closed 15m candle today has confirmed EMA 9/21 + SuperTrend signal yet — waiting for candle close.'
      );
      return;
    }
    for (const bar of triggered) {
      const dir: 'CE' | 'PE' = bar.bullTrigger ? 'CE' : 'PE';
      triggerAlertOrder(bar.close, bar.time, dir, bar.triggerReason);
    }
  };

  const breadcrumbLabel =
    NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'Live Screener';

  const activeJournalOrders = useMemo(
    () => journal.filter((o) => (o.scannerName ?? 'EMA+ST') === journalTab),
    [journal, journalTab]
  );

  const journalCounts = useMemo(() => {
    return {
      rsi: journal.filter((o) => (o.scannerName ?? 'EMA+ST') === 'RSI(4)/WMA(21)').length,
      btst: journal.filter((o) => (o.scannerName ?? 'EMA+ST') === 'BTST (3:15 PM)').length,
      kc: journal.filter((o) => (o.scannerName ?? 'EMA+ST') === 'Keltner (50,1)').length,
      ema: journal.filter((o) => (o.scannerName ?? 'EMA+ST') === 'EMA+ST').length,
    };
  }, [journal]);

  const journalStats = useMemo(() => {
    const totalPts = activeJournalOrders.reduce((s, o) => s + o.pnlPoints, 0);
    const totalInr = activeJournalOrders.reduce((s, o) => s + o.pnlInr, 0);
    const wins = activeJournalOrders.filter((o) => o.pnlPoints > 0).length;
    const totalRiskInr = activeJournalOrders.reduce(
      (s, o) =>
        s +
        (o.riskInr ??
          Math.max(0, (o.estPremium - o.optionSlValue) * o.quantity)),
      0
    );
    const totalRewardTargetInr = activeJournalOrders.reduce(
      (s, o) =>
        s +
        (o.rewardTargetInr ??
          Math.max(0, (o.optionTargetValue - o.estPremium) * o.quantity)),
      0
    );
    const maxCapitalInr = activeJournalOrders.reduce(
      (m, o) => Math.max(m, o.capitalRequired || 0),
      0
    );
    const rrRatio = totalRiskInr > 0 ? totalInr / totalRiskInr : 0;
    const returnPctOnCapital = calcCapitalPct(totalInr, maxCapitalInr);
    const riskPctOnCapital = calcCapitalPct(-totalRiskInr, maxCapitalInr);
    const targetPctOnCapital = calcCapitalPct(totalRewardTargetInr, maxCapitalInr);
    return {
      totalPts,
      totalInr,
      wins,
      count: activeJournalOrders.length,
      totalRiskInr,
      totalRewardTargetInr,
      maxCapitalInr,
      rrRatio,
      returnPctOnCapital,
      riskPctOnCapital,
      targetPctOnCapital,
    };
  }, [activeJournalOrders]);

  const todayDisplayDate = new Date().toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const tslGain =
    liveAlert && liveAlert.optionType === activeSide
      ? Math.max(0, liveAlert.trailingSlOption - liveAlert.optionSlValue)
      : 0;
  const activeTrailingSlDisplay = Number(
    (optionLevels.optionSlValue + tslGain).toFixed(2)
  );

  const chartSwitcher = (
    <div className="inline-flex items-center p-0.5 bg-slate-200/80 rounded-lg">
      <button
        type="button"
        onClick={() => setChartView('both')}
        className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
          chartView === 'both'
            ? 'bg-white text-slate-900 shadow-sm'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        Spot + Option
      </button>
      <button
        type="button"
        onClick={() => setChartView('option')}
        className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
          chartView === 'option'
            ? 'bg-white text-blue-700 shadow-sm'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        Option ({atmContract.strike} {activeSide})
      </button>
      <button
        type="button"
        onClick={() => setChartView('spot')}
        className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
          chartView === 'spot'
            ? 'bg-white text-slate-900 shadow-sm'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        Spot
      </button>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {mobileNavOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 z-40 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Left Sidebar (256px) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
          <span className="font-display font-bold text-base tracking-tight text-slate-900 whitespace-nowrap">
            NIFTY50 Screener
          </span>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1.5">
          <p className="font-medium text-slate-800">Today · {todayDisplayDate}</p>
          <p>Lot Size: {config.lotSize} × {config.lots} ({atmContract.quantity} Qty)</p>
          <p className="font-mono tabular-nums text-slate-600">
            Opt SL -{config.stopLossPoints}p · Step +{config.trailStepPoints}p · Tgt +{config.targetPoints}p
          </p>
          <p className="font-mono tabular-nums text-slate-900 font-semibold">
            Cap Req ₹{atmContract.capitalRequired.toLocaleString('en-IN')}
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="h-14 sm:h-16 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 sm:p-2 text-slate-600 hover:text-slate-900 rounded-md"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">
                NIFTY50 · Lot {config.lotSize} · {config.entryStartHhmm}–{config.entryEndHhmm} IST
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 truncate text-xs sm:text-sm">
                {breadcrumbLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="hidden md:inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg">
              <button
                type="button"
                onClick={() => setActiveTab('screener')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'screener'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                EMA 9/21 + ST
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('keltner')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'keltner'
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Keltner (50,1)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('rsi_wma')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'rsi_wma'
                    ? 'bg-white text-violet-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                RSI(4)/WMA(21) (1h)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('btst')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'btst'
                    ? 'bg-white text-amber-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                BTST 3:20 (5m)
              </button>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('rsi_wma')}
              className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                fyersStatus.connected
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
              title="Open Fyers API v3 connection & static IP controls"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  fyersStatus.connected ? 'bg-emerald-500' : 'bg-slate-400'
                }`}
              />
              <span className="sm:hidden">{fyersStatus.connected ? 'Fyers' : 'Fyers Off'}</span>
              <span className="hidden sm:inline">
                {fyersStatus.connected ? 'Fyers Connected' : 'Fyers Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-slate-100 text-slate-800 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden xs:inline sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-slate-700" />
                  <span className="hidden xs:inline sm:inline">Dark</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadZip}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Download Python </span>
              <span>Zip</span>
            </button>
          </div>
        </header>

        {/* Viewport Body */}
        <main className="flex-1 p-3 sm:p-5 pb-20 md:pb-6 max-w-7xl w-full mx-auto space-y-4 overflow-x-hidden">
          {(activeTab === 'screener' ||
            activeTab === 'keltner' ||
            activeTab === 'btst') && (
            <FyersConnectionCard
              compact
              status={fyersStatus}
              onRefreshStatus={() => {
                void refreshFyersStatus();
              }}
              onLogout={handleLogoutFyers}
            />
          )}

          {(activeTab === 'screener' ||
            activeTab === 'keltner' ||
            activeTab === 'rsi_wma' ||
            activeTab === 'btst') && (
            <section className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <span
                    className={`inline-flex items-center gap-1.5 font-semibold ${
                      !marketStatus.isOpen
                        ? marketStatus.isPreOpen
                          ? 'text-amber-800'
                          : 'text-red-800'
                        : 'text-slate-900'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        marketStatus.isOpen && isLiveAutoScan && liveFeedActive
                          ? 'bg-emerald-500 animate-pulse'
                          : marketStatus.isPreOpen || syncingLive
                            ? 'bg-amber-500 animate-pulse'
                            : !marketStatus.isOpen
                              ? 'bg-red-500'
                              : 'bg-slate-400'
                      }`}
                    />
                    <span>
                      {!marketStatus.isOpen
                        ? marketStatus.statusLabel
                        : isLiveAutoScan
                          ? 'LIVE NSE AUTO-SCANNER (15s)'
                          : 'LIVE SCANNER PAUSED'}
                    </span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-600">
                    {marketStatus.istTimeLabel}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="font-mono tabular-nums text-slate-700 font-semibold">
                    Spot ₹{latestBar.close.toFixed(2)}
                  </span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {!marketStatus.isOpen
                      ? marketStatus.detailText
                      : lastSyncedIst
                        ? `Last Sync: ${lastSyncedIst}`
                        : 'Syncing live NSE feed...'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsLiveAutoScan((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                      !marketStatus.isOpen
                        ? 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                        : isLiveAutoScan
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                    }`}
                  >
                    {!marketStatus.isOpen ? (
                      <>
                        <Clock className="w-3 h-3" />
                        <span>Market Closed (Paused)</span>
                      </>
                    ) : isLiveAutoScan ? (
                      <>
                        <Pause className="w-3 h-3" />
                        <span>Live Auto-Scan: ON</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3" />
                        <span>Resume 15s Scan</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSyncLiveMarket()}
                    disabled={syncingLive}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3 h-3 ${syncingLive ? 'animate-spin' : ''}`} />
                    <span>{syncingLive ? 'Refreshing...' : marketStatus.isOpen ? 'Scan Now' : 'Refresh Close'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSoundEnabled((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                      soundEnabled
                        ? 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100'
                        : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                    }`}
                    title="Toggle loud per-screener & trend-change audio alerts"
                  >
                    {soundEnabled ? (
                      <Volume2 className="w-3 h-3 text-blue-700" />
                    ) : (
                      <VolumeX className="w-3 h-3" />
                    )}
                    <span>{soundEnabled ? 'Sound ON' : 'Muted'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVoiceEnabled((v) => !v)}
                    className={`px-2 py-1 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                      voiceEnabled
                        ? 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                    title="Speak which trend or screener fired the alert"
                  >
                    {voiceEnabled ? 'Voice ON' : 'Voice OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSoundLab((v) => !v)}
                    className={`px-2 py-1 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                      showSoundLab
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                    title="Test distinct sounds for each trend shift and screener"
                  >
                    Test Alert Sounds
                  </button>
                  {alertFeed.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowAlertLog((v) => !v)}
                      className={`px-2 py-1 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                        showAlertLog
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                      }`}
                    >
                      Alerts ({alertFeed.length})
                    </button>
                  )}
                </div>
              </div>

              {showSoundLab && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-semibold text-slate-700 mr-1">
                    Preview Distinct Sounds:
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      playAlertSound(
                        'TREND_BULLISH',
                        true,
                        'entry',
                        voiceEnabled ? 'Trend alert: shifted to trending bullish' : undefined
                      )
                    }
                    className="px-2 py-1 font-semibold rounded bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
                  >
                    Trend → Bullish
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      playAlertSound(
                        'TREND_BEARISH',
                        false,
                        'entry',
                        voiceEnabled ? 'Trend alert: shifted to trending bearish' : undefined
                      )
                    }
                    className="px-2 py-1 font-semibold rounded bg-red-50 text-red-800 border border-red-200 hover:bg-red-100 cursor-pointer"
                  >
                    Trend → Bearish
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      playAlertSound(
                        'TREND_SIDEWAYS',
                        false,
                        'alert',
                        voiceEnabled ? 'Trend alert: shifted to sideways' : undefined
                      )
                    }
                    className="px-2 py-1 font-semibold rounded bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100 cursor-pointer"
                  >
                    Trend → Sideways
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() =>
                      playAlertSound(
                        'EMA_ST',
                        true,
                        'entry',
                        voiceEnabled ? 'EMA SuperTrend entry CE' : undefined
                      )
                    }
                    className="px-2 py-1 font-semibold rounded bg-white text-slate-800 border border-slate-200 hover:bg-slate-100 cursor-pointer"
                  >
                    EMA+ST (Bell)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      playAlertSound(
                        'KELTNER',
                        true,
                        'entry',
                        voiceEnabled ? 'Keltner entry CE' : undefined
                      )
                    }
                    className="px-2 py-1 font-semibold rounded bg-white text-blue-800 border border-blue-200 hover:bg-blue-50 cursor-pointer"
                  >
                    Keltner (Sonar)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      playAlertSound(
                        'RSI_WMA',
                        false,
                        'alert',
                        voiceEnabled ? 'RSI WMA armed PE' : undefined
                      )
                    }
                    className="px-2 py-1 font-semibold rounded bg-white text-violet-800 border border-violet-200 hover:bg-violet-50 cursor-pointer"
                  >
                    RSI/WMA (Synth Chirp)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      playAlertSound(
                        'BTST',
                        true,
                        'entry',
                        voiceEnabled ? 'BTST 3:20 PM 5 minute entry CE' : undefined
                      )
                    }
                    className="px-2 py-1 font-semibold rounded bg-white text-amber-800 border border-amber-200 hover:bg-amber-50 cursor-pointer"
                  >
                    BTST 3:20 (5m Bell)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      playAlertSound(
                        'DIVERGENCE',
                        false,
                        'entry',
                        voiceEnabled ? 'Index diversion alert: Nifty red, Bank Nifty green' : undefined
                      )
                    }
                    className="px-2 py-1 font-semibold rounded bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100 cursor-pointer"
                  >
                    Diversion (N vs B)
                  </button>
                </div>
              )}

              {showAlertLog && alertFeed.length > 0 && (
                <div className="rounded-lg border border-slate-200 bg-slate-50/90 p-2.5 space-y-1.5 max-h-52 overflow-y-auto">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 pb-1 border-b border-slate-200">
                    <span>Live Trend &amp; Multi-Screener Alert Feed</span>
                    <button
                      type="button"
                      onClick={() => setAlertFeed([])}
                      className="text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                  {alertFeed.map((item) => {
                    const sourceColors: Record<AlertSourceTag, string> = {
                      TREND:
                        item.kind === 'trend_bull'
                          ? 'bg-emerald-700 text-white'
                          : item.kind === 'trend_bear'
                            ? 'bg-red-700 text-white'
                            : 'bg-amber-700 text-white',
                      DIVERSION: 'bg-amber-700 text-white',
                      'EMA+ST': 'bg-slate-800 text-white',
                      'Keltner (50,1)': 'bg-blue-700 text-white',
                      'RSI(4)/WMA(21)': 'bg-violet-700 text-white',
                      'BTST (3:15 PM)': 'bg-amber-800 text-white',
                    };
                    return (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded px-2.5 py-1.5 text-[11px]"
                      >
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span
                            className={`px-1.5 py-0.5 rounded font-mono font-bold text-[10px] whitespace-nowrap ${sourceColors[item.source]}`}
                          >
                            {item.source}
                          </span>
                          <span className="font-mono text-slate-500 whitespace-nowrap">
                            {item.timestamp}
                          </span>
                          <span className="font-semibold text-slate-900">{item.title}</span>
                          <span className="text-slate-600 truncate max-w-md">{item.detail}</span>
                        </div>
                        {item.tabTarget && (
                          <button
                            type="button"
                            onClick={() => setActiveTab(item.tabTarget!)}
                            className="px-2 py-0.5 text-[10px] font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer whitespace-nowrap"
                          >
                            View Screener
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-stretch">
                <IndexDivergenceCard
                  data={indexDivergence}
                  loading={divergenceLoading}
                  error={divergenceError}
                  onRefresh={() => void fetchIndexDivergence({ silent: false })}
                />

                <MarketRegimeBanner
                  assessment={spotRegime}
                  gateEnabled={regimeGateEnabled}
                  onToggleGate={() => setRegimeGateEnabled((v) => !v)}
                  trendTransitions={todayTrendTransitions}
                />
              </div>

              <AdvanceDeclineCard
                data={advanceDecline}
                loading={adLoading}
                error={adError}
                onRefresh={() => void fetchAdvanceDecline({ silent: false })}
              />

              {alertFeed.length > 0 && (() => {
                const topAlert = alertFeed[0];
                const sourceColors: Record<AlertSourceTag, string> = {
                  TREND:
                    topAlert.kind === 'trend_bull'
                      ? 'bg-emerald-700 text-white'
                      : topAlert.kind === 'trend_bear'
                        ? 'bg-red-700 text-white'
                        : 'bg-amber-700 text-white',
                  DIVERSION: 'bg-amber-700 text-white',
                  'EMA+ST': 'bg-slate-900 text-white',
                  'Keltner (50,1)': 'bg-blue-700 text-white',
                  'RSI(4)/WMA(21)': 'bg-violet-700 text-white',
                  'BTST (3:15 PM)': 'bg-amber-800 text-white',
                };
                return (
                  <div className="rounded-lg border border-slate-300 bg-white px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <BellRing className="w-3.5 h-3.5 text-slate-700 shrink-0" />
                      <span className="text-[11px] font-semibold text-slate-500 uppercase">
                        Latest Alert:
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-mono font-bold text-[11px] whitespace-nowrap ${sourceColors[topAlert.source]}`}
                      >
                        {topAlert.source}
                      </span>
                      <span className="font-bold text-slate-900">{topAlert.title}</span>
                      <span className="font-mono text-[11px] text-slate-500">
                        ({topAlert.timestamp})
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {topAlert.tabTarget && topAlert.tabTarget !== activeTab && (
                        <button
                          type="button"
                          onClick={() => setActiveTab(topAlert.tabTarget!)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded cursor-pointer whitespace-nowrap"
                        >
                          Open {topAlert.source}
                        </button>
                      )}
                      {alertFeed.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setShowAlertLog((v) => !v)}
                          className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer whitespace-nowrap"
                        >
                          {showAlertLog ? 'Hide History' : `All (${alertFeed.length})`}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              {activeTab === 'screener' ? (
                (() => {
                  const emaTrendCheck = checkTrendAlignment(
                    spotRegime.regime,
                    emaVerdict.direction
                  );
                  const emaBlockedByRegime =
                    regimeGateEnabled &&
                    (spotRegime.regime === 'SIDEWAYS_NO_TRADE' || !emaTrendCheck.allowed);

                  return (
                    <div
                      className={`rounded-lg border p-3 text-left ${
                        emaBlockedByRegime
                          ? 'bg-amber-50/70 border-amber-300'
                          : emaVerdict.status === 'BUY_CE'
                            ? 'bg-emerald-50/70 border-emerald-300'
                            : emaVerdict.status === 'BUY_PE'
                              ? 'bg-red-50/70 border-red-300'
                              : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                          Selected Scanner · EMA 9/21 + Dual SuperTrend (21,1 &amp; 14,2)
                        </span>
                        <span
                          className={`px-2.5 py-0.5 text-xs font-mono font-bold rounded ${
                            emaBlockedByRegime
                              ? 'bg-amber-700 text-white'
                              : emaVerdict.status === 'BUY_CE'
                                ? 'bg-emerald-700 text-white'
                                : emaVerdict.status === 'BUY_PE'
                                  ? 'bg-red-700 text-white'
                                  : emaVerdict.pendingClose
                                    ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                    : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {emaBlockedByRegime
                            ? 'ENTRY BLOCKED · TREND NOT MATCHING'
                            : emaVerdict.status === 'BUY_CE'
                              ? `BUY ${atmContract.strike} CE`
                              : emaVerdict.status === 'BUY_PE'
                                ? `BUY ${atmContract.strike} PE`
                                : emaVerdict.pendingClose
                                  ? 'WAIT · CANDLE NOT CLOSED'
                                  : 'WAIT · NO SIGNAL'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5">
                        <p className="text-xs font-mono tabular-nums text-slate-800 font-semibold">
                          {atmContract.displayName} · LTP ₹{atmContract.estimatedPremium.toFixed(2)} · Cap ₹
                          {atmContract.capitalRequired.toLocaleString('en-IN')} · SL (-{config.stopLossPoints}p /{' '}
                          {formatSignedPct(
                            calcCapitalPct(optionLevels.optionSlValue - atmContract.estimatedPremium, atmContract.estimatedPremium)
                          )}
                          ) ₹{optionLevels.optionSlValue.toFixed(2)} · T1 (+{config.breakevenTriggerPoints}p /{' '}
                          {formatSignedPct(
                            calcCapitalPct(config.breakevenTriggerPoints, atmContract.estimatedPremium)
                          )}
                          ) ₹{(atmContract.estimatedPremium + config.breakevenTriggerPoints).toFixed(2)} · T2 (+{config.targetPoints}p /{' '}
                          {formatSignedPct(
                            calcCapitalPct(optionLevels.optionTargetValue - atmContract.estimatedPremium, atmContract.estimatedPremium)
                          )}
                          ) ₹{optionLevels.optionTargetValue.toFixed(2)}
                        </p>
                        <CopyStrikeButton copyText={atmContract.displayName} />
                      </div>
                      <p className="text-[11px] text-slate-600 truncate mt-1">
                        {emaVerdict.signalTime} ·{' '}
                        {emaBlockedByRegime
                          ? `${emaTrendCheck.reason} · ${spotRegime.reasonSummary}`
                          : emaVerdict.reason}
                      </p>
                      <p className="text-[11px] font-medium text-slate-700 mt-1">
                        Intraday moving-average and dual SuperTrend trend-following scanner for NIFTY ATM options.
                      </p>
                    </div>
                  );
                })()
              ) : activeTab === 'keltner' ? (
                (() => {
                  const kcTrendCheck = checkTrendAlignment(
                    spotRegime.regime,
                    kcScan.direction
                  );
                  const kcBlockedByRegime =
                    regimeGateEnabled &&
                    (spotRegime.regime === 'SIDEWAYS_NO_TRADE' ||
                      (kcScan.status !== 'WAIT' && !kcTrendCheck.allowed));
                  return (
                    <div
                      className={`rounded-lg border p-3 text-left ${
                        kcBlockedByRegime
                          ? 'bg-amber-50/70 border-amber-300'
                          : kcScan.status === 'TRIGGERED' && kcScan.direction === 'CE'
                            ? 'bg-emerald-50/70 border-emerald-300'
                            : kcScan.status === 'TRIGGERED' && kcScan.direction === 'PE'
                              ? 'bg-red-50/70 border-red-300'
                              : kcScan.status === 'ARMED'
                                ? 'bg-blue-50/70 border-blue-300'
                                : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                          Selected Scanner · Keltner ({config.kcPeriod},{config.kcMult}) + Volume
                        </span>
                        <span
                          className={`px-2.5 py-0.5 text-xs font-mono font-bold rounded ${
                            kcBlockedByRegime
                              ? 'bg-amber-700 text-white'
                              : kcScan.status === 'TRIGGERED' && kcScan.direction === 'CE'
                                ? 'bg-emerald-700 text-white'
                                : kcScan.status === 'TRIGGERED' && kcScan.direction === 'PE'
                                  ? 'bg-red-700 text-white'
                                  : kcScan.status === 'ARMED'
                                    ? 'bg-blue-700 text-white'
                                    : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {kcBlockedByRegime
                            ? 'ENTRY BLOCKED · TREND NOT MATCHING'
                            : kcScan.status === 'TRIGGERED'
                              ? `BUY ${kcContract.strike} ${kcScan.direction}`
                              : kcScan.status === 'ARMED'
                                ? `ARMED ${kcContract.strike} ${kcScan.direction}`
                                : 'WAIT · INSIDE KC'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5">
                        <p className="text-xs font-mono tabular-nums text-slate-800 font-semibold">
                          {kcContract.displayName} · LTP ₹{kcContract.estimatedPremium.toFixed(2)} · Cap ₹
                          {kcContract.capitalRequired.toLocaleString('en-IN')} · SL(KC Mid){' '}
                          ₹{kcVerdictRisk.optionSlValue.toFixed(2)} (
                          {formatSignedPct(
                            calcCapitalPct(kcVerdictRisk.optionSlValue - kcContract.estimatedPremium, kcContract.estimatedPremium)
                          )}
                          ) · 1:2 Tgt ₹{kcVerdictRisk.optionTargetValue.toFixed(2)} (
                          {formatSignedPct(
                            calcCapitalPct(kcVerdictRisk.optionTargetValue - kcContract.estimatedPremium, kcContract.estimatedPremium)
                          )}
                          )
                        </p>
                        <CopyStrikeButton copyText={kcContract.displayName} />
                      </div>
                      <p className="text-[11px] text-slate-600 truncate mt-1">
                        {kcScan.signalTime} ·{' '}
                        {kcBlockedByRegime
                          ? `${kcTrendCheck.reason} · ${spotRegime.reasonSummary}`
                          : kcScan.reason}
                      </p>
                      <p className="text-[11px] font-medium text-slate-700 mt-1">
                        Intraday volatility-channel breakout scanner with volume confirmation for NIFTY ATM options.
                      </p>
                    </div>
                  );
                })()
              ) : activeTab === 'rsi_wma' ? (
                (() => {
                  const rsiTrendCheck = checkTrendAlignment(
                    spotRegime.regime,
                    rsiScan.direction
                  );
                  const rsiBlockedByRegime =
                    regimeGateEnabled &&
                    (spotRegime.regime === 'SIDEWAYS_NO_TRADE' ||
                      (rsiScan.status !== 'WAIT' && !rsiTrendCheck.allowed));
                  return (
                    <div
                      className={`rounded-lg border p-3 text-left ${
                        rsiBlockedByRegime
                          ? 'bg-amber-50/70 border-amber-300'
                          : rsiScan.status === 'TRIGGERED' && rsiScan.direction === 'CE'
                            ? 'bg-emerald-50/70 border-emerald-300'
                            : rsiScan.status === 'TRIGGERED' && rsiScan.direction === 'PE'
                              ? 'bg-red-50/70 border-red-300'
                              : rsiScan.status === 'ARMED'
                                ? 'bg-blue-50/70 border-blue-300'
                                : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                          Selected Scanner · RSI({config.rsiPeriod}) + WMA({config.rsiWmaPeriod}) Oscillator (1h)
                        </span>
                        <span
                          className={`px-2.5 py-0.5 text-xs font-mono font-bold rounded ${
                            rsiBlockedByRegime
                              ? 'bg-amber-700 text-white'
                              : rsiScan.status === 'TRIGGERED' && rsiScan.direction === 'CE'
                                ? 'bg-emerald-700 text-white'
                                : rsiScan.status === 'TRIGGERED' && rsiScan.direction === 'PE'
                                  ? 'bg-red-700 text-white'
                                  : rsiScan.status === 'ARMED'
                                    ? 'bg-blue-700 text-white'
                                    : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {rsiBlockedByRegime
                            ? 'ENTRY BLOCKED · TREND NOT MATCHING'
                            : rsiScan.status === 'TRIGGERED'
                              ? `BUY ${rsiContract.strike} ${rsiScan.direction}`
                              : rsiScan.status === 'ARMED'
                                ? `ARMED ${rsiContract.strike} ${rsiScan.direction}`
                                : 'WAIT · NO CROSS'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5">
                        <p className="text-xs font-mono tabular-nums text-slate-800 font-semibold">
                          {rsiContract.displayName} · Live Chain LTP ₹{rsiContract.estimatedPremium.toFixed(2)} · Cap ₹
                          {rsiContract.capitalRequired.toLocaleString('en-IN')} · SL ₹
                          {rsiVerdictRisk.optionSlValue.toFixed(2)} (
                          {formatSignedPct(
                            calcCapitalPct(rsiVerdictRisk.optionSlValue - rsiContract.estimatedPremium, rsiContract.estimatedPremium)
                          )}
                          ) · 1:3 Tgt ₹{rsiVerdictRisk.optionTargetValue.toFixed(2)} (
                          {formatSignedPct(
                            calcCapitalPct(rsiVerdictRisk.optionTargetValue - rsiContract.estimatedPremium, rsiContract.estimatedPremium)
                          )}
                          )
                        </p>
                        <CopyStrikeButton copyText={rsiContract.displayName} />
                      </div>
                      <p className="text-[11px] text-slate-600 truncate mt-1">
                        {rsiScan.signalTime} ·{' '}
                        {rsiBlockedByRegime
                          ? `${rsiTrendCheck.reason} · ${spotRegime.reasonSummary}`
                          : rsiScan.reason}
                      </p>
                      <p className="text-[11px] font-medium text-slate-700 mt-1">
                        1-hour spot armed candle → ATM+{RSI_STRIKE_OFFSET} CE / ATM-{RSI_STRIKE_OFFSET} PE Option VWAP (±₹2) touch entry [spot ignored].
                      </p>
                    </div>
                  );
                })()
              ) : (
                <div
                  className={`rounded-lg border p-3 text-left ${
                    btstScan.status === 'TRIGGERED' && btstScan.direction === 'CE'
                      ? 'bg-emerald-50/70 border-emerald-300'
                      : btstScan.status === 'TRIGGERED' && btstScan.direction === 'PE'
                        ? 'bg-red-50/70 border-red-300'
                        : btstScan.status === 'ARMED'
                          ? 'bg-amber-50/70 border-amber-300'
                          : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      Selected Scanner · BTST (3:20 PM · 5m) ATM
                    </span>
                    <span
                      className={`px-2.5 py-0.5 text-xs font-mono font-bold rounded ${
                        btstScan.status === 'TRIGGERED' && btstScan.direction === 'CE'
                          ? 'bg-emerald-700 text-white'
                          : btstScan.status === 'TRIGGERED' && btstScan.direction === 'PE'
                            ? 'bg-red-700 text-white'
                            : btstScan.status === 'ARMED'
                              ? 'bg-amber-700 text-white'
                              : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {btstScan.status === 'TRIGGERED'
                        ? `BTST BUY ATM ${btstContract.strike} ${btstScan.direction}`
                        : btstScan.status === 'ARMED'
                          ? `PRE-ARMED ATM ${btstContract.strike} ${btstScan.direction}`
                          : 'WAIT · 3:20 PM (5m) WINDOW'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-1.5">
                    <p className="text-xs font-mono tabular-nums text-slate-800 font-semibold">
                      ATM: {btstContract.displayName} · LTP ₹{btstContract.estimatedPremium.toFixed(2)} · Cap ₹
                      {btstContract.capitalRequired.toLocaleString('en-IN')} · SL ₹
                      {btstVerdictRisk.optionSlValue.toFixed(2)} (
                      {formatSignedPct(
                        calcCapitalPct(btstVerdictRisk.optionSlValue - btstContract.estimatedPremium, btstContract.estimatedPremium)
                      )}
                      ) · 1:2 Tgt ₹{btstVerdictRisk.optionTargetValue.toFixed(2)} (
                      {formatSignedPct(
                        calcCapitalPct(btstVerdictRisk.optionTargetValue - btstContract.estimatedPremium, btstContract.estimatedPremium)
                      )}
                      )
                    </p>
                    <CopyStrikeButton copyText={btstContract.displayName} />
                  </div>
                  <p className="text-[11px] text-slate-600 truncate mt-1">
                    {btstScan.windowLabel} · {btstScan.signalTime} · {btstScan.reason}
                  </p>
                  <p className="text-[11px] font-medium text-slate-700 mt-1">
                    Closing-window overnight momentum scanner for NIFTY ATM options.
                  </p>
                </div>
              )}

              {armedAlert && (
                <div
                  className={`rounded-lg border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                    armedAlert.blockedReason
                      ? 'border-amber-400 bg-amber-50'
                      : armedAlert.scannerName === 'BTST (3:15 PM)' &&
                          armedAlert.status === 'TRIGGERED'
                        ? armedAlert.direction === 'CE'
                          ? 'border-emerald-400 bg-emerald-50'
                          : 'border-red-400 bg-red-50'
                        : 'border-blue-300 bg-blue-50'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <BellRing
                      className={`w-4 h-4 shrink-0 animate-pulse ${
                        armedAlert.blockedReason
                          ? 'text-amber-700'
                          : armedAlert.scannerName === 'BTST (3:15 PM)' &&
                              armedAlert.status === 'TRIGGERED'
                            ? armedAlert.direction === 'CE'
                              ? 'text-emerald-700'
                              : 'text-red-700'
                            : 'text-blue-700'
                      }`}
                    />
                    <span className="font-bold text-slate-950">
                      {armedAlert.blockedReason
                        ? `ENTRY BLOCKED — TREND NOT MATCHING (${armedAlert.scannerName} · ${armedAlert.candleTime}):`
                        : armedAlert.scannerName === 'BTST (3:15 PM)'
                          ? armedAlert.status === 'TRIGGERED'
                            ? `BTST 3:20 PM (5m) ALERT FORMED (${armedAlert.candleTime}):`
                            : `BTST 3:20 PM (5m) PRE-ALERT (${armedAlert.candleTime}):`
                          : `ARMED CANDLE ALERT (${armedAlert.scannerName} · ${armedAlert.candleTime}):`}
                    </span>
                    <span className="text-slate-900">
                      {armedAlert.blockedReason ? (
                        <>
                          {armedAlert.blockedReason} · Watching{' '}
                          <strong>{armedAlert.strikeLabel}</strong>
                        </>
                      ) : armedAlert.scannerName === 'BTST (3:15 PM)' ? (
                        <>
                          RSI({config.rsiPeriod}){' '}
                          {armedAlert.rsiValue !== undefined
                            ? armedAlert.rsiValue.toFixed(1)
                            : ''}{' '}
                          {armedAlert.direction === 'CE' ? '> 70 (ATM CE)' : '< 30 (ATM PE)'} — place{' '}
                          <strong>{armedAlert.strikeLabel}</strong> after 3:20 PM (5m) without waiting for H/L break
                        </>
                      ) : armedAlert.scannerName === 'RSI(4)/WMA(21)' ? (
                        <>
                          Watch <strong>{armedAlert.strikeLabel}</strong> for Option VWAP touch (±₹2) [spot breakout ignored]
                        </>
                      ) : (
                        <>
                          Take <strong>{armedAlert.strikeLabel}</strong> when Spot breaks{' '}
                          <strong className="font-mono">
                            {armedAlert.direction === 'CE' ? 'HIGH >' : 'LOW <'}{' '}
                            {armedAlert.triggerLevel.toFixed(1)}
                          </strong>
                        </>
                      )}
                    </span>
                    <CopyStrikeButton copyText={armedAlert.strikeLabel} />
                  </div>
                  <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-[11px]">
                    <span>LTP ₹{armedAlert.ltp.toFixed(2)}</span>
                    <span>Cap ₹{armedAlert.capitalRequired.toLocaleString('en-IN')}</span>
                    <span className="text-red-700 font-semibold">
                      SL ₹{armedAlert.optionSl.toFixed(2)} (
                      {formatSignedPct(calcCapitalPct(armedAlert.optionSl - armedAlert.ltp, armedAlert.ltp))})
                    </span>
                    <span className="text-emerald-700 font-semibold">
                      {armedAlert.scannerName === 'RSI(4)/WMA(21)' ? '1:3 Tgt' : '1:2 Tgt'} ₹
                      {armedAlert.optionTarget.toFixed(2)} (
                      {formatSignedPct(calcCapitalPct(armedAlert.optionTarget - armedAlert.ltp, armedAlert.ltp))})
                    </span>
                  </div>
                </div>
              )}

              {activeTab !== 'btst' &&
                (btstScan.status === 'TRIGGERED' || btstScan.status === 'ARMED') && (
                  <div
                    className={`rounded-lg border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                      btstScan.status === 'TRIGGERED'
                        ? btstScan.direction === 'CE'
                          ? 'border-emerald-400 bg-emerald-50'
                          : 'border-red-400 bg-red-50'
                        : 'border-amber-300 bg-amber-50'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <BellRing
                        className={`w-4 h-4 shrink-0 animate-pulse ${
                          btstScan.status === 'TRIGGERED'
                            ? btstScan.direction === 'CE'
                              ? 'text-emerald-700'
                              : 'text-red-700'
                            : 'text-amber-700'
                        }`}
                      />
                      <span className="font-bold text-slate-950">
                        {btstScan.status === 'TRIGGERED'
                          ? `BTST 3:20 PM (5m) ALERT FORMED (${btstScan.signalTime}):`
                          : `BTST 3:20 PM (5m) PRE-ALERT (${btstScan.signalTime}):`}
                      </span>
                      <span className="text-slate-900">
                        RSI({config.rsiPeriod}) = {btstScan.latestBar.rsi4.toFixed(1)}{' '}
                        {btstScan.direction === 'CE' ? '> 70' : '< 30'} → BUY ATM{' '}
                        <strong>{btstContract.displayName}</strong>
                      </span>
                      <CopyStrikeButton copyText={btstContract.displayName} />
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('btst')}
                      className="px-2.5 py-1 text-[11px] font-semibold text-white bg-slate-900 rounded hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      Open BTST Scanner
                    </button>
                  </div>
                )}
            </section>
          )}

          {activeTab === 'screener' && (
            <>
              {/* 1. TOP: Today's Trading Day Timeline (From 09:15 Candle) */}
              <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Today&apos;s Trading Day Timeline (From 09:15 Candle · {todayScan.dayPrefix})
                    </h2>
                    <p className="text-xs text-slate-500">
                      {todayScan.dayBars.length} candles scanned · <span className="font-semibold text-emerald-700">ALERT</span> = Fresh Entry Trigger · <span className="font-semibold text-slate-700">HOLD</span> = Trend Active (Keep Entry) · WAIT = No Alignment
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCheckFromDayFirstCandle}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <BellRing className="w-3.5 h-3.5" />
                      <span>Check 09:15 Signal</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSyncLiveMarket()}
                      disabled={syncingLive}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncingLive ? 'animate-spin' : ''}`} />
                      <span>{syncingLive ? 'Syncing...' : 'Sync Live Market'}</span>
                    </button>
                  </div>
                </div>

                <div className="max-h-[260px] overflow-y-auto divide-y divide-slate-100 text-xs">
                  {todayScan.dayBars
                    .slice()
                    .reverse()
                    .map((b) => {
                      const isTrig = b.bullTrigger || b.bearTrigger;
                      const rowSide: 'CE' | 'PE' = b.bullTrigger ? 'CE' : 'PE';
                      const rowAtm = Math.round(b.close / config.strikeStep) * config.strikeStep;
                      const rowStrike =
                        rowSide === 'CE'
                          ? rowAtm + config.strikeOffset * config.strikeStep
                          : rowAtm - config.strikeOffset * config.strikeStep;
                      const rowQuote = liveChainByWeek[config.expiryWeekOffset]?.[rowStrike];
                      const rowChainLtp =
                        rowSide === 'CE' ? rowQuote?.ceLtp ?? null : rowQuote?.peLtp ?? null;
                      const rowContract = isTrig
                        ? formatFyersOptionSymbol(
                            b.close,
                            rowSide,
                            config.strikeStep,
                            config.strikeOffset,
                            config.lotSize,
                            config.lots,
                            config.estimatedAtmPremium,
                            rowChainLtp,
                            config.expiryWeekOffset,
                            config.impliedVolatility,
                            liveExpiryByWeek[config.expiryWeekOffset]
                          )
                        : null;
                      const rowLevels = rowContract
                        ? calculateOptionLevels(
                            rowContract.estimatedPremium,
                            config.stopLossPoints,
                            config.targetPoints
                          )
                        : null;

                      return (
                        <div
                          key={b.time}
                          className={`px-4 py-2 flex items-center justify-between gap-3 ${
                            isTrig ? 'bg-blue-50/60' : ''
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 font-mono tabular-nums">
                              <span className="font-semibold text-slate-900">{b.time}</span>
                              <span className="text-slate-500">Spot {b.close.toFixed(1)}</span>
                              {!b.isClosed && (
                                <span className="text-amber-700 font-semibold">
                                  Forming
                                </span>
                              )}
                              {b.isDayFirstCandle && (
                                <span className="text-blue-700 font-semibold">
                                  1st Candle
                                </span>
                              )}
                            </div>
                            <p className="text-slate-600 truncate mt-0.5">{b.triggerReason}</p>
                            {rowContract && rowLevels && (
                              <p className="font-mono tabular-nums text-[11px] text-slate-700 mt-0.5">
                                {rowStrike} {rowSide} · Entry ₹{rowContract.estimatedPremium.toFixed(2)} ·{' '}
                                <span className="text-red-700 font-semibold">
                                  SL ₹{rowLevels.optionSlValue.toFixed(2)}
                                </span>{' '}
                                ·{' '}
                                <span className="text-emerald-700 font-semibold">
                                  Tgt ₹{rowLevels.optionTargetValue.toFixed(2)}
                                </span>
                              </p>
                            )}
                          </div>
                          <span
                            className={`font-mono font-bold shrink-0 ${
                              !b.isClosed
                                ? 'text-amber-700'
                                : b.bullTrigger
                                  ? 'text-emerald-700'
                                  : b.bearTrigger
                                    ? 'text-red-700'
                                    : b.bullAligned
                                      ? 'text-emerald-600'
                                      : b.bearAligned
                                        ? 'text-red-600'
                                        : 'text-slate-400'
                            }`}
                          >
                            {!b.isClosed
                              ? 'FORMING · WAIT'
                              : b.bullTrigger
                                ? 'ALERT CE'
                                : b.bearTrigger
                                  ? 'ALERT PE'
                                  : b.bullAligned
                                    ? 'HOLD CE'
                                    : b.bearAligned
                                      ? 'HOLD PE'
                                      : 'WAIT'}
                          </span>
                        </div>
                      );
                    })}
                </div>
              </section>

              {/* 2. Option Strike Information (Read-Only Live Option Chain + Aligned Current & Next Expiry) */}
              <section
                className={`rounded-xl border p-4 space-y-3.5 ${
                  activeSide === 'CE'
                    ? 'bg-emerald-50/70 border-emerald-300'
                    : 'bg-red-50/70 border-red-300'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-slate-600">
                      Option Strike Information · Live Scanner{' '}
                      <span className="font-mono font-bold text-slate-900">
                        {emaVerdict.status === 'WAIT'
                          ? `WAIT (${latestBar.time})`
                          : `${emaVerdict.status.replace('_', ' ')} (${emaVerdict.signalTime})`}
                      </span>
                      <span className="mx-1.5 text-slate-400">·</span>
                      <span className="text-slate-700">{emaVerdict.reason}</span>
                    </p>
                    <div className="flex flex-wrap items-center gap-2 mt-0.5">
                      <h2
                        className={`text-xl sm:text-2xl font-extrabold tracking-tight ${
                          emaVerdict.status === 'WAIT'
                            ? 'text-slate-900'
                            : activeSide === 'CE'
                              ? 'text-emerald-900'
                              : 'text-red-900'
                        }`}
                      >
                        {emaVerdict.status === 'WAIT'
                          ? `WATCH ${atmContract.displayName}`
                          : `BUY ${atmContract.displayName}`}{' '}
                        · {atmContract.expiryInfo.expiryLabel} ({atmContract.expiryInfo.dteLabel})
                      </h2>
                      <CopyStrikeButton
                        copyText={atmContract.displayName}
                        label={`Copy ${atmContract.displayName}`}
                        variant="dark"
                        size="sm"
                      />
                    </div>
                  </div>

                  {/* One-Click Copy Strike & Broker Symbol */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyBrokerText('strike', atmContract.displayName)
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {copiedType === 'strike' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {copiedType === 'strike'
                          ? `Copied ${atmContract.displayName}!`
                          : `Copy Strike: ${atmContract.displayName}`}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyBrokerText('symbol', atmContract.symbol)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-mono font-bold text-blue-900 bg-white border border-blue-300 rounded-lg hover:bg-blue-50 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {copiedType === 'symbol' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {copiedType === 'symbol' ? 'Copied Symbol!' : atmContract.symbol}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Aligned Current Expiry & Next Expiry Selector */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setConfig((c) => ({ ...c, expiryWeekOffset: 0 }));
                      if (!liveChainByWeek[0]) {
                        void handleSyncLiveMarket(0);
                      }
                    }}
                    className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      config.expiryWeekOffset === 0
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div>
                      <p
                        className={`text-[11px] font-semibold uppercase tracking-wide ${
                          config.expiryWeekOffset === 0 ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        Current Weekly Expiry
                      </p>
                      <p className="text-sm font-bold font-mono tabular-nums mt-0.5">
                        {currentWeekPreview.expiryInfo.expiryLabel} · {currentWeekPreview.expiryInfo.dteLabel}
                      </p>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <p className="text-sm font-extrabold">
                        ₹{currentWeekPreview.estimatedPremium.toFixed(2)}
                      </p>
                      <p
                        className={`text-[11px] ${
                          config.expiryWeekOffset === 0 ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {currentWeekPreview.strike} {activeSide}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setConfig((c) => ({ ...c, expiryWeekOffset: 1 }));
                      if (!liveChainByWeek[1]) {
                        void handleSyncLiveMarket(1);
                      }
                    }}
                    className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      config.expiryWeekOffset === 1
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div>
                      <p
                        className={`text-[11px] font-semibold uppercase tracking-wide ${
                          config.expiryWeekOffset === 1 ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        Next Weekly Expiry
                      </p>
                      <p className="text-sm font-bold font-mono tabular-nums mt-0.5">
                        {nextWeekPreview.expiryInfo.expiryLabel} · {nextWeekPreview.expiryInfo.dteLabel}
                      </p>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <p className="text-sm font-extrabold">
                        ₹{nextWeekPreview.estimatedPremium.toFixed(2)}
                      </p>
                      <p
                        className={`text-[11px] ${
                          config.expiryWeekOffset === 1 ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {nextWeekPreview.strike} {activeSide}
                      </p>
                    </div>
                  </button>
                </div>

                {syncNotice && (
                  <p className="text-xs font-medium text-slate-700 bg-white/80 border border-slate-200 rounded-md px-3 py-1.5">
                    {syncNotice}
                  </p>
                )}

                {/* Read-Only KPI Cards Derived Strictly from Live Option Chain */}
                {(() => {
                  const emaRiskInr = Math.round(
                    Math.max(0, atmContract.estimatedPremium - optionLevels.optionSlValue) *
                      atmContract.quantity
                  );
                  const emaSlPct = calcCapitalPct(
                    optionLevels.optionSlValue - atmContract.estimatedPremium,
                    atmContract.estimatedPremium
                  );
                  const emaT1Pct = calcCapitalPct(
                    config.breakevenTriggerPoints,
                    atmContract.estimatedPremium
                  );
                  const emaT2Pct = calcCapitalPct(
                    optionLevels.optionTargetValue - atmContract.estimatedPremium,
                    atmContract.estimatedPremium
                  );
                  const emaT1LockPct = calcCapitalPct(
                    Math.max(0, config.breakevenTriggerPoints - config.trailStepPoints),
                    atmContract.estimatedPremium
                  );
                  const emaT2LockPct = calcCapitalPct(
                    config.targetLockPoints,
                    atmContract.estimatedPremium
                  );
                  return (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
                      <div className="bg-white border border-slate-200 rounded-lg p-3">
                        <p className="text-xs font-medium text-slate-500">ATM Strike Price</p>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5">
                          <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-blue-700">
                            {atmContract.strike} {activeSide}
                          </p>
                          <CopyStrikeButton copyText={atmContract.displayName} />
                        </div>
                        <p className="text-xs font-mono text-slate-600">
                          {atmContract.expiryInfo.expiryLabel} · Spot {spotTradeLevels.entryPrice.toFixed(2)}
                        </p>
                      </div>

                      <div className="bg-white border border-blue-200 rounded-lg p-3">
                        <p className="text-xs font-medium text-slate-500">
                          Live Option LTP
                        </p>
                        <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-slate-900 mt-0.5">
                          ₹{atmContract.estimatedPremium.toFixed(2)}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500 truncate">
                          {liveMatchedLtp
                            ? `Live NSE Feed · ${atmContract.expiryInfo.expiryLabel}`
                            : liveFeedActive
                              ? 'Weekly BS Fallback'
                              : 'Syncing live option LTP...'}
                        </p>
                      </div>

                      <div className="bg-white border border-slate-200 rounded-lg p-3">
                        <p className="text-xs font-medium text-slate-500">Capital Required</p>
                        <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-slate-900 mt-0.5">
                          ₹{atmContract.capitalRequired.toLocaleString('en-IN')}
                        </p>
                        <p className="text-xs font-mono text-slate-600">
                          {atmContract.quantity} Qty (Lot {config.lotSize})
                        </p>
                      </div>

                      <div className="bg-white border border-red-200 rounded-lg p-3">
                        <p className="text-xs font-semibold text-red-700">
                          SL Value (-{config.stopLossPoints}p · {formatSignedPct(emaSlPct)})
                        </p>
                        <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-red-700 mt-0.5">
                          ₹{optionLevels.optionSlValue.toFixed(2)}
                        </p>
                        <p className="text-[11px] font-mono text-slate-600">
                          Max Risk -₹{emaRiskInr.toLocaleString('en-IN')} ({formatSignedPct(emaSlPct)} Cap)
                        </p>
                        {activeTrailingSlDisplay > optionLevels.optionSlValue && (
                          <p className="text-[11px] font-mono font-semibold text-amber-700">
                            Active TSL: ₹{activeTrailingSlDisplay.toFixed(2)} (
                            {formatSignedPct(
                              calcCapitalPct(activeTrailingSlDisplay - atmContract.estimatedPremium, atmContract.estimatedPremium)
                            )}
                            )
                          </p>
                        )}
                      </div>

                      <div className="bg-white border border-emerald-200 rounded-lg p-3 col-span-2 sm:col-span-2 lg:col-span-1">
                        <p className="text-xs font-semibold text-emerald-700">
                          T1 ({formatSignedPct(emaT1Pct)}) / T2 ({formatSignedPct(emaT2Pct)})
                        </p>
                        <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-emerald-700 mt-0.5">
                          ₹{(atmContract.estimatedPremium + config.breakevenTriggerPoints).toFixed(2)} / ₹{optionLevels.optionTargetValue.toFixed(2)}
                        </p>
                        <p className="text-[11px] font-mono text-slate-600">
                          T1 Lock {formatSignedPct(emaT1LockPct)} · T2 Lock {formatSignedPct(emaT2LockPct)} Cap
                        </p>
                      </div>
                    </div>
                  );
                })()}
              </section>

              {/* Today's Entries, Dynamic TSL & Live P&L Status */}
              <TodayTradesPnLCard
                scannerName="EMA+ST"
                trades={emaTodayTrades}
                onSyncToJournal={() =>
                  handleSyncScannerTradesToJournal('EMA+ST', emaTodayTrades)
                }
                onOpenSeparateJournal={() => {
                  setJournalTab('EMA+ST');
                  setActiveTab('journal');
                }}
              />

              {/* 3. Compact Live Scanner Controls */}
              <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsLiveAutoScan((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      isLiveAutoScan
                        ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {isLiveAutoScan ? (
                      <>
                        <Pause className="w-3.5 h-3.5" />
                        <span>Live Scan ON (15s)</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        <span>Start Live Scan</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleResetSimulation}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Re-Sync Live</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setSoundEnabled((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  title="Toggle alert chime"
                >
                  {soundEnabled ? (
                    <Volume2 className="w-3.5 h-3.5 text-blue-600" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" />
                  )}
                  <span>{soundEnabled ? 'Chime' : 'Muted'}</span>
                </button>
              </div>

              {/* 4. 3-TAB DESKTOP CHART VIEW (Spot + Option | Option | Spot) */}
              <div className="space-y-3">
                <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-900">Chart View:</span>
                    {chartSwitcher}
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    Spot {latestBar.close.toFixed(1)} · {atmContract.displayName} ₹
                    {atmContract.estimatedPremium.toFixed(2)}
                  </span>
                </div>

                {chartView === 'both' && (
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    <CandlestickChart
                      bars={computedBars}
                      tradeLevels={spotTradeLevels}
                      optionSummary={{
                        strikeLabel: atmContract.displayName,
                        entryPremium: atmContract.estimatedPremium,
                        slValue: optionLevels.optionSlValue,
                        trailingSlValue: activeTrailingSlDisplay,
                        target1Value: Number((atmContract.estimatedPremium + config.breakevenTriggerPoints).toFixed(2)),
                        targetValue: optionLevels.optionTargetValue,
                        capitalRequired: atmContract.capitalRequired,
                        slPoints: config.stopLossPoints,
                        target1Points: config.breakevenTriggerPoints,
                        targetPoints: config.targetPoints,
                      }}
                      title="NIFTY50 Spot (15m)"
                    />
                    <OptionStrikeChart
                      bars={optionBars}
                      strikeLabel={atmContract.displayName}
                      fyersSymbol={atmContract.symbol}
                      optionType={activeSide}
                      entryPremium={atmContract.estimatedPremium}
                      slPremium={optionLevels.optionSlValue}
                      trailingSlPremium={activeTrailingSlDisplay}
                      target1Premium={Number((atmContract.estimatedPremium + config.breakevenTriggerPoints).toFixed(2))}
                      target1Label={`T1 +${config.breakevenTriggerPoints}p`}
                      targetPremium={optionLevels.optionTargetValue}
                      slLabel={`SL -${config.stopLossPoints}p`}
                      targetLabel={`T2 +${config.targetPoints}p`}
                      capitalRequired={atmContract.capitalRequired}
                      expiryBadge={`${atmContract.expiryInfo.expiryLabel} · ${atmContract.expiryInfo.dteLabel}`}
                      rsiPeriod={config.rsiPeriod}
                      rsiWmaPeriod={config.rsiWmaPeriod}
                    />
                  </div>
                )}

                {chartView === 'option' && (
                  <OptionStrikeChart
                    bars={optionBars}
                    strikeLabel={atmContract.displayName}
                    fyersSymbol={atmContract.symbol}
                    optionType={activeSide}
                    entryPremium={atmContract.estimatedPremium}
                    slPremium={optionLevels.optionSlValue}
                    trailingSlPremium={activeTrailingSlDisplay}
                    target1Premium={Number((atmContract.estimatedPremium + config.breakevenTriggerPoints).toFixed(2))}
                    target1Label={`T1 +${config.breakevenTriggerPoints}p`}
                    targetPremium={optionLevels.optionTargetValue}
                    slLabel={`SL -${config.stopLossPoints}p`}
                    targetLabel={`T2 +${config.targetPoints}p`}
                    capitalRequired={atmContract.capitalRequired}
                    expiryBadge={`${atmContract.expiryInfo.expiryLabel} · ${atmContract.expiryInfo.dteLabel}`}
                    rsiPeriod={config.rsiPeriod}
                    rsiWmaPeriod={config.rsiWmaPeriod}
                  />
                )}

                {chartView === 'spot' && (
                  <CandlestickChart
                    bars={computedBars}
                    tradeLevels={spotTradeLevels}
                    optionSummary={{
                      strikeLabel: atmContract.displayName,
                      entryPremium: atmContract.estimatedPremium,
                      slValue: optionLevels.optionSlValue,
                      trailingSlValue: activeTrailingSlDisplay,
                      target1Value: Number((atmContract.estimatedPremium + config.breakevenTriggerPoints).toFixed(2)),
                      targetValue: optionLevels.optionTargetValue,
                      capitalRequired: atmContract.capitalRequired,
                      slPoints: config.stopLossPoints,
                      target1Points: config.breakevenTriggerPoints,
                      targetPoints: config.targetPoints,
                    }}
                    title="NIFTY50 Spot (15m)"
                  />
                )}
              </div>

              {/* 5. Scanner Info Card */}
              <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    EMA 9/21 + Dual SuperTrend Scanner
                  </h2>
                  <p className="text-xs text-slate-500">
                    Intraday moving-average and SuperTrend trend-following scanner for NIFTY ATM options.
                  </p>
                </div>
                {(() => {
                  const emaFireCheck = checkTrendAlignment(spotRegime.regime, activeSide);
                  const emaFireBlocked =
                    regimeGateEnabled &&
                    (spotRegime.regime === 'SIDEWAYS_NO_TRADE' || !emaFireCheck.allowed);
                  return (
                    <button
                      type="button"
                      disabled={emaFireBlocked}
                      onClick={() => {
                        if (emaFireBlocked) return;
                        triggerAlertOrder(
                          latestBar.close,
                          latestBar.time,
                          activeSide,
                          latestBar.triggerReason
                        );
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        emaFireBlocked
                          ? 'bg-amber-100 text-amber-900 border border-amber-300 cursor-not-allowed'
                          : 'text-white bg-slate-900 hover:bg-slate-800 cursor-pointer'
                      }`}
                    >
                      <BellRing className="w-3.5 h-3.5" />
                      <span>
                        {emaFireBlocked ? 'Entry Blocked (Trend Mismatch)' : 'Fire Alert'}
                      </span>
                    </button>
                  );
                })()}
              </div>
            </>
          )}

          {activeTab === 'keltner' && (
            <KeltnerScannerView
              bars={computedBars}
              config={config}
              onChangeConfig={setConfig}
              liveChainByWeek={liveChainByWeek}
              liveExpiryByWeek={liveExpiryByWeek}
              liveFeedActive={liveFeedActive}
              syncingLive={syncingLive}
              spotRegime={spotRegime}
              regimeGateEnabled={regimeGateEnabled}
              onSyncLiveMarket={(weekOffsetOverride) => {
                void handleSyncLiveMarket(weekOffsetOverride);
              }}
              onLogKeltnerAlert={(params) => {
                const newOrder: AlertOrder = {
                  orderId: `KC-${Date.now().toString().slice(-6)}`,
                  scannerName: 'Keltner (50,1)',
                  timestamp: params.barTime,
                  mode: config.executionMode,
                  action: 'BUY',
                  symbol: params.symbol,
                  displayName: params.displayName,
                  strike: params.strike,
                  optionType: params.dir,
                  quantity: params.quantity,
                  estPremium: params.optionEntry,
                  optionSlValue: params.optionSlValue,
                  trailingSlOption: params.optionSlValue,
                  highSinceEntry: params.optionEntry,
                  optionTargetValue: params.optionTargetValue,
                  capitalRequired: params.capitalRequired,
                  spotPrice: params.barClose,
                  stopLossSpot: params.spotSl,
                  trailingSlSpot: params.spotSl,
                  targetSpot: params.spotTarget,
                  pnlPoints: 0,
                  pnlInr: 0,
                  status: 'KC_OPEN_ALERT',
                  logicReason: params.reason,
                };
                if (soundEnabled) {
                  playAlertSound(
                    'KELTNER',
                    params.dir === 'CE',
                    'entry',
                    voiceEnabled ? `Keltner entry ${params.dir}` : undefined
                  );
                }
                setJournal((prev) => [newOrder, ...prev].slice(0, 80));
                setJournalTab('Keltner (50,1)');
                setActiveTab('journal');
              }}
              onSyncTodayToJournal={(entries) => {
                handleSyncScannerTradesToJournal('Keltner (50,1)', entries);
                setActiveTab('journal');
              }}
              onOpenJournal={() => {
                setJournalTab('Keltner (50,1)');
                setActiveTab('journal');
              }}
            />
          )}

          {activeTab === 'rsi_wma' && (
            <RsiWmaScannerView
              bars={computedBars60m}
              config={config}
              onChangeConfig={setConfig}
              liveChainByWeek={liveChainByWeek}
              liveExpiryByWeek={liveExpiryByWeek}
              liveOptionCandlesBySymbol={liveOptionCandlesBySymbol}
              liveFeedActive={liveFeedActive}
              syncingLive={syncingLive}
              spotRegime={spotRegime}
              spotRegimeBars={computedBars}
              regimeGateEnabled={regimeGateEnabled}
              fyersStatus={fyersStatus}
              onRefreshFyersStatus={() => {
                void refreshFyersStatus();
              }}
              onLogoutFyers={handleLogoutFyers}
              onSyncLiveMarket={(weekOffsetOverride) => {
                void handleSyncLiveMarket(weekOffsetOverride);
              }}
              onLogRsiAlert={(params) => {
                const newOrder: AlertOrder = {
                  orderId: `RSI-${Date.now().toString().slice(-6)}`,
                  scannerName: 'RSI(4)/WMA(21)',
                  timestamp: params.barTime,
                  mode: config.executionMode,
                  action: 'BUY',
                  symbol: params.symbol,
                  displayName: params.displayName,
                  strike: params.strike,
                  optionType: params.dir,
                  quantity: params.quantity,
                  estPremium: params.optionEntry,
                  optionSlValue: params.optionSlValue,
                  trailingSlOption: params.optionSlValue,
                  highSinceEntry: params.optionEntry,
                  optionTargetValue: params.optionTargetValue,
                  capitalRequired: params.capitalRequired,
                  spotPrice: params.barClose,
                  stopLossSpot: params.spotSl,
                  trailingSlSpot: params.spotSl,
                  targetSpot: params.spotTarget,
                  pnlPoints: 0,
                  pnlInr: 0,
                  status: 'RSI_OPEN_ALERT',
                  logicReason: params.reason,
                };
                if (soundEnabled) {
                  playAlertSound(
                    'RSI_WMA',
                    params.dir === 'CE',
                    'entry',
                    voiceEnabled ? `RSI WMA entry ${params.dir}` : undefined
                  );
                }
                setJournal((prev) => [newOrder, ...prev].slice(0, 80));
                setJournalTab('RSI(4)/WMA(21)');
                setActiveTab('journal');
              }}
              onSyncTodayToJournal={(entries) => {
                handleSyncScannerTradesToJournal('RSI(4)/WMA(21)', entries);
                setActiveTab('journal');
              }}
              onOpenJournal={() => {
                setJournalTab('RSI(4)/WMA(21)');
                setActiveTab('journal');
              }}
            />
          )}

          {activeTab === 'btst' && (
            <BtstScannerView
              bars={computedBars5m}
              config={config}
              onChangeConfig={setConfig}
              liveChainByWeek={liveChainByWeek}
              liveExpiryByWeek={liveExpiryByWeek}
              liveOptionCandlesBySymbol={liveOptionCandlesBySymbol}
              liveFeedActive={liveFeedActive}
              syncingLive={syncingLive}
              onSyncLiveMarket={(weekOffsetOverride) => {
                void handleSyncLiveMarket(weekOffsetOverride);
              }}
              onLogBtstAlert={(params) => {
                const newOrder: AlertOrder = {
                  orderId: `BTST-${Date.now().toString().slice(-6)}`,
                  scannerName: 'BTST (3:15 PM)',
                  timestamp: params.barTime,
                  mode: config.executionMode,
                  action: 'BUY',
                  symbol: params.symbol,
                  displayName: params.displayName,
                  strike: params.strike,
                  optionType: params.dir,
                  quantity: params.quantity,
                  estPremium: params.optionEntry,
                  optionSlValue: params.optionSlValue,
                  trailingSlOption: params.optionSlValue,
                  highSinceEntry: params.optionEntry,
                  optionTargetValue: params.optionTargetValue,
                  capitalRequired: params.capitalRequired,
                  spotPrice: params.barClose,
                  stopLossSpot: params.spotSl,
                  trailingSlSpot: params.spotSl,
                  targetSpot: params.spotTarget,
                  pnlPoints: 0,
                  pnlInr: 0,
                  status: 'BTST_OPEN_ALERT',
                  logicReason: params.reason,
                };
                if (soundEnabled) {
                  playAlertSound(
                    'BTST',
                    params.dir === 'CE',
                    'entry',
                    voiceEnabled ? `BTST 3:20 PM 5 minute entry ${params.dir}` : undefined
                  );
                }
                setJournal((prev) => [newOrder, ...prev].slice(0, 80));
                setJournalTab('BTST (3:15 PM)');
                setActiveTab('journal');
              }}
              onSyncTodayToJournal={(entries) => {
                handleSyncScannerTradesToJournal('BTST (3:15 PM)', entries);
                setActiveTab('journal');
              }}
              onOpenJournal={() => {
                setJournalTab('BTST (3:15 PM)');
                setActiveTab('journal');
              }}
            />
          )}

          {activeTab === 'backtest' && (
            <BacktestView
              multiSummary={multiBacktestSummary}
              selectedScanner={backtestScanner}
              onSelectScanner={setBacktestScanner}
              applyRegimeGate={backtestApplyRegimeGate}
              onToggleRegimeGate={() => setBacktestApplyRegimeGate((v) => !v)}
              dataMeta={sixMonthMeta}
              btstMeta={btstYearMeta}
              onRefreshSixMonth={() => {
                void fetchSixMonthBacktest();
                void fetchBtstYearBacktest();
              }}
            />
          )}

          {activeTab === 'journal' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    Separate Strategy Trade Journals &amp; Risk-Reward Tracker
                  </h2>
                  <p className="text-sm text-slate-500">
                    Each scanner keeps its own isolated trade journal from armed-candle entries so you can evaluate strategy performance, risk vs reward, TSL, and P&amp;L.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const todayEntries = buildTodayTradesForScanner({
                        scannerName: journalTab,
                        bars:
                          journalTab === 'BTST (3:15 PM)'
                            ? computedBars5m
                            : journalTab === 'RSI(4)/WMA(21)'
                              ? computedBars60m
                              : computedBars,
                        cfg: config,
                        liveChain: liveChainByWeek[config.expiryWeekOffset],
                        liveExpiryIso: liveExpiryByWeek[config.expiryWeekOffset],
                        realOptionCandlesBySymbol:
                          journalTab === 'RSI(4)/WMA(21)'
                            ? hourlyOptionCandlesBySymbol
                            : liveOptionCandlesBySymbol,
                        regimeGateEnabled,
                        spotRegimeBars: computedBars,
                      });
                      handleSyncScannerTradesToJournal(journalTab, todayEntries);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>
                      Sync Today&apos;s{' '}
                      {journalTab === 'BTST (3:15 PM)'
                        ? 'BTST 3:20 (5m)'
                        : journalTab === 'RSI(4)/WMA(21)'
                          ? 'RSI/WMA (1h)'
                          : journalTab}{' '}
                      Entries
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportJournalCsv}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>
                  {activeJournalOrders.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setJournal((prev) =>
                          prev.filter((o) => (o.scannerName ?? 'EMA+ST') !== journalTab)
                        )
                      }
                      className="px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 cursor-pointer whitespace-nowrap"
                    >
                      Clear{' '}
                      {journalTab === 'BTST (3:15 PM)'
                        ? 'BTST 3:20 (5m)'
                        : journalTab === 'RSI(4)/WMA(21)'
                          ? 'RSI/WMA (1h)'
                          : journalTab}
                    </button>
                  )}
                </div>
              </div>

              {/* Separate Strategy Journal Selector Tabs */}
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/80 rounded-xl w-full sm:w-fit">
                {(
                  [
                    { id: 'RSI(4)/WMA(21)', label: `RSI(4) + WMA(21) (1h) (${journalCounts.rsi})` },
                    { id: 'BTST (3:15 PM)', label: `BTST 3:20 (5m) (${journalCounts.btst})` },
                    { id: 'Keltner (50,1)', label: `Keltner (50,1) (${journalCounts.kc})` },
                    { id: 'EMA+ST', label: `EMA 9/21 + ST (${journalCounts.ema})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setJournalTab(tab.id)}
                    className={`flex-1 sm:flex-initial px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      journalTab === tab.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Strategy Performance & Risk-Reward Summary */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4">
                  <p className="text-xs text-slate-500">{journalTab} Entries</p>
                  <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {journalStats.count}
                  </p>
                  <p className="text-xs font-mono tabular-nums text-slate-500 mt-1">
                    {journalStats.wins} Wins ({journalStats.count > 0 ? ((journalStats.wins / journalStats.count) * 100).toFixed(0) : 0}% Win Rate)
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4">
                  <p className="text-xs text-slate-500">Total Risk vs Target (% Cap)</p>
                  <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    ₹{journalStats.totalRiskInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}{' '}
                    <span className="text-xs font-semibold text-red-700">
                      ({formatSignedPct(journalStats.riskPctOnCapital)})
                    </span>
                  </p>
                  <p className="text-xs font-mono tabular-nums text-emerald-700 mt-1">
                    Target +₹{journalStats.totalRewardTargetInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })} ({formatSignedPct(journalStats.targetPctOnCapital)})
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4">
                  <p className="text-xs text-slate-500">Achieved Risk : Reward</p>
                  <p
                    className={`text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1 ${
                      journalStats.rrRatio >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {journalStats.rrRatio >= 0 ? '+' : ''}
                    {journalStats.rrRatio.toFixed(2)}R
                  </p>
                  <p className="text-xs font-mono tabular-nums text-slate-500 mt-1">
                    {journalStats.totalPts >= 0 ? '+' : ''}
                    {journalStats.totalPts.toFixed(1)} Option pts
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4">
                  <p className="text-xs text-slate-500">Net Strategy P&amp;L (% Cap)</p>
                  <p
                    className={`text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1 ${
                      journalStats.totalInr >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {journalStats.totalInr >= 0 ? '+' : '-'}₹
                    {Math.abs(journalStats.totalInr).toLocaleString('en-IN', {
                      maximumFractionDigits: 0,
                    })}{' '}
                    <span className="text-xs sm:text-sm font-bold">
                      ({formatSignedPct(journalStats.returnPctOnCapital)})
                    </span>
                  </p>
                  <p className="text-xs font-mono tabular-nums text-slate-500 mt-1">
                    {journalStats.count === 0
                      ? 'Sync to inspect today'
                      : `Peak Cap ₹${journalStats.maxCapitalInr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
                  </p>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {activeJournalOrders.length === 0 ? (
                  <div className="p-8 text-center space-y-3">
                    <p className="text-sm font-medium text-slate-700">
                      No entries logged yet in the {journalTab} journal
                    </p>
                    <p className="text-xs text-slate-500">
                      Armed-candle breakouts log here automatically during live scanning, or click below to populate all {journalTab} entries taken today.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const todayEntries = buildTodayTradesForScanner({
                          scannerName: journalTab,
                          bars:
                            journalTab === 'BTST (3:15 PM)'
                              ? computedBars5m
                              : journalTab === 'RSI(4)/WMA(21)'
                                ? computedBars60m
                                : computedBars,
                          cfg: config,
                          liveChain: liveChainByWeek[config.expiryWeekOffset],
                          liveExpiryIso: liveExpiryByWeek[config.expiryWeekOffset],
                          realOptionCandlesBySymbol:
                            journalTab === 'RSI(4)/WMA(21)'
                              ? hourlyOptionCandlesBySymbol
                              : liveOptionCandlesBySymbol,
                          regimeGateEnabled,
                          spotRegimeBars: computedBars,
                        });
                        handleSyncScannerTradesToJournal(journalTab, todayEntries);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                    >
                      Load Today&apos;s {journalTab} Entries
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Mobile Stacked Journal Cards */}
                    <div className="md:hidden divide-y divide-slate-200">
                      {activeJournalOrders.map((o) => {
                        const riskAmt =
                          o.riskInr ??
                          Math.max(1, (o.estPremium - o.optionSlValue) * o.quantity);
                        const rr = riskAmt > 0 ? o.pnlInr / riskAmt : 0;
                        const currOpt = o.currentOptionPrice ?? o.exitOptionPrice ?? o.estPremium;
                        const pnlCapPct = calcCapitalPct(o.pnlInr, o.capitalRequired);
                        const slPct = calcCapitalPct(o.optionSlValue - o.estPremium, o.estPremium);
                        const tgtPct = calcCapitalPct(o.optionTargetValue - o.estPremium, o.estPremium);

                        return (
                          <div key={`mob-j-${o.orderId}`} className="p-3.5 space-y-2 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`font-bold truncate ${
                                      o.optionType === 'CE' ? 'text-emerald-700' : 'text-red-700'
                                    }`}
                                  >
                                    {o.displayName}
                                  </span>
                                  <CopyStrikeButton copyText={o.displayName} />
                                </div>
                                <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                                  {o.timestamp} → {o.exitTime ?? (o.action === 'BUY' ? 'Live' : '—')} · {o.status}
                                </p>
                              </div>
                              <div className="text-right font-mono tabular-nums shrink-0">
                                <p
                                  className={`font-extrabold ${
                                    o.pnlPoints >= 0 ? 'text-emerald-700' : 'text-red-700'
                                  }`}
                                >
                                  {o.pnlInr >= 0 ? '+' : '-'}₹
                                  {Math.abs(o.pnlInr).toLocaleString('en-IN', { maximumFractionDigits: 0 })}{' '}
                                  ({formatSignedPct(pnlCapPct)})
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {o.pnlPoints >= 0 ? '+' : ''}{o.pnlPoints.toFixed(1)}p · {rr >= 0 ? `+${rr.toFixed(2)}R` : `${rr.toFixed(2)}R`}
                                </p>
                              </div>
                            </div>

                            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 font-mono tabular-nums text-[11px]">
                              <div>
                                <p className="text-slate-500">Opt Entry→Now</p>
                                <p className="font-semibold text-slate-900">
                                  ₹{o.estPremium.toFixed(1)}→₹{currOpt.toFixed(1)}
                                </p>
                              </div>
                              <div>
                                <p className="text-slate-500">SL / Tgt (% Cap)</p>
                                <p className="font-semibold">
                                  <span className="text-red-700">{formatSignedPct(slPct)}</span> /{' '}
                                  <span className="text-emerald-700">{formatSignedPct(tgtPct)}</span>
                                </p>
                              </div>
                              <div className="text-right">
                                <p className="text-slate-500">Cap Req</p>
                                <p className="font-semibold text-slate-900">
                                  ₹{o.capitalRequired.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                                </p>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                            <th className="py-2.5 px-3">Entry Time</th>
                            <th className="py-2.5 px-3">Exit Time</th>
                            <th className="py-2.5 px-3">ATM Strike</th>
                            <th className="py-2.5 px-3 text-right">Price Moved (Spot &amp; Opt)</th>
                            <th className="py-2.5 px-3 text-right">Capital Req.</th>
                            <th className="py-2.5 px-3 text-right">SL / TSL / Target (% Cap)</th>
                            <th className="py-2.5 px-3 text-right">Risk / R:R</th>
                            <th className="py-2.5 px-3">Status</th>
                            <th className="py-2.5 px-3 text-right">P&amp;L (% Cap)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                          {activeJournalOrders.map((o) => {
                            const riskAmt =
                              o.riskInr ??
                              Math.max(1, (o.estPremium - o.optionSlValue) * o.quantity);
                            const rr = riskAmt > 0 ? o.pnlInr / riskAmt : 0;
                            const currOpt = o.currentOptionPrice ?? o.exitOptionPrice ?? o.estPremium;
                            const spotMove =
                              o.spotMovedPts ??
                              (o.exitSpot
                                ? o.optionType === 'CE'
                                  ? o.exitSpot - o.spotPrice
                                  : o.spotPrice - o.exitSpot
                                : 0);
                            const pnlCapPct = calcCapitalPct(o.pnlInr, o.capitalRequired);
                            const slPct = calcCapitalPct(o.optionSlValue - o.estPremium, o.estPremium);
                            const tgtPct = calcCapitalPct(o.optionTargetValue - o.estPremium, o.estPremium);

                            return (
                              <tr key={o.orderId} className="hover:bg-slate-50/70">
                                <td className="py-3 px-3 font-mono tabular-nums font-medium text-slate-800 whitespace-nowrap">
                                  {o.timestamp}
                                  {o.armedTime && o.armedTime !== o.timestamp && (
                                    <span className="block text-[11px] text-slate-500">
                                      Armed {o.armedTime}
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                                  {o.exitTime ?? (o.action === 'BUY' ? 'Open (Live)' : '—')}
                                </td>
                                <td className="py-3 px-3 whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5">
                                    <span
                                      className={`font-semibold ${
                                        o.optionType === 'CE'
                                          ? 'text-emerald-700'
                                          : 'text-red-700'
                                      }`}
                                    >
                                      {o.displayName}
                                    </span>
                                    <CopyStrikeButton copyText={o.displayName} />
                                  </div>
                                  <span className="block font-mono text-[11px] text-slate-500 mt-0.5">
                                    {o.symbol}
                                  </span>
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                  <span
                                    className={`font-semibold ${
                                      spotMove >= 0 ? 'text-emerald-700' : 'text-red-700'
                                    }`}
                                  >
                                    Spot {spotMove >= 0 ? '+' : ''}
                                    {spotMove.toFixed(1)}p
                                  </span>
                                  <span className="block text-[11px] text-slate-500">
                                    Opt ₹{o.estPremium.toFixed(1)} → ₹{currOpt.toFixed(1)} ({o.pnlPoints >= 0 ? '+' : ''}{o.pnlPoints.toFixed(1)}p)
                                  </span>
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 font-semibold whitespace-nowrap">
                                  ₹{o.capitalRequired.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                  <span className="text-red-700 font-semibold">
                                    ₹{o.optionSlValue.toFixed(1)} ({formatSignedPct(slPct)})
                                  </span>{' '}
                                  /{' '}
                                  <span className="text-amber-700 font-semibold">
                                    ₹{o.trailingSlOption.toFixed(1)}
                                  </span>{' '}
                                  /{' '}
                                  <span className="text-emerald-700 font-semibold">
                                    ₹{o.optionTargetValue.toFixed(1)} ({formatSignedPct(tgtPct)})
                                  </span>
                                  <span className="block text-[11px] text-slate-500">
                                    Spot SL {o.stopLossSpot.toFixed(1)}
                                  </span>
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                  <span
                                    className={`font-bold ${
                                      rr >= 0 ? 'text-emerald-700' : 'text-red-700'
                                    }`}
                                  >
                                    {rr >= 0 ? `+${rr.toFixed(2)}R` : `${rr.toFixed(2)}R`}
                                  </span>
                                  <span className="block text-[11px] text-slate-500">
                                    Risk ₹{riskAmt.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                                  </span>
                                </td>
                                <td className="py-3 px-3 font-mono text-slate-700 whitespace-nowrap">
                                  {o.status}
                                </td>
                                <td
                                  className={`py-3 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                                    o.pnlPoints >= 0 ? 'text-emerald-700' : 'text-red-700'
                                  }`}
                                >
                                  {o.pnlInr >= 0 ? '+' : '-'}₹
                                  {Math.abs(o.pnlInr).toLocaleString('en-IN', {
                                    maximumFractionDigits: 0,
                                  })}{' '}
                                  ({formatSignedPct(pnlCapPct)})
                                  <span className="block text-[11px] font-normal">
                                    ({o.pnlPoints >= 0 ? '+' : ''}
                                    {o.pnlPoints.toFixed(1)}p)
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {activeTab === 'code' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Modular Python 15m Signal &amp; Option TSL Codebase
                </h2>
                <p className="text-sm text-slate-500">
                  Manual execution via Telegram Bot API + CSV journal, pandas_ta EMA 9/21 &amp; SuperTrend (21,1)/(14,2), Option 20/40/80 step TSL, and FYERS API v3 drop-in ready.
                </p>
              </div>
              <CodeViewer files={pythonFiles} />
            </div>
          )}

          {activeTab === 'config' && (
            <StrategyConfigPanel
              config={config}
              onChange={setConfig}
              fyersStatus={fyersStatus}
              onRefreshFyersStatus={() => {
                void refreshFyersStatus();
              }}
              onLogoutFyers={handleLogoutFyers}
            />
          )}

          {activeTab === 'mapping' && <ChartMappingView />}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 md:hidden h-14 bg-white border-t border-slate-200 dark:bg-slate-900 dark:border-slate-800 grid grid-cols-5"
      >
        {(
          [
            { id: 'screener', label: 'EMA+ST', icon: Activity },
            { id: 'keltner', label: 'Keltner', icon: Layers },
            { id: 'rsi_wma', label: 'RSI/WMA', icon: TrendingUp },
            { id: 'btst', label: 'BTST', icon: Clock },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={`bot-${item.id}`}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileNavOpen(false);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                active
                  ? 'text-blue-700 dark:text-blue-400'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full px-1">{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMobileNavOpen((prev) => !prev)}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
            activeTab === 'backtest' ||
            activeTab === 'journal' ||
            activeTab === 'code' ||
            activeTab === 'config' ||
            activeTab === 'mapping'
              ? 'text-blue-700 dark:text-blue-400'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
          }`}
        >
          <Menu className="w-4 h-4 shrink-0" />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
