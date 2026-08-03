# FX Market Analyzer

Single-file, analysis-only forex tool. Open `index.html` in a browser (or serve the
folder statically). No build step, no dependencies, no order execution.

**This is not financial advice; analysis only; test on demo before any live use.**

## Data input

| Source | How |
|---|---|
| **Live chart (default)** | One button, no key, no upload. `/api/candles` fetches closed candles server-side (Yahoo Finance) for the selected pair/timeframe. Only works on the deployed site or under `vercel dev`. |
| TradingView | Chart menu → **Export chart data…** → CSV, then load the file. Paid TradingView tiers only (Plus/Premium); the free plan cannot export. |
| API pull | Twelve Data free tier (free key from twelvedata.com, no card). Key is stored only in your browser's localStorage. |
| Paste CSV | Paste an OHLC table directly. |
| Upload CSV | Any CSV in the formats below. |
| Sample data | 400 synthetic candles, clearly labeled — for trying the tool only. |

Pairs: EUR/USD, USD/JPY. Timeframes: 15M / 1H / 4H.

### Why the analysis doesn't read the TradingView chart

The embedded TradingView chart is a cross-origin iframe: a web page cannot extract
OHLC values from it, and scraping TradingView's internal feed would breach their
terms. So the chart is there for visual context only, and the verdict is computed
from independently fetched candles for the same instrument and timeframe. Different
providers' feeds differ slightly, so the last close may not match TradingView's to
the final digit.

TradingView also publishes no public price API for retail accounts — an account gets
you no key. Its CSV export is the supported way to use TradingView's own data here.

The embed loads TradingView's third-party script only when you click "Show
TradingView chart"; nothing third-party loads otherwise.

### Timeframes and the 4H bar

Yahoo has no native 4H interval, so 4H candles are aggregated from hourly bars into
UTC-aligned 4-hour buckets. The most recent bar is always dropped before analysis so
every candle evaluated is a closed one.

### CSV formats accepted

The parser is header-aware and auto-detects the separator, so these all work as-is:

- **TradingView exports** — `time,open,high,low,close,Volume,…`; trailing indicator
  columns are ignored and columns may appear in any order.
- **MT4/MT5 exports** — semicolon-separated, `2026.07.01 09:00` dates, decimal commas.
- **Plain OHLC** — with or without a header row; comma, semicolon or tab separated.

Timestamps may be ISO-8601 (with `Z` or a `±HH:MM` offset), Unix seconds or
milliseconds, `YYYY-MM-DD HH:MM`, or date-only. Naive timestamps with no zone are read
as UTC so a verdict never shifts with the viewer's timezone. Rows that are malformed,
duplicated, or physically impossible (high below low) are dropped and reported.

## Verdict logic

A BUY/SELL is issued **only** when all three legs agree, gated by trend strength:

1. **Trend** — price above EMA200 = bullish, below = bearish
2. **Zone** — median S/R line (midpoint of 100-bar high/low range): below = discount (buy side), above = premium (sell side)
3. **Momentum** — RSI(14) turning up from below 50 (buy) / down from above 50 (sell), or MACD line vs signal + histogram direction
- **Gate** — ADX(14) must be > 20, otherwise WAIT (sideways market)
- **Higher-timeframe filter** — the loaded candles are aggregated one timeframe up
  (15M→1H, 1H→4H, 4H→1D) and the signal is checked against that trend (price vs
  EMA200 on the higher TF, judged on the last *completed* higher-TF bar). Default
  mode blocks counter-higher-TF signals; "warn" passes them with a caution; needs
  enough data to build 220 higher-TF bars, otherwise it is skipped and says so.
- **ORB (optional)** — when enabled, price must also have broken the session opening range (London/NY/Tokyo) in the signal direction

Anything less than full agreement → **WAIT / no clear setup**, and every condition
line shows its numbers (e.g. "ADX 17.2 — 2.8 below the 20 threshold") so a WAIT
always says exactly what failed and by how much. Incomplete data (< 220 candles,
unexpected gaps, malformed rows) also defaults to WAIT.

## Backtest panel

Every analysis replays the same rules over the loaded history: enter at a signal
bar's close, exit at SL (−1.5×ATR = −1R) or TP1 (+1.5×ATR = +1R), one position at
a time. The panel reports signals fired, win rate at TP1, and average R; entries
are marked on the chart (filled = TP1 hit, hollow = SL hit, grey = unresolved).
Bars that span both SL and TP1 are counted as losses, since the true order is
unknowable from OHLC. Spread/slippage are not modelled; ORB and news layers are
not simulated. A backtest over one data sample proves nothing about future results.

## Warnings (advisory, never blocking)

- **Session liquidity** — flags signal bars in the daily dead zone (21:00–23:00 UTC)
  or outside the pair's main sessions (e.g. EUR/USD during Asian hours).
- **News** — on live pulls, `/api/calendar` proxies Forex Factory's free weekly
  calendar; a high-impact event for either currency within 60 minutes triggers a
  warning, and the next one within 24h is listed. Historical data skips this.
- **Data quality** — stale last candle (> 2× timeframe, weekend-aware), candles
  with weekend timestamps, and unexpected gaps are all flagged.

ATR(14)-based reference levels are shown with signals: SL = 1.5×ATR, TP1 = 1.5×ATR,
TP2 = 2.5×ATR from the last close. They are reference points only — trades, if any,
are placed manually by you.

## Design constraints (intentional)

- Stateless: every analysis is computed fresh from the candles provided; past
  verdicts are never stored or fed back into future ones.
- Every candle close is treated independently; the tool never switches timeframes
  on its own to force a signal.
- No brokerage credentials, no execution, no win-rate claims.
