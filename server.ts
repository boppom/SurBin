import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  handleFyersCallback,
  handleFyersCheckIp,
  handleFyersLogin,
  handleFyersLogout,
  handleFyersOrder,
  handleFyersStatus,
} from './api/fyers/_shared.js';
import { handleAdvanceDecline } from './api/advance-decline.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = 3000;

interface CandlePoint {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  ts?: number;
  isClosed?: boolean;
}

interface OptionChainStrikeQuote {
  ceLtp: number | null;
  peLtp: number | null;
  ceSymbol: string | null;
  peSymbol: string | null;
}

function formatIstLabel(epochSec: number): string {
  const dt = new Date(epochSec * 1000);
  const istParts = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(dt);

  const get = (type: string) => istParts.find((p) => p.type === type)?.value ?? '';
  const todayParts = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
  }).formatToParts(new Date());
  const todayDay = todayParts.find((p) => p.type === 'day')?.value;
  const todayMonth = todayParts.find((p) => p.type === 'month')?.value;

  const day = get('day');
  const month = get('month');
  const prefix = day === todayDay && month === todayMonth ? 'Today' : `${day} ${month}`;
  return `${prefix} ${get('hour')}:${get('minute')}`;
}

function getIstDateAndTime(epochSec: number): { dayKey: string; hhmm: string } {
  const istParts = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(epochSec * 1000));
  const get = (type: string) => istParts.find((p) => p.type === type)?.value ?? '';
  return {
    dayKey: `${get('year')}-${get('month')}-${get('day')}`,
    hhmm: `${get('hour')}:${get('minute')}`,
  };
}

type YahooChartJson = {
  chart?: {
    result?: Array<{
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }>;
  };
};

interface VolumeLookup {
  volumeByLabel: Map<string, number>;
  volumeByBucket: Map<number, number>;
  latestVolBucket: number;
  latestVolValue: number;
}

async function fetchNiftyBeesVolumeMap(): Promise<VolumeLookup> {
  const volumeByLabel = new Map<string, number>();
  const volumeByBucket = new Map<number, number>();
  let latestVolBucket = 0;
  let latestVolValue = 0;

  try {
    const volProxyUrl =
      'https://query1.finance.yahoo.com/v8/finance/chart/NIFTYBEES.NS?interval=15m&range=1mo';
    const res = await fetch(volProxyUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
      },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const volJson = (await res.json()) as YahooChartJson;
      const vRes = volJson.chart?.result?.[0];
      const vTs = vRes?.timestamp ?? [];
      const vQuote = vRes?.indicators?.quote?.[0]?.volume ?? [];
      for (let i = 0; i < vTs.length; i++) {
        const vol = vQuote[i];
        if (typeof vol === 'number' && vol > 0) {
          const rounded = Math.round(vol);
          const bucket = Math.floor(vTs[i] / 900) * 900;
          volumeByLabel.set(formatIstLabel(vTs[i]), rounded);
          volumeByBucket.set(bucket, rounded);
          if (bucket >= latestVolBucket) {
            latestVolBucket = bucket;
            latestVolValue = rounded;
          }
        }
      }
    }
  } catch {
    // Optional volume proxy
  }

  return { volumeByLabel, volumeByBucket, latestVolBucket, latestVolValue };
}

async function fetchGrowwNifty15m(volLookup: VolumeLookup): Promise<CandlePoint[]> {
  const url =
    'https://groww.in/v1/api/charting_service/v2/chart/exchange/NSE/segment/CASH/NIFTY/monthly?intervalInMinutes=15&minimal=false';
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) {
    throw new Error(`Groww chart returned ${res.status}`);
  }
  const data = (await res.json()) as { candles?: Array<Array<number | null>> };
  const rows = data.candles ?? [];
  if (rows.length < 50) {
    throw new Error('Insufficient NIFTY 15m candles in Groww feed');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const out: CandlePoint[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!Array.isArray(row) || row.length < 5) continue;
    const rawTs = Number(row[0]);
    const ts = rawTs > 1e12 ? Math.floor(rawTs / 1000) : Math.floor(rawTs);
    const o = row[1];
    const h = row[2];
    const l = row[3];
    const c = row[4];
    const rawV = row[5] ?? 0;
    if (
      !Number.isFinite(ts) ||
      typeof o !== 'number' ||
      typeof h !== 'number' ||
      typeof l !== 'number' ||
      typeof c !== 'number'
    ) {
      continue;
    }

    const { dayKey, hhmm } = getIstDateAndTime(ts);
    const label = formatIstLabel(ts);
    const bucket = Math.floor(ts / 900) * 900;
    let mappedVol =
      typeof rawV === 'number' && rawV > 0
        ? Math.round(rawV)
        : volLookup.volumeByBucket.get(bucket) ?? volLookup.volumeByLabel.get(label) ?? 0;

    if (
      mappedVol === 0 &&
      i === rows.length - 1 &&
      volLookup.latestVolValue > 0 &&
      Math.abs(bucket - volLookup.latestVolBucket) <= 900
    ) {
      mappedVol = volLookup.latestVolValue;
    }

    // NSE prints a 15:30 post-close weighted adjustment candle; TradingView merges it into the 15:15–15:30 bar.
    if (hhmm === '15:30' && out.length > 0) {
      const prev = out[out.length - 1];
      const prevMeta = typeof prev.ts === 'number' ? getIstDateAndTime(prev.ts) : null;
      if (prevMeta && prevMeta.dayKey === dayKey && prevMeta.hhmm === '15:15') {
        prev.high = Number(Math.max(prev.high, h).toFixed(2));
        prev.low = Number(Math.min(prev.low, l).toFixed(2));
        prev.close = Number(c.toFixed(2));
        if (mappedVol > 0) prev.volume = prev.volume + mappedVol;
        prev.isClosed = true;
        continue;
      }
    }

    out.push({
      time: label,
      open: Number(o.toFixed(2)),
      high: Number(h.toFixed(2)),
      low: Number(l.toFixed(2)),
      close: Number(c.toFixed(2)),
      volume: mappedVol,
      ts,
      isClosed: nowSec >= ts + 900,
    });
  }

  for (let k = 0; k < out.length - 1; k++) {
    out[k].isClosed = true;
  }
  return out;
}

async function fetchYahooNifty15m(volLookup?: VolumeLookup): Promise<CandlePoint[]> {
  const indexUrl =
    'https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?interval=15m&range=5d';
  const headers = {
    'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
  };

  const [idxRes, resolvedVol] = await Promise.all([
    fetch(indexUrl, { headers, signal: AbortSignal.timeout(8000) }),
    volLookup ? Promise.resolve(volLookup) : fetchNiftyBeesVolumeMap(),
  ]);

  if (!idxRes.ok) {
    throw new Error(`Yahoo Finance returned ${idxRes.status}`);
  }

  const data = (await idxRes.json()) as YahooChartJson;
  const result = data.chart?.result?.[0];
  const timestamps = result?.timestamp ?? [];
  const quote = result?.indicators?.quote?.[0];
  if (!quote || timestamps.length === 0) {
    throw new Error('No NIFTY 15m candles in feed');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const out: CandlePoint[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const o = quote.open?.[i];
    const h = quote.high?.[i];
    const l = quote.low?.[i];
    const c = quote.close?.[i];
    const rawV = quote.volume?.[i] ?? 0;
    if (o == null || h == null || l == null || c == null) continue;
    const ts = timestamps[i];
    const label = formatIstLabel(ts);
    const bucket = Math.floor(ts / 900) * 900;
    let mappedVol =
      rawV > 0
        ? Math.round(rawV)
        : resolvedVol.volumeByBucket.get(bucket) ?? resolvedVol.volumeByLabel.get(label) ?? 0;

    if (
      mappedVol === 0 &&
      i === timestamps.length - 1 &&
      resolvedVol.latestVolValue > 0 &&
      Math.abs(bucket - resolvedVol.latestVolBucket) <= 900
    ) {
      mappedVol = resolvedVol.latestVolValue;
    }

    out.push({
      time: label,
      open: Number(o.toFixed(2)),
      high: Number(h.toFixed(2)),
      low: Number(l.toFixed(2)),
      close: Number(c.toFixed(2)),
      volume: mappedVol,
      ts,
      isClosed: nowSec >= ts + 900,
    });
  }
  for (let k = 0; k < out.length - 1; k++) {
    out[k].isClosed = true;
  }
  return out;
}

async function fetchNifty15mCandles(): Promise<{ candles: CandlePoint[]; spotSource: string }> {
  const volLookup = await fetchNiftyBeesVolumeMap();
  try {
    const candles = await fetchGrowwNifty15m(volLookup);
    if (candles.length >= 50) {
      return { candles, spotSource: 'groww_nse_spot_15m' };
    }
  } catch {
    // Fallback to Yahoo ^NSEI if Groww spot chart is unreachable
  }
  const candles = await fetchYahooNifty15m(volLookup);
  return { candles, spotSource: 'yahoo_nsei_15m' };
}

interface GrowwOptionNode {
  strikePrice?: number;
  growwContractId?: string;
  ltp?: number;
}

interface GrowwChainPayload {
  optionChain?: {
    expiryDetailsDto?: {
      expiryDates?: string[];
      currentExpiry?: string;
      expiryLotSize?: number;
    };
    optionChains?: Array<{
      strikePrice?: number;
      callOption?: GrowwOptionNode;
      putOption?: GrowwOptionNode;
    }>;
  };
}

async function fetchGrowwOptionOhlc(
  contractId: string
): Promise<CandlePoint[]> {
  try {
    const cleanId = contractId.replace(/^NSE:/, '');
    if (!cleanId) return [];
    const chartUrl = `https://groww.in/v1/api/stocks_fo_data/v1/charting_service/chart/exchange/NSE/segment/FNO/${encodeURIComponent(
      cleanId
    )}/weekly?intervalInMinutes=15&minimal=false`;
    const rc = await fetch(chartUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!rc.ok) return [];
    const cj = (await rc.json()) as { candles?: Array<number[]> };
    const out: CandlePoint[] = [];
    for (const row of cj.candles ?? []) {
      if (!Array.isArray(row) || row.length < 5) continue;
      const ts = Number(row[0]);
      const o = Number(row[1]);
      const h = Number(row[2]);
      const l = Number(row[3]);
      const c = Number(row[4]);
      const v = Number(row[5] ?? 0);
      if (!Number.isFinite(ts) || !Number.isFinite(c)) continue;
      out.push({
        time: formatIstLabel(ts),
        open: Number((Number.isFinite(o) ? o : c).toFixed(2)),
        high: Number((Number.isFinite(h) ? h : c).toFixed(2)),
        low: Number((Number.isFinite(l) ? l : c).toFixed(2)),
        close: Number(c.toFixed(2)),
        volume: Number.isFinite(v) ? Math.round(v) : 0,
        ts,
      });
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchLiveOptionChain(
  strike: number,
  optionType: 'CE' | 'PE',
  expiryIndex = 0,
  extraContracts: string[] = []
): Promise<{
  ltp: number | null;
  source: string;
  weeklyExpiry: string | null;
  expiryDates: string[];
  contractSymbol: string | null;
  optionChain: Record<number, OptionChainStrikeQuote>;
  optionCandles: CandlePoint[];
  optionCandlesBySymbol: Record<string, CandlePoint[]>;
}> {
  try {
    const baseUrl =
      'https://groww.in/v1/api/option_chain_service/v1/option_chain/derivatives/nifty';
    const r0 = await fetch(baseUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(6000),
    });
    if (r0.ok) {
      let payload = (await r0.json()) as GrowwChainPayload;
      const expiryDates = payload.optionChain?.expiryDetailsDto?.expiryDates ?? [];
      const targetExpiry = expiryDates[expiryIndex] ?? expiryDates[0] ?? null;

      if (
        expiryIndex > 0 &&
        targetExpiry &&
        targetExpiry !== payload.optionChain?.expiryDetailsDto?.currentExpiry
      ) {
        const rExp = await fetch(`${baseUrl}?expiry=${encodeURIComponent(targetExpiry)}`, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(6000),
        });
        if (rExp.ok) {
          payload = (await rExp.json()) as GrowwChainPayload;
        }
      }

      const chains = payload.optionChain?.optionChains ?? [];
      const optionChain: Record<number, OptionChainStrikeQuote> = {};
      const symbolLtpMap = new Map<string, number>();

      for (const row of chains) {
        const rawStrike = row.strikePrice ?? 0;
        const cleanStrike = rawStrike > 100000 ? Math.round(rawStrike / 100) : rawStrike;
        if (Math.abs(cleanStrike - strike) <= 1200) {
          const ceLtp =
            typeof row.callOption?.ltp === 'number'
              ? Number(row.callOption.ltp.toFixed(2))
              : null;
          const peLtp =
            typeof row.putOption?.ltp === 'number'
              ? Number(row.putOption.ltp.toFixed(2))
              : null;
          const ceSymbol = row.callOption?.growwContractId
            ? `NSE:${row.callOption.growwContractId}`
            : null;
          const peSymbol = row.putOption?.growwContractId
            ? `NSE:${row.putOption.growwContractId}`
            : null;

          if (ceSymbol && ceLtp !== null && ceLtp > 0) symbolLtpMap.set(ceSymbol, ceLtp);
          if (peSymbol && peLtp !== null && peLtp > 0) symbolLtpMap.set(peSymbol, peLtp);

          optionChain[cleanStrike] = {
            ceLtp,
            peLtp,
            ceSymbol,
            peSymbol,
          };
        }
      }

      const matched = optionChain[strike];
      const ltp = optionType === 'CE' ? matched?.ceLtp ?? null : matched?.peLtp ?? null;
      const contractSymbol =
        optionType === 'CE' ? matched?.ceSymbol ?? null : matched?.peSymbol ?? null;

      const requestedIds = Array.from(
        new Set(
          [
            ...(contractSymbol ? [contractSymbol] : []),
            ...extraContracts
              .map((s) => s.trim())
              .filter(Boolean)
              .map((s) => (s.startsWith('NSE:') ? s : `NSE:${s}`)),
          ].slice(0, 6)
        )
      );

      const candleResults = await Promise.all(
        requestedIds.map(async (sym) => ({
          sym,
          rows: await fetchGrowwOptionOhlc(sym),
        }))
      );

      const optionCandlesBySymbol: Record<string, CandlePoint[]> = {};
      for (const item of candleResults) {
        if (item.rows.length > 0) {
          const liveLtp = symbolLtpMap.get(item.sym);
          if (liveLtp && liveLtp > 0) {
            const lastIdx = item.rows.length - 1;
            const last = item.rows[lastIdx];
            item.rows[lastIdx] = {
              ...last,
              close: liveLtp,
              high: Number(Math.max(last.high, liveLtp).toFixed(2)),
              low: Number(Math.min(last.low, liveLtp).toFixed(2)),
            };
          }
          optionCandlesBySymbol[item.sym] = item.rows;
        }
      }

      const optionCandles = contractSymbol
        ? optionCandlesBySymbol[contractSymbol] ?? []
        : [];

      return {
        ltp,
        source: ltp !== null ? 'live_option_chain' : 'strike_not_found',
        weeklyExpiry: payload.optionChain?.expiryDetailsDto?.currentExpiry ?? targetExpiry,
        expiryDates: expiryDates.slice(0, 4),
        contractSymbol,
        optionChain,
        optionCandles,
        optionCandlesBySymbol,
      };
    }
  } catch {
    // Fallback to direct NSE check below
  }

  try {
    const homeResp = await fetch('https://www.nseindia.com/option-chain', {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(5000),
    });
    const setCookie = homeResp.headers.get('set-cookie') ?? '';
    const cookieHeader = setCookie
      .split(',')
      .map((c) => c.split(';')[0].trim())
      .filter(Boolean)
      .join('; ');

    const ocResp = await fetch(
      'https://www.nseindia.com/api/option-chain-indices?symbol=NIFTY',
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
          Accept: 'application/json',
          Referer: 'https://www.nseindia.com/option-chain',
          Cookie: cookieHeader,
        },
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!ocResp.ok) {
      return {
        ltp: null,
        source: 'nse_blocked',
        weeklyExpiry: null,
        expiryDates: [],
        contractSymbol: null,
        optionChain: {},
        optionCandles: [],
        optionCandlesBySymbol: {},
      };
    }
    const ocJson = (await ocResp.json()) as {
      records?: {
        expiryDates?: string[];
        data?: Array<{
          strikePrice?: number;
          expiryDate?: string;
          CE?: { lastPrice?: number };
          PE?: { lastPrice?: number };
        }>;
      };
    };
    const expiryDates = ocJson.records?.expiryDates ?? [];
    const targetExpiry = expiryDates[expiryIndex] ?? expiryDates[0] ?? null;
    const optionChain: Record<number, OptionChainStrikeQuote> = {};
    for (const r of ocJson.records?.data ?? []) {
      if (
        typeof r.strikePrice === 'number' &&
        Math.abs(r.strikePrice - strike) <= 1200 &&
        (!targetExpiry || r.expiryDate === targetExpiry)
      ) {
        optionChain[r.strikePrice] = {
          ceLtp:
            typeof r.CE?.lastPrice === 'number' && r.CE.lastPrice > 0
              ? Number(r.CE.lastPrice.toFixed(2))
              : null,
          peLtp:
            typeof r.PE?.lastPrice === 'number' && r.PE.lastPrice > 0
              ? Number(r.PE.lastPrice.toFixed(2))
              : null,
          ceSymbol: null,
          peSymbol: null,
        };
      }
    }
    const row = ocJson.records?.data?.find(
      (r) => r.strikePrice === strike && (!targetExpiry || r.expiryDate === targetExpiry)
    );
    const ltp = optionType === 'CE' ? row?.CE?.lastPrice : row?.PE?.lastPrice;
    return {
      ltp: typeof ltp === 'number' && ltp > 0 ? Number(ltp.toFixed(2)) : null,
      source: typeof ltp === 'number' && ltp > 0 ? 'nse_option_chain' : 'strike_not_found',
      weeklyExpiry: targetExpiry,
      expiryDates: expiryDates.slice(0, 4),
      contractSymbol: null,
      optionChain,
      optionCandles: [],
      optionCandlesBySymbol: {},
    };
  } catch {
    return {
      ltp: null,
      source: 'nse_unavailable',
      weeklyExpiry: null,
      expiryDates: [],
      contractSymbol: null,
      optionChain: {},
      optionCandles: [],
      optionCandlesBySymbol: {},
    };
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());

  // Fyers API v3 OAuth & TrueIP Static Proxy Routes (orders & check-ip only use TRUEIP_PROXY_URL)
  app.get('/api/fyers/login', (req, res) => {
    void handleFyersLogin(req, res);
  });
  app.get('/api/fyers/callback', (req, res) => {
    void handleFyersCallback(req, res);
  });
  app.get('/api/fyers/callback/', (req, res) => {
    void handleFyersCallback(req, res);
  });
  app.get('/api/fyers/status', (req, res) => {
    void handleFyersStatus(req, res);
  });
  app.post('/api/fyers/logout', (req, res) => {
    void handleFyersLogout(req, res);
  });
  app.get('/api/fyers/check-ip', (req, res) => {
    void handleFyersCheckIp(req, res);
  });
  app.post('/api/fyers/order', (req, res) => {
    void handleFyersOrder(req, res);
  });

  app.get('/api/advance-decline', (req, res) => {
    void handleAdvanceDecline(req, res);
  });

  const fetchNifty5mCandles = async (): Promise<CandlePoint[]> => {
    const headers = {
      'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
      Accept: 'application/json',
    };
    const [yRes, gRes] = await Promise.allSettled([
      fetch('https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?interval=5m&range=5d', {
        headers,
        signal: AbortSignal.timeout(7000),
      }),
      fetch(
        'https://groww.in/v1/api/charting_service/v2/chart/exchange/NSE/segment/CASH/NIFTY/daily?intervalInMinutes=5&minimal=false',
        { headers, signal: AbortSignal.timeout(6000) }
      ),
    ]);

    const byKey = new Map<string, CandlePoint>();
    const nowSec = Math.floor(Date.now() / 1000);

    if (yRes.status === 'fulfilled' && yRes.value.ok) {
      const yJson = (await yRes.value.json()) as YahooChartJson;
      const r0 = yJson.chart?.result?.[0];
      const tsArr = r0?.timestamp ?? [];
      const q = r0?.indicators?.quote?.[0];
      for (let i = 0; i < tsArr.length; i++) {
        const o = q?.open?.[i];
        const h = q?.high?.[i];
        const l = q?.low?.[i];
        const c = q?.close?.[i];
        const v = q?.volume?.[i] ?? 0;
        if (o == null || h == null || l == null || c == null) continue;
        const ts = tsArr[i];
        const { dayKey, hhmm } = getIstDateAndTime(ts);
        if (hhmm < '09:15' || hhmm > '15:30') continue;
        byKey.set(`${dayKey}|${hhmm}`, {
          time: formatIstLabel(ts),
          open: Number(o.toFixed(2)),
          high: Number(h.toFixed(2)),
          low: Number(l.toFixed(2)),
          close: Number(c.toFixed(2)),
          volume: v > 0 ? Math.round(v) : 100000,
          ts,
          isClosed: nowSec >= ts + 300,
        });
      }
    }

    if (gRes.status === 'fulfilled' && gRes.value.ok) {
      const gJson = (await gRes.value.json()) as { candles?: Array<Array<number | null>> };
      for (const row of gJson.candles ?? []) {
        if (!Array.isArray(row) || row.length < 5) continue;
        const rawTs = Number(row[0]);
        const ts = rawTs > 1e12 ? Math.floor(rawTs / 1000) : Math.floor(rawTs);
        const o = row[1];
        const h = row[2];
        const l = row[3];
        const c = row[4];
        const v = row[5] ?? 0;
        if (
          !Number.isFinite(ts) ||
          typeof o !== 'number' ||
          typeof h !== 'number' ||
          typeof l !== 'number' ||
          typeof c !== 'number'
        ) {
          continue;
        }
        const { dayKey, hhmm } = getIstDateAndTime(ts);
        if (hhmm < '09:15' || hhmm > '15:30') continue;
        byKey.set(`${dayKey}|${hhmm}`, {
          time: formatIstLabel(ts),
          open: Number(o.toFixed(2)),
          high: Number(h.toFixed(2)),
          low: Number(l.toFixed(2)),
          close: Number(c.toFixed(2)),
          volume: typeof v === 'number' && v > 0 ? Math.round(v) : 100000,
          ts,
          isClosed: nowSec >= ts + 300,
        });
      }
    }

    const out = Array.from(byKey.values()).sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0));
    for (let k = 0; k < out.length - 1; k++) {
      out[k].isClosed = true;
    }
    return out;
  };

  const fetchNifty60mCandles = async (): Promise<CandlePoint[]> => {
    const headers = {
      'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
      Accept: 'application/json',
    };
    const nowMs = Date.now();
    const nowSec = Math.floor(nowMs / 1000);
    const startMs = nowMs - 45 * 86400 * 1000;
    const growwUrl = `https://groww.in/v1/api/charting_service/v2/chart/exchange/NSE/segment/CASH/NIFTY?startTimeInMillis=${startMs}&endTimeInMillis=${nowMs}&intervalInMinutes=60`;

    const [growwRes, volRes] = await Promise.allSettled([
      fetch(growwUrl, {
        headers,
        signal: AbortSignal.timeout(7000),
      }),
      fetch('https://query1.finance.yahoo.com/v8/finance/chart/NIFTYBEES.NS?interval=60m&range=1mo', {
        headers,
        signal: AbortSignal.timeout(6000),
      }),
    ]);

    const volMap = new Map<number, number>();
    if (volRes.status === 'fulfilled' && volRes.value.ok) {
      try {
        const vj = (await volRes.value.json()) as YahooChartJson;
        const vr = vj.chart?.result?.[0];
        const vTs = vr?.timestamp ?? [];
        const vQ = vr?.indicators?.quote?.[0]?.volume ?? [];
        for (let i = 0; i < vTs.length; i++) {
          const vol = vQ[i];
          if (typeof vol === 'number' && vol > 0) {
            volMap.set(Math.floor(vTs[i] / 3600) * 3600, Math.round(vol));
          }
        }
      } catch {
        // Optional volume proxy
      }
    }

    const pushHourlyRow = (
      out: CandlePoint[],
      ts: number,
      o: number,
      h: number,
      l: number,
      c: number,
      v: number
    ) => {
      const { dayKey, hhmm } = getIstDateAndTime(ts);
      if (hhmm < '09:15' || hhmm > '15:30') return;
      const bucket = Math.floor(ts / 3600) * 3600;
      const mappedVol = v > 0 ? Math.round(v) : volMap.get(bucket) ?? 180000;

      if (hhmm === '15:30' && out.length > 0) {
        const prev = out[out.length - 1];
        const prevMeta = typeof prev.ts === 'number' ? getIstDateAndTime(prev.ts) : null;
        if (prevMeta && prevMeta.dayKey === dayKey && prevMeta.hhmm === '15:15') {
          prev.high = Number(Math.max(prev.high, h).toFixed(2));
          prev.low = Number(Math.min(prev.low, l).toFixed(2));
          prev.close = Number(c.toFixed(2));
          if (mappedVol > 0) prev.volume = prev.volume + mappedVol;
          prev.isClosed = true;
        }
        return;
      }

      // Skip off-grid live ticks (e.g. Yahoo 11:59 / 12:00) and fold into the latest same-day :15 candle
      if (!hhmm.endsWith(':15')) {
        if (out.length > 0) {
          const prev = out[out.length - 1];
          const prevMeta = typeof prev.ts === 'number' ? getIstDateAndTime(prev.ts) : null;
          if (prevMeta && prevMeta.dayKey === dayKey && ts >= (prev.ts ?? 0) && ts - (prev.ts ?? 0) < 3600) {
            prev.high = Number(Math.max(prev.high, h).toFixed(2));
            prev.low = Number(Math.min(prev.low, l).toFixed(2));
            prev.close = Number(c.toFixed(2));
          }
        }
        return;
      }

      out.push({
        time: formatIstLabel(ts),
        open: Number(o.toFixed(2)),
        high: Number(h.toFixed(2)),
        low: Number(l.toFixed(2)),
        close: Number(c.toFixed(2)),
        volume: mappedVol,
        ts,
        isClosed: hhmm === '15:15' ? nowSec >= ts + 900 : nowSec >= ts + 3600,
      });
    };

    // Primary: Groww 60m (accurate NSE closing auction prints, clean :15 hourly bars)
    if (growwRes.status === 'fulfilled' && growwRes.value.ok) {
      try {
        const gJson = (await growwRes.value.json()) as {
          candles?: Array<Array<number | null>>;
        };
        const out: CandlePoint[] = [];
        const sorted = [...(gJson.candles ?? [])].sort((a, b) => Number(a[0]) - Number(b[0]));
        for (const row of sorted) {
          if (!Array.isArray(row) || row.length < 5) continue;
          const rawTs = Number(row[0]);
          const ts = rawTs > 1e12 ? Math.floor(rawTs / 1000) : Math.floor(rawTs);
          const o = row[1];
          const h = row[2];
          const l = row[3];
          const c = row[4];
          const v = row[5] ?? 0;
          if (o == null || h == null || l == null || c == null) continue;
          pushHourlyRow(out, ts, o, h, l, c, typeof v === 'number' ? v : 0);
        }
        if (out.length >= 40) {
          for (let k = 0; k < out.length - 1; k++) {
            out[k].isClosed = true;
          }
          return out;
        }
      } catch {
        // Fall through to Yahoo fallback
      }
    }

    // Fallback: Yahoo 60m 1mo (filtered strictly to :15 hourly bars)
    const idxRes = await fetch(
      'https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?interval=60m&range=1mo',
      { headers, signal: AbortSignal.timeout(7000) }
    ).catch(() => null);
    if (!idxRes || !idxRes.ok) return [];

    const json = (await idxRes.json()) as YahooChartJson;
    const r0 = json.chart?.result?.[0];
    const tsArr = r0?.timestamp ?? [];
    const q = r0?.indicators?.quote?.[0];
    if (!q || tsArr.length === 0) return [];

    const out: CandlePoint[] = [];
    for (let i = 0; i < tsArr.length; i++) {
      const o = q.open?.[i];
      const h = q.high?.[i];
      const l = q.low?.[i];
      const c = q.close?.[i];
      const v = q.volume?.[i] ?? 0;
      if (o == null || h == null || l == null || c == null) continue;
      pushHourlyRow(out, tsArr[i], o, h, l, c, typeof v === 'number' ? v : 0);
    }
    for (let k = 0; k < out.length - 1; k++) {
      out[k].isClosed = true;
    }
    return out;
  };

  app.get('/api/nifty-live', async (req, res) => {
    const requestedStrike = Number(req.query.strike) || 0;
    const requestedType = req.query.type === 'PE' ? 'PE' : 'CE';
    const expiryIndex = Math.max(0, Math.min(3, Number(req.query.expiryIndex) || 0));
    const rawContracts = typeof req.query.contracts === 'string' ? req.query.contracts : '';
    const extraContracts = rawContracts
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const [{ candles, spotSource }, candles5m, candles60m] = await Promise.all([
        fetchNifty15mCandles(),
        fetchNifty5mCandles().catch(() => [] as CandlePoint[]),
        fetchNifty60mCandles().catch(() => [] as CandlePoint[]),
      ]);
      const latestSpot = candles[candles.length - 1]?.close ?? 0;
      const atmStrike = requestedStrike || Math.round(latestSpot / 50) * 50;
      const oc = await fetchLiveOptionChain(
        atmStrike,
        requestedType,
        expiryIndex,
        extraContracts
      );

      const lastUpdatedIst = `${new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(new Date())} IST`;

      res.json({
        ok: true,
        spot: latestSpot,
        spotSource,
        atmStrike,
        optionLtp: oc.ltp,
        optionSource: oc.source,
        weeklyExpiry: oc.weeklyExpiry,
        expiryDates: oc.expiryDates,
        contractSymbol: oc.contractSymbol,
        optionChain: oc.optionChain,
        optionCandles: oc.optionCandles,
        optionCandlesBySymbol: oc.optionCandlesBySymbol,
        lastUpdatedIst,
        candles,
        candles5m,
        candles60m,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to fetch live market feed',
      });
    }
  });

  let btstBacktestCache: { ts: number; payload: Record<string, unknown> } | null = null;

  app.get('/api/btst-backtest', async (_req, res) => {
    const nowMs = Date.now();
    if (btstBacktestCache && nowMs - btstBacktestCache.ts < 5 * 60_000) {
      return res.json(btstBacktestCache.payload);
    }

    try {
      const headers = {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
        Accept: 'application/json',
      };
      const formatIstFull = (epochSec: number) => {
        const parts = new Intl.DateTimeFormat('en-IN', {
          timeZone: 'Asia/Kolkata',
          year: '2-digit',
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).formatToParts(new Date(epochSec * 1000));
        const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
        const dateKey = `${get('day')} ${get('month')} ${get('year')}`;
        const hhmm = `${get('hour')}:${get('minute')}`;
        return { label: `${dateKey} ${hhmm}`, dateKey, hhmm };
      };

      const oneYearAgo = nowMs - 365 * 86400 * 1000;
      const chunkMs = 50 * 86400 * 1000;
      const chunks: Array<[number, number]> = [];
      for (let start = oneYearAgo; start < nowMs; start += chunkMs) {
        chunks.push([start, Math.min(nowMs, start + chunkMs)]);
      }

      const chunkResults = await Promise.allSettled(
        chunks.map(async ([s, e]) => {
          const url = `https://groww.in/v1/api/charting_service/v2/chart/exchange/NSE/segment/CASH/NIFTY?startTimeInMillis=${s}&endTimeInMillis=${e}&intervalInMinutes=5`;
          const r = await fetch(url, { headers, signal: AbortSignal.timeout(9000) });
          if (!r.ok) throw new Error(`Groww 5m returned ${r.status}`);
          const json = (await r.json()) as { candles?: Array<Array<number | null>> };
          return json.candles ?? [];
        })
      );

      const byTs = new Map<number, CandlePoint>();
      const daySet = new Set<string>();
      const nowSec = Math.floor(nowMs / 1000);

      for (const result of chunkResults) {
        if (result.status !== 'fulfilled') continue;
        for (const row of result.value) {
          if (!Array.isArray(row) || row.length < 5) continue;
          const rawTs = Number(row[0]);
          const tsSec = rawTs > 1e12 ? Math.floor(rawTs / 1000) : Math.floor(rawTs);
          const o = row[1];
          const h = row[2];
          const l = row[3];
          const c = row[4];
          const v = row[5] ?? 0;
          if (
            !Number.isFinite(tsSec) ||
            typeof o !== 'number' ||
            typeof h !== 'number' ||
            typeof l !== 'number' ||
            typeof c !== 'number'
          ) {
            continue;
          }
          const { label, dateKey, hhmm } = formatIstFull(tsSec);
          if (hhmm < '09:15' || hhmm > '15:30') continue;
          daySet.add(dateKey);
          byTs.set(tsSec, {
            time: label,
            open: Number(o.toFixed(2)),
            high: Number(h.toFixed(2)),
            low: Number(l.toFixed(2)),
            close: Number(c.toFixed(2)),
            volume: typeof v === 'number' && v > 0 ? Math.round(v) : 100000,
            ts: tsSec,
            isClosed: nowSec >= tsSec + 300,
          });
        }
      }

      let source = 'groww_1y_real_5m';
      if (byTs.size < 200) {
        const yRes = await fetch(
          'https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?interval=5m&range=60d',
          { headers, signal: AbortSignal.timeout(9000) }
        );
        if (!yRes.ok) throw new Error(`Fallback Yahoo 5m returned ${yRes.status}`);
        const yJson = (await yRes.json()) as YahooChartJson;
        const r0 = yJson.chart?.result?.[0];
        const tsArr = r0?.timestamp ?? [];
        const q = r0?.indicators?.quote?.[0];
        for (let i = 0; i < tsArr.length; i++) {
          const o = q?.open?.[i];
          const h = q?.high?.[i];
          const l = q?.low?.[i];
          const c = q?.close?.[i];
          const v = q?.volume?.[i] ?? 0;
          if (o == null || h == null || l == null || c == null) continue;
          const { label, dateKey, hhmm } = formatIstFull(tsArr[i]);
          if (hhmm < '09:15' || hhmm > '15:30') continue;
          daySet.add(dateKey);
          byTs.set(tsArr[i], {
            time: label,
            open: Number(o.toFixed(2)),
            high: Number(h.toFixed(2)),
            low: Number(l.toFixed(2)),
            close: Number(c.toFixed(2)),
            volume: v > 0 ? Math.round(v) : 100000,
            ts: tsArr[i],
            isClosed: nowSec >= tsArr[i] + 300,
          });
        }
        source = 'yahoo_60d_real_5m';
      }

      const candles = Array.from(byTs.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, bar]) => bar);

      if (candles.length < 50) {
        throw new Error('Unable to fetch real 5-minute NIFTY 50 history');
      }

      const payload = {
        ok: true,
        source,
        tradingDays: daySet.size,
        fromDate: candles[0]?.time.split(' ').slice(0, 3).join(' ') ?? '',
        toDate: candles[candles.length - 1]?.time.split(' ').slice(0, 3).join(' ') ?? '',
        candles,
      };
      btstBacktestCache = { ts: Date.now(), payload };
      res.json(payload);
    } catch (err) {
      if (btstBacktestCache) {
        return res.json(btstBacktestCache.payload);
      }
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to fetch 1-year 5m NIFTY history',
      });
    }
  });

  let divergenceCache: { ts: number; payload: Record<string, unknown> } | null = null;

  app.get('/api/index-divergence', async (_req, res) => {
    const nowMs = Date.now();
    if (divergenceCache && nowMs - divergenceCache.ts < 10_000) {
      return res.json(divergenceCache.payload);
    }
    try {
      const headers = {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
        Accept: 'application/json',
      };

      const fetchYahooChart = async (
        symbol: string,
        interval: '1m' | '1d',
        range: '5d' | '1mo'
      ) => {
        const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
          symbol
        )}?interval=${interval}&range=${range}`;
        const r = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
        if (!r.ok) throw new Error(`Yahoo ${symbol} ${interval} returned ${r.status}`);
        return (await r.json()) as YahooChartJson;
      };

      const fetchGrowwDaily1m = async (indexSymbol: 'NIFTY' | 'BANKNIFTY') => {
        const url = `https://groww.in/v1/api/charting_service/v2/chart/exchange/NSE/segment/CASH/${indexSymbol}/daily?intervalInMinutes=1&minimal=false`;
        const r = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });
        if (!r.ok) throw new Error(`Groww ${indexSymbol} 1m returned ${r.status}`);
        const json = (await r.json()) as { candles?: Array<Array<number | null>> };
        return json.candles ?? [];
      };

      const fetchGrowwDaily1d = async (indexSymbol: 'NIFTY' | 'BANKNIFTY') => {
        const endMs = Date.now();
        const startMs = endMs - 14 * 86400 * 1000;
        const url = `https://groww.in/v1/api/charting_service/v2/chart/exchange/NSE/segment/CASH/${indexSymbol}?startTimeInMillis=${startMs}&endTimeInMillis=${endMs}&intervalInMinutes=1440`;
        const r = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });
        if (!r.ok) throw new Error(`Groww ${indexSymbol} 1d returned ${r.status}`);
        const json = (await r.json()) as { candles?: Array<Array<number | null>> };
        return json.candles ?? [];
      };

      const [
        n1mRes,
        b1mRes,
        ndRes,
        bdRes,
        gNiftyRes,
        gBnfRes,
        gNifty1dRes,
        gBnf1dRes,
      ] = await Promise.allSettled([
        fetchYahooChart('^NSEI', '1m', '5d'),
        fetchYahooChart('^NSEBANK', '1m', '5d'),
        fetchYahooChart('^NSEI', '1d', '1mo'),
        fetchYahooChart('^NSEBANK', '1d', '1mo'),
        fetchGrowwDaily1m('NIFTY'),
        fetchGrowwDaily1m('BANKNIFTY'),
        fetchGrowwDaily1d('NIFTY'),
        fetchGrowwDaily1d('BANKNIFTY'),
      ]);

      const n1mJson = n1mRes.status === 'fulfilled' ? n1mRes.value : null;
      const b1mJson = b1mRes.status === 'fulfilled' ? b1mRes.value : null;
      const ndJson = ndRes.status === 'fulfilled' ? ndRes.value : null;
      const bdJson = bdRes.status === 'fulfilled' ? bdRes.value : null;
      const gNiftyRows = gNiftyRes.status === 'fulfilled' ? gNiftyRes.value : [];
      const gBnfRows = gBnfRes.status === 'fulfilled' ? gBnfRes.value : [];
      const gNifty1dRows = gNifty1dRes.status === 'fulfilled' ? gNifty1dRes.value : [];
      const gBnf1dRows = gBnf1dRes.status === 'fulfilled' ? gBnf1dRes.value : [];

      if (!n1mJson && gNiftyRows.length === 0) {
        throw new Error('Unable to fetch NIFTY 50 & BANK NIFTY tick data');
      }

      const todayIstMeta = getIstDateAndTime(Math.floor(Date.now() / 1000));
      const todayKey = todayIstMeta.dayKey;

      const formatDayDisplay = (dayKey: string): string => {
        const [y, m, d] = dayKey.split('-').map(Number);
        const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
        const label = new Intl.DateTimeFormat('en-IN', {
          timeZone: 'Asia/Kolkata',
          day: '2-digit',
          month: 'short',
        }).format(dt);
        return dayKey === todayKey ? `Today · ${label}` : label;
      };

      const extractDailyCloseMap = (
        yahooJson: YahooChartJson | null,
        groww1dRows: Array<Array<number | null>>
      ) => {
        const map = new Map<string, number>();
        const r0 = yahooJson?.chart?.result?.[0];
        const tsArr = r0?.timestamp ?? [];
        const closes = r0?.indicators?.quote?.[0]?.close ?? [];
        for (let i = 0; i < tsArr.length; i++) {
          const c = closes[i];
          if (typeof c === 'number' && Number.isFinite(c)) {
            map.set(getIstDateAndTime(tsArr[i]).dayKey, Number(c.toFixed(2)));
          }
        }
        // Overlay official NSE daily closes from Groww 1d so yesterday is never missing/stale
        for (const row of groww1dRows) {
          if (!Array.isArray(row) || row.length < 5) continue;
          const rawTs = Number(row[0]);
          const tsSec = rawTs > 1e12 ? Math.floor(rawTs / 1000) : Math.floor(rawTs);
          const c = row[4];
          if (Number.isFinite(tsSec) && typeof c === 'number' && Number.isFinite(c) && c > 0) {
            map.set(getIstDateAndTime(tsSec).dayKey, Number(c.toFixed(2)));
          }
        }
        return map;
      };

      const niftyDailyMap = extractDailyCloseMap(ndJson, gNifty1dRows);
      const bnfDailyMap = extractDailyCloseMap(bdJson, gBnf1dRows);

      const extract1mByDay = (
        yahooJson: YahooChartJson | null,
        growwRows: Array<Array<number | null>>
      ) => {
        const dayMap = new Map<string, Map<string, { ts: number; close: number }>>();
        const putPoint = (tsSec: number, closeVal: number) => {
          const { dayKey, hhmm } = getIstDateAndTime(tsSec);
          if (hhmm < '09:15' || hhmm > '15:30') return;
          let tMap = dayMap.get(dayKey);
          if (!tMap) {
            tMap = new Map();
            dayMap.set(dayKey, tMap);
          }
          tMap.set(hhmm, { ts: tsSec, close: Number(closeVal.toFixed(2)) });
        };

        const r0 = yahooJson?.chart?.result?.[0];
        const yTs = r0?.timestamp ?? [];
        const yClose = r0?.indicators?.quote?.[0]?.close ?? [];
        for (let i = 0; i < yTs.length; i++) {
          const c = yClose[i];
          if (typeof c === 'number' && Number.isFinite(c)) {
            putPoint(yTs[i], c);
          }
        }

        for (const row of growwRows) {
          if (!Array.isArray(row) || row.length < 5) continue;
          const rawTs = Number(row[0]);
          const tsSec = rawTs > 1e12 ? Math.floor(rawTs / 1000) : Math.floor(rawTs);
          const c = row[4];
          if (Number.isFinite(tsSec) && typeof c === 'number' && Number.isFinite(c)) {
            putPoint(tsSec, c);
          }
        }

        return dayMap;
      };

      const nifty1mByDay = extract1mByDay(n1mJson, gNiftyRows);
      const bnf1mByDay = extract1mByDay(b1mJson, gBnfRows);

      const allTradingDays = Array.from(
        new Set([...nifty1mByDay.keys(), ...bnf1mByDay.keys()])
      )
        .filter((d) => (nifty1mByDay.get(d)?.size ?? 0) > 0 && (bnf1mByDay.get(d)?.size ?? 0) > 0)
        .sort()
        .slice(-1);

      const sortedNiftyDailyKeys = Array.from(niftyDailyMap.keys()).sort();
      const sortedBnfDailyKeys = Array.from(bnfDailyMap.keys()).sort();

      const getPrevClose = (
        dayKey: string,
        dailyMap: Map<string, number>,
        sortedKeys: string[],
        ticksMap: Map<string, Map<string, { ts: number; close: number }>>
      ): number => {
        const priorDaily = sortedKeys.filter((k) => k < dayKey);
        const latestPriorDaily = priorDaily[priorDaily.length - 1] ?? '';
        const prior1mDays = Array.from(ticksMap.keys())
          .filter((k) => k < dayKey)
          .sort();
        const latestPrior1m = prior1mDays[prior1mDays.length - 1] ?? '';

        if (latestPrior1m && latestPrior1m > latestPriorDaily) {
          const prevTicks = ticksMap.get(latestPrior1m);
          if (prevTicks && prevTicks.size > 0) {
            const times = Array.from(prevTicks.keys()).sort();
            return prevTicks.get(times[times.length - 1])!.close;
          }
        }
        if (latestPriorDaily) {
          const val = dailyMap.get(latestPriorDaily);
          if (val !== undefined) return val;
        }
        if (prior1mDays.length > 0) {
          const prevTicks = ticksMap.get(prior1mDays[prior1mDays.length - 1]);
          if (prevTicks && prevTicks.size > 0) {
            const times = Array.from(prevTicks.keys()).sort();
            return prevTicks.get(times[times.length - 1])!.close;
          }
        }
        const currTicks = ticksMap.get(dayKey);
        if (currTicks && currTicks.size > 0) {
          const times = Array.from(currTicks.keys()).sort();
          return currTicks.get(times[0])!.close;
        }
        return 0;
      };

      const daySummaries = allTradingDays.map((dayKey) => {
        const nMap = nifty1mByDay.get(dayKey)!;
        const bMap = bnf1mByDay.get(dayKey)!;
        const nPrevClose = getPrevClose(dayKey, niftyDailyMap, sortedNiftyDailyKeys, nifty1mByDay);
        const bPrevClose = getPrevClose(dayKey, bnfDailyMap, sortedBnfDailyKeys, bnf1mByDay);

        const matchedTimes = Array.from(nMap.keys())
          .filter((t) => bMap.has(t))
          .sort();

        const ticks = matchedTimes.map((hhmm) => {
          const np = nMap.get(hhmm)!;
          const bp = bMap.get(hhmm)!;
          const nChg = Number((np.close - nPrevClose).toFixed(2));
          const bChg = Number((bp.close - bPrevClose).toFixed(2));
          const nPct = nPrevClose > 0 ? Number(((nChg / nPrevClose) * 100).toFixed(2)) : 0;
          const bPct = bPrevClose > 0 ? Number(((bChg / bPrevClose) * 100).toFixed(2)) : 0;
          const nColor: 'GREEN' | 'RED' | 'FLAT' =
            nChg > 0 ? 'GREEN' : nChg < 0 ? 'RED' : 'FLAT';
          const bColor: 'GREEN' | 'RED' | 'FLAT' =
            bChg > 0 ? 'GREEN' : bChg < 0 ? 'RED' : 'FLAT';

          const diversionState =
            nColor === 'GREEN' && bColor === 'RED'
              ? 'NIFTY_GREEN_BNF_RED'
              : nColor === 'RED' && bColor === 'GREEN'
                ? 'NIFTY_RED_BNF_GREEN'
                : nColor === 'GREEN' && bColor === 'GREEN'
                  ? 'BOTH_GREEN'
                  : nColor === 'RED' && bColor === 'RED'
                    ? 'BOTH_RED'
                    : 'FLAT';
          const isDivergent =
            diversionState === 'NIFTY_GREEN_BNF_RED' ||
            diversionState === 'NIFTY_RED_BNF_GREEN';

          return {
            ts: np.ts,
            dayKey,
            hhmm,
            niftySpot: np.close,
            niftyChange: nChg,
            niftyChangePct: nPct,
            niftyColor: nColor,
            bankNiftySpot: bp.close,
            bankNiftyChange: bChg,
            bankNiftyChangePct: bPct,
            bankNiftyColor: bColor,
            diversionState: diversionState as
              | 'NIFTY_GREEN_BNF_RED'
              | 'NIFTY_RED_BNF_GREEN'
              | 'BOTH_GREEN'
              | 'BOTH_RED'
              | 'FLAT',
            isDivergent,
          };
        });

        const segments: Array<{
          fromTime: string;
          toTime: string;
          state:
            | 'NIFTY_GREEN_BNF_RED'
            | 'NIFTY_RED_BNF_GREEN'
            | 'BOTH_GREEN'
            | 'BOTH_RED'
            | 'FLAT';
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
        }> = [];

        for (const tk of ticks) {
          const prevSeg = segments[segments.length - 1];
          if (!prevSeg || prevSeg.state !== tk.diversionState) {
            segments.push({
              fromTime: tk.hhmm,
              toTime: tk.hhmm,
              state: tk.diversionState,
              isDivergent: tk.isDivergent,
              tickCount: 1,
              startNifty: tk.niftySpot,
              startNiftyPct: tk.niftyChangePct,
              startBankNifty: tk.bankNiftySpot,
              startBankNiftyPct: tk.bankNiftyChangePct,
              endNifty: tk.niftySpot,
              endNiftyPct: tk.niftyChangePct,
              endBankNifty: tk.bankNiftySpot,
              endBankNiftyPct: tk.bankNiftyChangePct,
            });
          } else {
            prevSeg.toTime = tk.hhmm;
            prevSeg.tickCount += 1;
            prevSeg.endNifty = tk.niftySpot;
            prevSeg.endNiftyPct = tk.niftyChangePct;
            prevSeg.endBankNifty = tk.bankNiftySpot;
            prevSeg.endBankNiftyPct = tk.bankNiftyChangePct;
          }
        }

        const lastTick = ticks[ticks.length - 1] ?? null;
        const nGreenBRed = ticks.filter(
          (t) => t.diversionState === 'NIFTY_GREEN_BNF_RED'
        ).length;
        const nRedBGreen = ticks.filter(
          (t) => t.diversionState === 'NIFTY_RED_BNF_GREEN'
        ).length;
        const divCount = nGreenBRed + nRedBGreen;

        return {
          dayKey,
          label: formatDayDisplay(dayKey),
          isToday: dayKey === todayKey,
          niftyPrevClose: nPrevClose,
          bankNiftyPrevClose: bPrevClose,
          niftyCloseOrLive: lastTick?.niftySpot ?? nPrevClose,
          bankNiftyCloseOrLive: lastTick?.bankNiftySpot ?? bPrevClose,
          niftyChange: lastTick?.niftyChange ?? 0,
          niftyChangePct: lastTick?.niftyChangePct ?? 0,
          bankNiftyChange: lastTick?.bankNiftyChange ?? 0,
          bankNiftyChangePct: lastTick?.bankNiftyChangePct ?? 0,
          niftyColor: lastTick?.niftyColor ?? 'FLAT',
          bankNiftyColor: lastTick?.bankNiftyColor ?? 'FLAT',
          totalTicks: ticks.length,
          diversionTicks: divCount,
          niftyGreenBnfRedTicks: nGreenBRed,
          niftyRedBnfGreenTicks: nRedBGreen,
          hadDiversion: divCount > 0,
          closedInDiversion: Boolean(lastTick?.isDivergent),
          currentOrCloseState: lastTick?.diversionState ?? 'FLAT',
          segments,
          ticks,
        };
      });

      const newestFirst = [...daySummaries].reverse();
      const latestDay = newestFirst[0] ?? null;
      const latestTick =
        latestDay && latestDay.ticks.length > 0
          ? latestDay.ticks[latestDay.ticks.length - 1]
          : null;

      const lastUpdatedIst = `${new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(new Date())} IST`;

      const payload = {
        ok: true,
        source:
          gNiftyRows.length > 0 || gBnfRows.length > 0
            ? 'yahoo_1m_5d + groww_live_1m'
            : 'yahoo_1m_5d',
        lastUpdatedIst,
        latestTick,
        days: newestFirst,
      };
      divergenceCache = { ts: Date.now(), payload };
      res.json(payload);
    } catch (err) {
      if (divergenceCache) {
        return res.json(divergenceCache.payload);
      }
      res.status(502).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Unable to fetch NIFTY 50 & BANK NIFTY divergence feed',
      });
    }
  });

  app.get('/api/nifty-backtest', async (_req, res) => {
    try {
      const formatIstFull = (epochSec: number) => {
        const parts = new Intl.DateTimeFormat('en-IN', {
          timeZone: 'Asia/Kolkata',
          year: '2-digit',
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).formatToParts(new Date(epochSec * 1000));
        const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
        const hhmm = `${get('hour')}:${get('minute')}`;
        return { label: `${get('day')} ${get('month')} ${get('year')} ${hhmm}`, hhmm };
      };

      const fetchSeries = async (symbol: string, interval: '15m' | '60m', range: '60d' | '1y') => {
        const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
          symbol
        )}?interval=${interval}&range=${range}`;
        const r = await fetch(url, {
          headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36' },
          signal: AbortSignal.timeout(9000),
        });
        if (!r.ok) throw new Error(`Yahoo ${symbol} ${interval} returned ${r.status}`);
        const json = (await r.json()) as {
          chart?: {
            result?: Array<{
              timestamp?: number[];
              indicators?: {
                quote?: Array<{
                  open?: Array<number | null>;
                  high?: Array<number | null>;
                  low?: Array<number | null>;
                  close?: Array<number | null>;
                  volume?: Array<number | null>;
                }>;
              };
            }>;
          };
        };
        const res0 = json.chart?.result?.[0];
        const tsArr = res0?.timestamp ?? [];
        const q = res0?.indicators?.quote?.[0];
        const rows: Array<{
          ts: number;
          open: number;
          high: number;
          low: number;
          close: number;
          volume: number;
        }> = [];
        if (!q) return rows;
        for (let i = 0; i < tsArr.length; i++) {
          const o = q.open?.[i];
          const h = q.high?.[i];
          const l = q.low?.[i];
          const c = q.close?.[i];
          if (o == null || h == null || l == null || c == null) continue;
          rows.push({
            ts: tsArr[i],
            open: Number(o),
            high: Number(h),
            low: Number(l),
            close: Number(c),
            volume: Math.round(q.volume?.[i] ?? 0),
          });
        }
        return rows;
      };

      const emptyVolLookup: VolumeLookup = {
        volumeByLabel: new Map(),
        volumeByBucket: new Map(),
        latestVolBucket: 0,
        latestVolValue: 0,
      };

      const [idx15Res, vol15Res, idx60Res, vol60Res, growwTailRes] = await Promise.allSettled([
        fetchSeries('^NSEI', '15m', '60d'),
        fetchSeries('NIFTYBEES.NS', '15m', '60d'),
        fetchSeries('^NSEI', '60m', '1y'),
        fetchSeries('NIFTYBEES.NS', '60m', '1y'),
        fetchGrowwNifty15m(emptyVolLookup),
      ]);

      const idx15 = idx15Res.status === 'fulfilled' ? idx15Res.value : [];
      const vol15 = vol15Res.status === 'fulfilled' ? vol15Res.value : [];
      const idx60 = idx60Res.status === 'fulfilled' ? idx60Res.value : [];
      const vol60 = vol60Res.status === 'fulfilled' ? vol60Res.value : [];
      const growwTail = growwTailRes.status === 'fulfilled' ? growwTailRes.value : [];

      if (idx15.length === 0 && idx60.length === 0) {
        throw new Error('Unable to fetch 1-year NIFTY 50 history');
      }

      const vol15Map = new Map<number, number>();
      for (const v of vol15) if (v.volume > 0) vol15Map.set(Math.floor(v.ts / 900) * 900, v.volume);
      const vol60Map = new Map<number, number>();
      for (const v of vol60) if (v.volume > 0) vol60Map.set(Math.floor(v.ts / 3600) * 3600, v.volume);

      const first15Ts = idx15.length > 0 ? idx15[0].ts : Number.MAX_SAFE_INTEGER;
      const expandedBars: CandlePoint[] = [];

      for (const hb of idx60.filter((b) => b.ts + 3600 <= first15Ts)) {
        const vol = hb.volume > 0 ? hb.volume : vol60Map.get(Math.floor(hb.ts / 3600) * 3600) ?? 180000;
        const { label, hhmm } = formatIstFull(hb.ts);
        if (hhmm >= '15:15') {
          expandedBars.push({
            time: label,
            open: Number(hb.open.toFixed(2)),
            high: Number(hb.high.toFixed(2)),
            low: Number(hb.low.toFixed(2)),
            close: Number(hb.close.toFixed(2)),
            volume: Math.max(1000, vol),
          });
          continue;
        }
        const bull = hb.close >= hb.open;
        const wp1 = bull ? hb.low + (hb.open - hb.low) * 0.25 : hb.high - (hb.high - hb.open) * 0.25;
        const wp2 = bull ? hb.low + (hb.high - hb.low) * 0.55 : hb.high - (hb.high - hb.low) * 0.55;
        const wp3 = bull ? hb.high - (hb.high - hb.close) * 0.2 : hb.low + (hb.close - hb.low) * 0.2;
        const anchors = [hb.open, wp1, wp2, wp3, hb.close];
        const subVol = Math.max(1000, Math.round(vol / 4));
        for (let s = 0; s < 4; s++) {
          const so = anchors[s];
          const sc = anchors[s + 1];
          let sh = Math.max(so, sc);
          let sl = Math.min(so, sc);
          if (bull) {
            if (s === 0) sl = hb.low;
            if (s === 2) sh = hb.high;
          } else {
            if (s === 0) sh = hb.high;
            if (s === 2) sl = hb.low;
          }
          expandedBars.push({
            time: formatIstFull(hb.ts + s * 900).label,
            open: Number(so.toFixed(2)),
            high: Number(sh.toFixed(2)),
            low: Number(sl.toFixed(2)),
            close: Number(sc.toFixed(2)),
            volume: subVol,
          });
        }
      }

      const growwByBucket = new Map<number, CandlePoint>();
      for (const gb of growwTail) {
        if (typeof gb.ts === 'number') {
          growwByBucket.set(Math.floor(gb.ts / 900) * 900, gb);
        }
      }

      const real15Bars: CandlePoint[] = idx15.map((b) => {
        const bucket = Math.floor(b.ts / 900) * 900;
        const gb = growwByBucket.get(bucket);
        const vol = b.volume > 0 ? b.volume : vol15Map.get(bucket) ?? 150000;
        if (gb) {
          return {
            time: formatIstFull(b.ts).label,
            open: gb.open,
            high: gb.high,
            low: gb.low,
            close: gb.close,
            volume: vol,
          };
        }
        return {
          time: formatIstFull(b.ts).label,
          open: Number(b.open.toFixed(2)),
          high: Number(b.high.toFixed(2)),
          low: Number(b.low.toFixed(2)),
          close: Number(b.close.toFixed(2)),
          volume: vol,
        };
      });

      const lastYahooBucket =
        idx15.length > 0 ? Math.floor(idx15[idx15.length - 1].ts / 900) * 900 : 0;
      for (const gb of growwTail) {
        if (typeof gb.ts === 'number') {
          const bucket = Math.floor(gb.ts / 900) * 900;
          if (bucket > lastYahooBucket) {
            real15Bars.push({
              time: formatIstFull(gb.ts).label,
              open: gb.open,
              high: gb.high,
              low: gb.low,
              close: gb.close,
              volume: gb.volume > 0 ? gb.volume : vol15Map.get(bucket) ?? 150000,
            });
          }
        }
      }

      const hourlyCandles: CandlePoint[] = [];
      for (const hb of idx60) {
        const { label, hhmm } = formatIstFull(hb.ts);
        if (hhmm < '09:15' || hhmm > '15:30') continue;
        const dateKey = label.split(' ').slice(0, 3).join(' ');
        const vol =
          hb.volume > 0 ? hb.volume : vol60Map.get(Math.floor(hb.ts / 3600) * 3600) ?? 180000;
        if (hhmm === '15:30' && hourlyCandles.length > 0) {
          const prev = hourlyCandles[hourlyCandles.length - 1];
          const prevDay = prev.time.split(' ').slice(0, 3).join(' ');
          if (prevDay === dateKey && prev.time.endsWith('15:15')) {
            prev.high = Number(Math.max(prev.high, hb.high).toFixed(2));
            prev.low = Number(Math.min(prev.low, hb.low).toFixed(2));
            prev.close = Number(hb.close.toFixed(2));
            prev.volume = prev.volume + Math.max(0, vol);
            continue;
          }
          continue;
        }
        if (!hhmm.endsWith(':15')) continue;
        hourlyCandles.push({
          time: label,
          open: Number(hb.open.toFixed(2)),
          high: Number(hb.high.toFixed(2)),
          low: Number(hb.low.toFixed(2)),
          close: Number(hb.close.toFixed(2)),
          volume: Math.max(1000, vol),
          ts: hb.ts,
        });
      }

      const combined = [...expandedBars, ...real15Bars];
      const fromDate = combined[0]?.time.split(' ').slice(0, 3).join(' ') ?? '';
      const toDate = combined[combined.length - 1]?.time.split(' ').slice(0, 3).join(' ') ?? '';

      res.json({
        ok: true,
        source: 'yahoo_1y_hybrid_15m',
        real15mCount: real15Bars.length,
        expanded60mCount: expandedBars.length,
        hourlyCount: hourlyCandles.length,
        fromDate,
        toDate,
        candles: combined,
        hourlyCandles,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to fetch 1-year NIFTY history',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
