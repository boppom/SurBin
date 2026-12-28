interface VercelRequestLike {
  method?: string;
}

interface VercelResponseLike {
  setHeader: (name: string, value: string) => void;
  status: (statusCode: number) => {
    json: (body: unknown) => void;
  };
}

type BreadthSentiment = 'BULLISH' | 'BEARISH' | 'MIXED';

interface NseAllIndexRow {
  index?: string;
  indexSymbol?: string;
  last?: number | string;
  percentChange?: number | string;
  advances?: number | string;
  declines?: number | string;
  unchanged?: number | string;
}

interface NseAllIndicesJson {
  timestamp?: string;
  data?: NseAllIndexRow[];
}

interface BreadthIndexEntry {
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

const CORE_INDICES: Array<{ key: string; label: string; nseName: string }> = [
  { key: 'NIFTY_50', label: 'NIFTY 50', nseName: 'NIFTY 50' },
  { key: 'NIFTY_BANK', label: 'BANK NIFTY', nseName: 'NIFTY BANK' },
  { key: 'NIFTY_500', label: 'NIFTY 500', nseName: 'NIFTY 500' },
  { key: 'NIFTY_TOTAL', label: 'TOTAL MKT', nseName: 'NIFTY TOTAL MARKET' },
  { key: 'MIDCAP_100', label: 'MIDCAP 100', nseName: 'NIFTY MIDCAP 100' },
  { key: 'SMALLCAP_100', label: 'SMALLCAP 100', nseName: 'NIFTY SMALLCAP 100' },
];

const SECTOR_INDICES: Array<{ key: string; label: string; nseName: string }> = [
  { key: 'NIFTY_IT', label: 'IT', nseName: 'NIFTY IT' },
  { key: 'NIFTY_FIN', label: 'FIN SERVICES', nseName: 'NIFTY FINANCIAL SERVICES' },
  { key: 'NIFTY_AUTO', label: 'AUTO', nseName: 'NIFTY AUTO' },
  { key: 'NIFTY_PHARMA', label: 'PHARMA', nseName: 'NIFTY PHARMA' },
  { key: 'NIFTY_METAL', label: 'METAL', nseName: 'NIFTY METAL' },
  { key: 'NIFTY_FMCG', label: 'FMCG', nseName: 'NIFTY FMCG' },
  { key: 'NIFTY_ENERGY', label: 'ENERGY', nseName: 'NIFTY ENERGY' },
  { key: 'NIFTY_PSUBANK', label: 'PSU BANK', nseName: 'NIFTY PSU BANK' },
];

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

function toNum(v: number | string | undefined): number {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
}

function buildEntry(
  meta: { key: string; label: string; nseName: string },
  row: NseAllIndexRow
): BreadthIndexEntry {
  const advances = Math.max(0, Math.round(toNum(row.advances)));
  const declines = Math.max(0, Math.round(toNum(row.declines)));
  const unchanged = Math.max(0, Math.round(toNum(row.unchanged)));
  const total = Math.max(1, advances + declines + unchanged);
  const last = Number(toNum(row.last).toFixed(2));
  const percentChange = Number(toNum(row.percentChange).toFixed(2));
  const adRatio = declines > 0 ? Number((advances / declines).toFixed(2)) : advances > 0 ? null : 0;
  const advancePct = Number(((advances / total) * 100).toFixed(1));
  const declinePct = Number(((declines / total) * 100).toFixed(1));

  let sentiment: BreadthSentiment = 'MIXED';
  if (advances > declines * 1.15) sentiment = 'BULLISH';
  else if (declines > advances * 1.15) sentiment = 'BEARISH';

  return {
    key: meta.key,
    label: meta.label,
    indexName: meta.nseName,
    last,
    percentChange,
    advances,
    declines,
    unchanged,
    total,
    adRatio,
    advancePct,
    declinePct,
    sentiment,
  };
}

function extractCookies(res: Response): string {
  const headersAny = res.headers as Headers & { getSetCookie?: () => string[] };
  const rawList =
    typeof headersAny.getSetCookie === 'function'
      ? headersAny.getSetCookie()
      : res.headers.get('set-cookie')
        ? [res.headers.get('set-cookie')!]
        : [];
  return rawList
    .map((c) => c.split(';')[0]?.trim())
    .filter(Boolean)
    .join('; ');
}

async function fetchNseAllIndices(): Promise<NseAllIndicesJson> {
  const baseHeaders: Record<string, string> = {
    'User-Agent': BROWSER_UA,
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9',
    Referer: 'https://www.nseindia.com/',
  };

  // Primary direct call (fast, ~300ms, no cookie bootstrap required)
  const directRes = await fetch('https://www.nseindia.com/api/allIndices', {
    headers: baseHeaders,
    signal: AbortSignal.timeout(7000),
  });
  if (directRes.ok) {
    return (await directRes.json()) as NseAllIndicesJson;
  }

  // Fallback: warm NSE session cookie once if direct request received 401/403
  if (directRes.status === 401 || directRes.status === 403) {
    const homeRes = await fetch('https://www.nseindia.com/', {
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(6000),
    });
    const cookieHeader = extractCookies(homeRes);
    const retryRes = await fetch('https://www.nseindia.com/api/allIndices', {
      headers: cookieHeader ? { ...baseHeaders, Cookie: cookieHeader } : baseHeaders,
      signal: AbortSignal.timeout(7000),
    });
    if (retryRes.ok) {
      return (await retryRes.json()) as NseAllIndicesJson;
    }
    throw new Error(`NSE allIndices returned HTTP ${retryRes.status}`);
  }

  throw new Error(`NSE allIndices returned HTTP ${directRes.status}`);
}

let warmCache: { ts: number; payload: Record<string, unknown> } | null = null;

export async function handleAdvanceDecline(
  req: VercelRequestLike,
  res: VercelResponseLike
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method && req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const nowMs = Date.now();
  if (warmCache && nowMs - warmCache.ts < 10_000) {
    res.status(200).json(warmCache.payload);
    return;
  }

  try {
    const json = await fetchNseAllIndices();
    const rows = Array.isArray(json.data) ? json.data : [];
    if (rows.length === 0) {
      throw new Error('NSE returned empty allIndices dataset');
    }

    const byName = new Map<string, NseAllIndexRow>();
    for (const row of rows) {
      const name = String(row.index ?? row.indexSymbol ?? '').trim().toUpperCase();
      if (name) byName.set(name, row);
    }

    const mapGroup = (group: Array<{ key: string; label: string; nseName: string }>) =>
      group
        .map((meta) => {
          const row = byName.get(meta.nseName.toUpperCase());
          return row ? buildEntry(meta, row) : null;
        })
        .filter((x): x is BreadthIndexEntry => x !== null);

    const indices = mapGroup(CORE_INDICES);
    const sectors = mapGroup(SECTOR_INDICES);

    if (indices.length === 0) {
      throw new Error('Unable to extract NIFTY Advance/Decline rows from NSE feed');
    }

    const lastUpdatedIst = `${new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date())} IST`;

    const payload = {
      ok: true,
      source: 'nse_india_live',
      exchangeTimestamp: String(json.timestamp ?? '').trim(),
      lastUpdatedIst,
      indices,
      sectors,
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
        err instanceof Error
          ? err.message
          : 'Unable to fetch live NSE Advance / Decline breadth',
    });
  }
}

export default async function handler(
  req: VercelRequestLike,
  res: VercelResponseLike
): Promise<void> {
  await handleAdvanceDecline(req, res);
}
