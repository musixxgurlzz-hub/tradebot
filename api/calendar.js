/* Proxies Forex Factory's free weekly calendar feed server-side (no CORS, no key)
   and trims it to what the client needs: high-impact events with parseable times. */

const FEED = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";

export default async function handler(req, res) {
  try {
    const upstream = await fetch(FEED, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; fx-analyzer/1.0)", "Accept": "application/json" },
    });
    if (!upstream.ok) throw new Error(`upstream responded ${upstream.status}`);
    const events = await upstream.json();
    if (!Array.isArray(events)) throw new Error("unexpected feed shape");

    const out = [];
    for (const e of events) {
      if (e.impact !== "High") continue;
      const t = Date.parse(e.date);
      if (!isFinite(t)) continue;
      out.push({ title: String(e.title || "event"), currency: String(e.country || ""), t });
    }
    out.sort((a, b) => a.t - b.t);

    res.setHeader("Cache-Control", "s-maxage=1800, stale-while-revalidate=3600");
    res.status(200).json({ source: "Forex Factory weekly calendar", fetchedAt: Date.now(), events: out });
  } catch (err) {
    // The news layer is advisory; the client treats a failure as "calendar unavailable".
    res.status(502).json({ error: `calendar unavailable: ${err.message}` });
  }
}
