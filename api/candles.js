/* Serverless OHLC fetch. Runs server-side so there is no CORS problem and no API
   key for the user to manage. Yahoo's chart endpoint has no native 4H interval,
   so 4H is aggregated from hourly bars. */

const SYMBOLS = { "EUR/USD": "EURUSD=X", "USD/JPY": "USDJPY=X" };

// Yahoo caps 15m history at 60 days and 60m at 730 days.
const PLANS = {
  "15m": { interval: "15m", range: "1mo", bucketMs: 0 },
  "1h":  { interval: "60m", range: "6mo", bucketMs: 0 },
  "4h":  { interval: "60m", range: "1y",  bucketMs: 4 * 3600000 },
};

function aggregate(candles, bucketMs) {
  const buckets = new Map();
  for (const c of candles) {
    const key = Math.floor(c.t / bucketMs) * bucketMs;
    const b = buckets.get(key);
    if (!b) buckets.set(key, { t: key, o: c.o, h: c.h, l: c.l, c: c.c });
    else { b.h = Math.max(b.h, c.h); b.l = Math.min(b.l, c.l); b.c = c.c; }
  }
  return [...buckets.values()].sort((a, b) => a.t - b.t);
}

export default async function handler(req, res) {
  const pair = String(req.query.pair || "EUR/USD");
  const tf = String(req.query.tf || "1h");
  const symbol = SYMBOLS[pair];
  const plan = PLANS[tf];

  if (!symbol || !plan) {
    res.status(400).json({ error: `Unsupported pair or timeframe: ${pair} ${tf}` });
    return;
  }

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`
            + `?interval=${plan.interval}&range=${plan.range}`;

  try {
    const upstream = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; fx-analyzer/1.0)", "Accept": "application/json" },
    });
    if (!upstream.ok) throw new Error(`upstream responded ${upstream.status}`);

    const json = await upstream.json();
    const result = json?.chart?.result?.[0];
    if (json?.chart?.error) throw new Error(json.chart.error.description || "upstream error");
    if (!result?.timestamp) throw new Error("no price data in upstream response");

    const q = result.indicators.quote[0];
    let candles = [];
    for (let i = 0; i < result.timestamp.length; i++) {
      const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i];
      if ([o, h, l, c].some(v => v == null || !isFinite(v))) continue;
      if (h < l) continue;
      candles.push({ t: result.timestamp[i] * 1000, o, h, l, c });
    }
    if (plan.bucketMs) candles = aggregate(candles, plan.bucketMs);

    // The most recent bar is still forming; drop it so every analysed candle is closed.
    if (candles.length) candles.pop();

    if (!candles.length) throw new Error("no usable candles after cleaning");

    res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
    res.status(200).json({
      pair, tf, count: candles.length, source: "Yahoo Finance",
      lastClose: candles[candles.length - 1].c,
      asOf: new Date(candles[candles.length - 1].t).toISOString(),
      candles,
    });
  } catch (err) {
    res.status(502).json({ error: `Could not fetch ${pair} ${tf}: ${err.message}` });
  }
}
