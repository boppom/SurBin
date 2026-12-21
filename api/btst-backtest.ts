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

interface VercelRequestLike {
  method?: string;
}

interface VercelResponseLike {
  setHeader: (name: string, value: string) => void;
  status: (statusCode: number) => {
    json: (body: unknown) => void;
  };
}

function formatIstFullLabel(epochSec: number): {
  label: string;
  dateKey: string;
  hhmm: string;
} {
  const dt = new Date(epochSec * 1000);
  const parts = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    year: '2-digit',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(dt);

  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const day = get('day');
  const month = get('month');
  const yr = get('year');
  const hhmm = `${get('hour')}:${get('minute')}`;
  const dateKey = `${day} ${month} ${yr}`;
  return {
    label: `${dateKey} ${hhmm}`,
    dateKey,
    hhmm,
  };
}

let warmCache: { ts: number; payload: Record<string, unknown> } | null = null;

async function fetchOneYearNifty5m(): Promise<{
  candles: CandlePoint[];
  source: string;
  tradingDays: number;
  fromDate: string;
  toDate: string;
}> {
  const headers = {
    'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
    Accept: 'application/json',
  };
  const now = Date.now();
  const oneYearAgo = now - 365 * 86400 * 1000;
  const chunkMs = 50 * 86400 * 1000;
  const chunks: Array<[number, number]> = [];
  for (let start = oneYearAgo; start < now; start += chunkMs) {
    chunks.push([start, Math.min(now, start + chunkMs)]);
  }

  const chunkResults = await Promise.allSettled(
    chunks.map(async ([s, e]) => {
      const url = `https://groww.in/v1/api/charting_service/v2/chart/exchange/NSE/segment/CASH/NIFTY?startTimeInMillis=${s}&endTimeInMillis=${e}&intervalInMinutes=5`;
      const resp = await fetch(url, { headers, signal: AbortSignal.timeout(9000) });
      if (!resp.ok) throw new Error(`Groww 5m returned ${resp.status}`);
      const json = (await resp.json()) as { candles?: Array<Array<number | null>> };
      return json.candles ?? [];
    })
  );

  const byTs = new Map<number, CandlePoint>();
  const daySet = new Set<string>();
  const nowSec = Math.floor(now / 1000);

  for (const res of chunkResults) {
    if (res.status !== 'fulfilled') continue;
    for (const row of res.value) {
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
      const { label, dateKey, hhmm } = formatIstFullLabel(tsSec);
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
    // Fallback to Yahoo Finance 60d 5m
    const url =
      'https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?interval=5m&range=60d';
    const resp = await fetch(url, { headers, signal: AbortSignal.timeout(9000) });
    if (!resp.ok) throw new Error(`Fallback Yahoo 5m returned ${resp.status}`);
    const json = (await resp.json()) as {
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
    const r0 = json.chart?.result?.[0];
    const tsArr = r0?.timestamp ?? [];
    const q = r0?.indicators?.quote?.[0];
    for (let i = 0; i < tsArr.length; i++) {
      const o = q?.open?.[i];
      const h = q?.high?.[i];
      const l = q?.low?.[i];
      const c = q?.close?.[i];
      const v = q?.volume?.[i] ?? 0;
      if (o == null || h == null || l == null || c == null) continue;
      const { label, dateKey, hhmm } = formatIstFullLabel(tsArr[i]);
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

  const fromDate = candles[0]?.time.split(' ').slice(0, 3).join(' ') ?? '';
  const toDate = candles[candles.length - 1]?.time.split(' ').slice(0, 3).join(' ') ?? '';

  return {
    candles,
    source,
    tradingDays: daySet.size,
    fromDate,
    toDate,
  };
}

export default async function handler(
  req: VercelRequestLike,
  res: VercelResponseLike
): Promise<void> {
  res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=300');

  if (req.method && req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const nowMs = Date.now();
  if (warmCache && nowMs - warmCache.ts < 5 * 60_000) {
    res.status(200).json(warmCache.payload);
    return;
  }

  try {
    const data = await fetchOneYearNifty5m();
    const payload = {
      ok: true,
      ...data,
    };
    warmCache = { ts: Date.now(), payload };
    res.status(200).json(payload);
  } catch (err) {
    if (warmCache) {
      res.status(200).json(warmCache.payload);
      return;
    }
    res.status(502).json({
      ok: false,
      error:
        err instanceof Error ? err.message : 'Unable to fetch 1-year 5m NIFTY history',
    });
  }
}
