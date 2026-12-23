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

interface VercelRequestLike {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
}

interface VercelResponseLike {
  setHeader: (name: string, value: string) => void;
  status: (statusCode: number) => {
    json: (body: unknown) => void;
  };
}

function getQueryParam(
  query: Record<string, string | string[] | undefined> | undefined,
  key: string
): string | undefined {
  const val = query?.[key];
  return Array.isArray(val) ? val[0] : val;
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

async function fetchYahooNifty15m(): Promise<CandlePoint[]> {
  const indexUrl =
    'https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?interval=15m&range=5d';
  const volProxyUrl =
    'https://query1.finance.yahoo.com/v8/finance/chart/NIFTYBEES.NS?interval=15m&range=5d';
  const headers = {
    'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
  };

  const [idxResult, volResult] = await Promise.allSettled([
    fetch(indexUrl, { headers, signal: AbortSignal.timeout(8000) }),
    fetch(volProxyUrl, { headers, signal: AbortSignal.timeout(6000) }),
  ]);

  if (idxResult.status !== 'fulfilled' || !idxResult.value.ok) {
    const status = idxResult.status === 'fulfilled' ? idxResult.value.status : 'timeout';
    throw new Error(`Yahoo Finance returned ${status}`);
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

  const volumeByLabel = new Map<string, number>();
  const volumeByBucket = new Map<number, number>();
  let latestVolBucket = 0;
  let latestVolValue = 0;

  if (volResult.status === 'fulfilled' && volResult.value.ok) {
    try {
      const volJson = (await volResult.value.json()) as YahooChartJson;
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
    } catch {
      // Optional volume proxy
    }
  }

  const data = (await idxResult.value.json()) as YahooChartJson;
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
        : volumeByBucket.get(bucket) ?? volumeByLabel.get(label) ?? 0;

    if (
      mappedVol === 0 &&
      i === timestamps.length - 1 &&
      latestVolValue > 0 &&
      Math.abs(bucket - latestVolBucket) <= 900
    ) {
      mappedVol = latestVolValue;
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

export default async function handler(
  req: VercelRequestLike,
  res: VercelResponseLike
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method && req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const rawStrike = Number(getQueryParam(req.query, 'strike'));
  const requestedStrike =
    Number.isFinite(rawStrike) && rawStrike >= 1000 && rawStrike <= 100000
      ? Math.round(rawStrike)
      : 0;
  const requestedType = getQueryParam(req.query, 'type') === 'PE' ? 'PE' : 'CE';
  const rawExpiry = Number(getQueryParam(req.query, 'expiryIndex'));
  const expiryIndex = Number.isFinite(rawExpiry)
    ? Math.max(0, Math.min(3, Math.floor(rawExpiry)))
    : 0;
  const rawContracts = getQueryParam(req.query, 'contracts') ?? '';
  const extraContracts = rawContracts
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  try {
    const fetch5mCandles = async (): Promise<CandlePoint[]> => {
      const headers = {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
        Accept: 'application/json',
      };
      const getIstParts = (epochSec: number) => {
        const parts = new Intl.DateTimeFormat('en-IN', {
          timeZone: 'Asia/Kolkata',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).formatToParts(new Date(epochSec * 1000));
        const g = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
        return {
          dayKey: `${g('year')}-${g('month')}-${g('day')}`,
          hhmm: `${g('hour')}:${g('minute')}`,
        };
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
        const yJson = (await yRes.value.json()) as {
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
          const { dayKey, hhmm } = getIstParts(ts);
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
          const { dayKey, hhmm } = getIstParts(ts);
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
      for (let k = 0; k < out.length - 1; k++) out[k].isClosed = true;
      return out;
    };

    const fetch60mCandles = async (): Promise<CandlePoint[]> => {
      const headers = {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
        Accept: 'application/json',
      };
      const getIstParts = (epochSec: number) => {
        const parts = new Intl.DateTimeFormat('en-IN', {
          timeZone: 'Asia/Kolkata',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).formatToParts(new Date(epochSec * 1000));
        const g = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
        return {
          dayKey: `${g('year')}-${g('month')}-${g('day')}`,
          hhmm: `${g('hour')}:${g('minute')}`,
        };
      };
      type Yahoo60Json = {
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
          const vj = (await volRes.value.json()) as Yahoo60Json;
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
        const { dayKey, hhmm } = getIstParts(ts);
        if (hhmm < '09:15' || hhmm > '15:30') return;
        const bucket = Math.floor(ts / 3600) * 3600;
        const mappedVol = v > 0 ? Math.round(v) : volMap.get(bucket) ?? 180000;
        if (hhmm === '15:30' && out.length > 0) {
          const prev = out[out.length - 1];
          const prevMeta = typeof prev.ts === 'number' ? getIstParts(prev.ts) : null;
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
            const prevMeta = typeof prev.ts === 'number' ? getIstParts(prev.ts) : null;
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
            for (let k = 0; k < out.length - 1; k++) out[k].isClosed = true;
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
      const json = (await idxRes.json()) as Yahoo60Json;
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
      for (let k = 0; k < out.length - 1; k++) out[k].isClosed = true;
      return out;
    };

    const [candles, candles5m, candles60m] = await Promise.all([
      fetchYahooNifty15m(),
      fetch5mCandles().catch(() => [] as CandlePoint[]),
      fetch60mCandles().catch(() => [] as CandlePoint[]),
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

    res.status(200).json({
      ok: true,
      spot: latestSpot,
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
}
