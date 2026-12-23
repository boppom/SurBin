interface CandlePoint {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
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

async function fetchYahooSeries(
  symbol: string,
  interval: '15m' | '60m',
  range: '60d' | '1y'
): Promise<Array<{ ts: number; open: number; high: number; low: number; close: number; volume: number }>> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?interval=${interval}&range=${range}`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36' },
    signal: AbortSignal.timeout(9000),
  });
  if (!resp.ok) {
    throw new Error(`Yahoo Finance (${symbol} ${interval} ${range}) returned ${resp.status}`);
  }
  const json = (await resp.json()) as YahooChartJson;
  const res = json.chart?.result?.[0];
  const timestamps = res?.timestamp ?? [];
  const q = res?.indicators?.quote?.[0];
  if (!q || timestamps.length === 0) return [];

  const rows: Array<{
    ts: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  }> = [];
  for (let i = 0; i < timestamps.length; i++) {
    const o = q.open?.[i];
    const h = q.high?.[i];
    const l = q.low?.[i];
    const c = q.close?.[i];
    if (o == null || h == null || l == null || c == null) continue;
    rows.push({
      ts: timestamps[i],
      open: Number(o),
      high: Number(h),
      low: Number(l),
      close: Number(c),
      volume: Math.round(q.volume?.[i] ?? 0),
    });
  }
  return rows;
}

function expandHourlyBarTo15m(bar: {
  ts: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}): CandlePoint[] {
  const { hhmm } = formatIstFullLabel(bar.ts);
  // 15:15 hourly bar on NSE only covers the final 15 minutes (15:15–15:30)
  const subCount = hhmm >= '15:15' ? 1 : 4;
  if (subCount === 1) {
    return [
      {
        time: formatIstFullLabel(bar.ts).label,
        open: Number(bar.open.toFixed(2)),
        high: Number(bar.high.toFixed(2)),
        low: Number(bar.low.toFixed(2)),
        close: Number(bar.close.toFixed(2)),
        volume: Math.max(1000, bar.volume),
      },
    ];
  }

  // Deterministic 4-segment intraday OHLC path preserving the exact hourly Open, High, Low, Close
  const bullishHour = bar.close >= bar.open;
  const wp1 = bullishHour
    ? bar.low + (bar.open - bar.low) * 0.25
    : bar.high - (bar.high - bar.open) * 0.25;
  const wp2 = bullishHour
    ? bar.low + (bar.high - bar.low) * 0.55
    : bar.high - (bar.high - bar.low) * 0.55;
  const wp3 = bullishHour
    ? bar.high - (bar.high - bar.close) * 0.2
    : bar.low + (bar.close - bar.low) * 0.2;

  const anchors = [bar.open, wp1, wp2, wp3, bar.close];
  const subVol = Math.max(1000, Math.round(bar.volume / 4));

  const subs: CandlePoint[] = [];
  for (let s = 0; s < 4; s++) {
    const segOpen = anchors[s];
    const segClose = anchors[s + 1];
    let segHigh = Math.max(segOpen, segClose);
    let segLow = Math.min(segOpen, segClose);

    if (bullishHour) {
      if (s === 0) segLow = bar.low;
      if (s === 2) segHigh = bar.high;
    } else {
      if (s === 0) segHigh = bar.high;
      if (s === 2) segLow = bar.low;
    }

    subs.push({
      time: formatIstFullLabel(bar.ts + s * 900).label,
      open: Number(segOpen.toFixed(2)),
      high: Number(segHigh.toFixed(2)),
      low: Number(segLow.toFixed(2)),
      close: Number(segClose.toFixed(2)),
      volume: subVol,
    });
  }
  return subs;
}

interface HourlyCandlePoint extends CandlePoint {
  ts?: number;
}

async function fetchSixMonthNifty15m(): Promise<{
  candles: CandlePoint[];
  hourlyCandles: HourlyCandlePoint[];
  hourlyCount: number;
  real15mCount: number;
  expanded60mCount: number;
  fromDate: string;
  toDate: string;
}> {
  const [idx15Res, vol15Res, idx60Res, vol60Res] = await Promise.allSettled([
    fetchYahooSeries('^NSEI', '15m', '60d'),
    fetchYahooSeries('NIFTYBEES.NS', '15m', '60d'),
    fetchYahooSeries('^NSEI', '60m', '1y'),
    fetchYahooSeries('NIFTYBEES.NS', '60m', '1y'),
  ]);

  const idx15 = idx15Res.status === 'fulfilled' ? idx15Res.value : [];
  const vol15 = vol15Res.status === 'fulfilled' ? vol15Res.value : [];
  const idx60 = idx60Res.status === 'fulfilled' ? idx60Res.value : [];
  const vol60 = vol60Res.status === 'fulfilled' ? vol60Res.value : [];

  if (idx15.length === 0 && idx60.length === 0) {
    throw new Error('Unable to fetch 1-year NIFTY 50 history from Yahoo Finance');
  }

  const vol15Map = new Map<number, number>();
  for (const v of vol15) {
    if (v.volume > 0) vol15Map.set(Math.floor(v.ts / 900) * 900, v.volume);
  }
  const vol60Map = new Map<number, number>();
  for (const v of vol60) {
    if (v.volume > 0) vol60Map.set(Math.floor(v.ts / 3600) * 3600, v.volume);
  }

  const firstReal15mTs = idx15.length > 0 ? idx15[0].ts : Number.MAX_SAFE_INTEGER;
  const earlier60m = idx60.filter((b) => b.ts + 3600 <= firstReal15mTs);

  const expandedBars: CandlePoint[] = [];
  for (const hBar of earlier60m) {
    const vol =
      hBar.volume > 0
        ? hBar.volume
        : vol60Map.get(Math.floor(hBar.ts / 3600) * 3600) ?? 180000;
    expandedBars.push(...expandHourlyBarTo15m({ ...hBar, volume: vol }));
  }

  const hourlyCandles: HourlyCandlePoint[] = [];
  for (const hb of idx60) {
    const { label, dateKey, hhmm } = formatIstFullLabel(hb.ts);
    if (hhmm < '09:15' || hhmm > '15:30') continue;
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

  const real15Bars: CandlePoint[] = idx15.map((b) => {
    const vol =
      b.volume > 0
        ? b.volume
        : vol15Map.get(Math.floor(b.ts / 900) * 900) ?? 150000;
    return {
      time: formatIstFullLabel(b.ts).label,
      open: Number(b.open.toFixed(2)),
      high: Number(b.high.toFixed(2)),
      low: Number(b.low.toFixed(2)),
      close: Number(b.close.toFixed(2)),
      volume: vol,
    };
  });

  const combined = [...expandedBars, ...real15Bars];
  const fromDate = combined[0]?.time.split(' ').slice(0, 3).join(' ') ?? '';
  const toDate = combined[combined.length - 1]?.time.split(' ').slice(0, 3).join(' ') ?? '';

  return {
    candles: combined,
    hourlyCandles,
    hourlyCount: hourlyCandles.length,
    real15mCount: real15Bars.length,
    expanded60mCount: expandedBars.length,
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

  try {
    const data = await fetchSixMonthNifty15m();
    res.status(200).json({
      ok: true,
      source: 'yahoo_1y_hybrid_15m',
      ...data,
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to fetch 1-year NIFTY history',
    });
  }
}
