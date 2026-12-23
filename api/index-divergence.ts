interface VercelRequestLike {
  method?: string;
}

interface VercelResponseLike {
  setHeader: (name: string, value: string) => void;
  status: (statusCode: number) => {
    json: (body: unknown) => void;
  };
}

type IndexColorState = 'GREEN' | 'RED' | 'FLAT';

type DiversionState =
  | 'NIFTY_GREEN_BNF_RED'
  | 'NIFTY_RED_BNF_GREEN'
  | 'BOTH_GREEN'
  | 'BOTH_RED'
  | 'FLAT';

type YahooChartJson = {
  chart?: {
    result?: Array<{
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          close?: Array<number | null>;
        }>;
      };
    }>;
  };
};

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

let warmCache: { ts: number; payload: Record<string, unknown> } | null = null;

export default async function handler(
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

    const todayKey = getIstDateAndTime(Math.floor(Date.now() / 1000)).dayKey;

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
      // Seed with Yahoo 1d first (can contain null for recent trading day)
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

      // If daily closes are missing yesterday (e.g. Yahoo null bar when Groww 1d failed),
      // prefer the more recent trading day's final 1m close over a stale 2-day-old daily close.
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
        const nColor: IndexColorState = nChg > 0 ? 'GREEN' : nChg < 0 ? 'RED' : 'FLAT';
        const bColor: IndexColorState = bChg > 0 ? 'GREEN' : bChg < 0 ? 'RED' : 'FLAT';

        const diversionState: DiversionState =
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
          diversionState,
          isDivergent,
        };
      });

      const segments: Array<{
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
        gNifty1dRows.length > 0 && gBnf1dRows.length > 0
          ? 'groww_1d_nse + groww_live_1m'
          : gNiftyRows.length > 0 || gBnfRows.length > 0
            ? 'yahoo_1m_5d + groww_live_1m'
            : 'yahoo_1m_5d',
      lastUpdatedIst,
      latestTick,
      days: newestFirst,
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
          : 'Unable to fetch NIFTY 50 & BANK NIFTY divergence feed',
    });
  }
}
