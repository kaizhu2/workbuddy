# 期权异动雷达 · Options Flow Radar

Live page: **https://kaizhu2.github.io/workbuddy/option/**

A static, browser-only dashboard that runs the same detector over **two independent
groups**:

| Group | Coverage |
| --- | --- |
| **中国资产** | every HK-listed stock option class + US-listed China/HK ADRs with options (market cap ≥ USD 500m) |
| **纳斯达克100** | all Nasdaq-100 constituents |

Each group is ranked on its own, so the top 3–5 names of the China session are never
crowded out by the top 3–5 names of the Nasdaq-100 session. A third, chain-only tier
(largest US caps + index options) widens the option-chain lookup without joining the
radar.

The **更新数据** button does not read the committed snapshot — it re-fetches everything
in the browser (`live.js`): the HKEX daily derivative reports are downloaded and unzipped
client-side, Nasdaq option chains are pulled per symbol, quotes and daily bars come from
Tencent, and the whole detector is re-run in JavaScript with the same rules as
`scripts/build.py`. The header then shows the report date that was actually fetched, not
the last build stamp. Nasdaq blocks most datacenters, so when the US channel cannot be
reached that market falls back to the published snapshot and is labelled **快照**
(the same applies to HK if HKEX is unreachable).

## What the page does

| Tab | Content |
| --- | --- |
| **异动雷达** | The strongest 3–5 names per group in a compact, width-fitting table (no horizontal scroll): short US names, relative option volume, score, direction, **per-day call / put OI net change (ΔOI)** with diverging bars, call/put notional, largest single contract, two-week call. Below it, the **与前一日 OI 边际变动** section has two matching 4-column leaderboards: the first ranks the top-10 / bottom-10 names by **call** OI net change, the second ranks the top-10 / bottom-10 by **put** OI net change, each for China assets and US stocks (both call and put changes are shown as bars in every row). Group / market / direction filters drive both tables and are remembered in `localStorage`, as is the active tab and the volume/OI ladder toggle. An *更新数据* button re-fetches live. Clicking a radar row expands the full detail (forecast, price chart, daily ΔOI archive, option chain); **clicking any row of either OI leaderboard expands the same chain detail for that name** (built from `universe.json`, so it works even when the name is not a radar anomaly — the price chart uses the `hist` attached to the leaderboard chains). |
| **期权链查询** | Type any covered code or index — `00700`, `9988.HK`, `BABA`, `NVDA`, `HSI`, `NDX`. Six stacked views: ① **daily OI change by expiry (ΔOI vs the previous trading day)**, ② volume by expiry, ③ open interest by expiry, ④ top-10 call / top-10 put contracts by notional, ⑤ the full strike ladder for the expiry you click, ⑥ **IV surface heat-map (IV by expiry × moneyness)**. A factor strip above the views shows 25-delta skew, term-structure slope, put-call ratio and the dealer-gamma proxy. |
| **历史数据** | Date picker (chips + 前一日 / 后一日) over the daily archive in `data/history/`: for the selected session it shows the same radar table and both four-column OI leaderboards (call and put) as the live page, with per-row detail panels rendered from the archived record (no look-ahead into today's chains — a button jumps to the current option chain). Archived from 2026-12-02 onward. |
| **历史回测** | Event study of every flagged name: average price path from t-5 to t+10, hit rates by direction and score bucket, the three-year unconditional baseline, an old-vs-new comparison of the detector on the same sessions, the **多空模拟盘** (paper book) — NAV curve, current positions and closed trades — an **out-of-sample factor study** of IV skew / term structure / put-call ratio / dealer gamma, and a **v6 signal-enhancement experiment** table (purged walk-forward + bootstrap + production-rule strategy comparison). |
| **数据与规则** | Universe, update timing, detection thresholds and data sources. |

## Detection logic

**Expiry filter.** Contracts with ≤2 days to expiry are dropped: that flow is mostly
assignment, forced liquidation and market-maker hedging, not a directional view.
Expiry week (3–4 DTE) is weighted 0.45, 5–7 DTE 0.75, 8+ DTE 1.0. Deep in-the-money
contracts (more than 12% from spot) are treated as stock substitution and weighted 0.55.

Per contract, a score combines:

* turnover `volume / max(OI, 1% of baseline volume)` (2.2× log2)
* **the name's relative volume** `today / 20-day median` (1.6× log2)
* notional premium `price × volume × contract size` (0.9× log10, auxiliary only)
* implied vol above the at-the-money level (up to +0.8)
* 3%–20% out-of-the-money, i.e. a directional bet (+0.45)
* **day-over-day open-interest change (both markets, first-class, dominant weight):**
  HKEX reports publish `CHANGE IN OI` for every contract, i.e. today's OI minus the
  *previous trading day's* OI. Nasdaq publishes only the OI *level*, so for US names
  ΔOI is derived by diffing today's OI against the previous session's per-contract
  snapshot (`data/oihist.json`); on a same-date live refresh the stored ΔOI is reused.
  A large fresh build is scored by its size against both contract OI and the name's
  baseline (up to +1.5); a large unwind is scored on its own (up to +1.05) — both are
  directional information, so a stock whose positions shift heavily is found even
  without a volume spike. A name with no prior OI snapshot has ΔOI = 0.
* penalty for churn against existing inventory (−0.7)

**OI-driven names.** A name whose gross |ΔOI| is ≥4.5% of its open interest with
≥4,000 contracts freshly built qualifies as an anomaly on the OI signal alone, even
when volume is quiet and notional is small. Their radar rows are marked *持仓驱动*.

Floors: HK contracts need ≥ HKD 60k notional and 100 lots; US contracts ≥ USD 8k and
50 lots; the underlying needs ≥ HKD 0.8m / USD 0.15m of flagged notional. These are
deliberately far below the old USD 250k / HKD 1.5m per-contract gates, which filtered
small caps out before they could be scored.

Both radar groups use exactly the same detector, thresholds and score formula; the
only difference is the pool they are ranked in.

Those per-contract scores then collapse into a **0–10 name score**, with
**market-specific weights trained by walk-forward grid search** (see
`scripts/research_out.json` / `RESEARCH_分市场回测.md`):

- **HK — 40% intensity** (mean of the five strongest contracts / 3.2) + **20% relative
  volume** (`log2(rvol)/3`) + **15% absolute scale** (`log10` USD notional / 2.5) +
  **25% OI-change intensity** (gross |ΔOI| / open interest, saturating at 10% of the
  book rebuilt in a day). The search found volume/turnover more predictive than ΔOI for
  HK names (OOS long/short spread +3.65%).
- **US — v4 weights 25/16/14/45** kept until a US option-chain history exists; HKEX
  publishes archived daily reports, Nasdaq does not.

Only the top 5 names of each group pass, with a floor of 4.8; if fewer than three clear
the floor, the top three are kept.

The relative-volume baseline is the name's own median daily option volume over the
previous 20 sessions. HK baselines are seeded by replaying the HKEX archive
(`data/volhist.json`); US baselines accumulate from daily snapshots and fall back to
`open interest × 2%` until 20 sessions exist. This is what lets a 5x day in a USD 800m
ADR outrank a routine USD 100m-premium day in a mega cap.

Raw money flow is the sign of call minus put notional across contracts that survive the
expiry and deep-ITM filters (±12% band), not the whole chain. It is blended with the
**OI skew** — the sign of (fresh call OI − fresh put OI). Walk-forward search found
**100% OI skew** is the best direction input (v5 raises `OI_FLOW_SHARE` from 0.55 to 1.0);
with no meaningful new positions the premium flow stands alone. The live forecast and
the backtest use the identical `signal_flow` definition, so the calibration buckets
line up with the signal being scored.

**The flow signal is contrarian:** walk-forward testing showed call-heavy flow is
followed by *under*-performance. The radar's `direction` and "两周判断" therefore show
the **predicted** direction — the reverse of raw flow — while the raw flow is reported
separately in the detail panel ("资金流向"). Backtest events store `dir` (predicted)
and `flow_raw` (raw money flow) so the summary, calibration and radar all speak the
same language.

## Two-week forecast

The flow signal is **not** trusted blindly. `scripts/backtest.py` replays every archived
HKEX session with the **volume + ΔOI** detector (v5: HK weights 40/20/15/25, contrarian
direction, 100% OI skew) and stores
conditional statistics (direction × score bucket → mean 10-day excess return and hit
rate versus the same-window baseline); it also reports a separate `oi_driven` slice and
the legacy volume-only detector on the same sessions. The live forecast applies those
numbers with a 35% shrink toward the baseline, then builds a ±1 ATR (10-day) band
adjusted for the IV premium. On the current sample the new detector wins 43.7% of the
time (446 events) versus 40.6% for the legacy one, with the OI-driven slice at 44.4%.
Max Pain and the largest-OI strike (gamma wall) come from the nearest expiry.

US names have no free historical option chain, so their forecast is flagged as
uncalibrated and only reflects the flow direction.

## Option-structure factors (IV / skew / PCR / gamma)

The **v6 enhancement study** (`scripts/research_v6*.py`) tested five ways to
improve the v5 signal — purged/bootstrap validation, chase filter + zone skews,
quality weighting + persistence, state-conditional calibration + ATR stops, and
skew turning point + tiered sizing. A single archive replay feeds every
experiment. **Result: none of the variants beat v5 under the production paper
rules on purged OOS events**, so the live strategy is unchanged; the evidence
chain is published as `data/v6_research.json` and in `RESEARCH_分市场回测.md §9`.
One副产品: the v5 signal is not statistically significant under a strict
puraged/bootstrap test (CI spans 0) — the earlier apparent edge partly came
from overlapping event windows.

`scripts/ivfactors.py` is a pure-function factor library shared by the live
build, the HKEX replay and the research job. From each session's own option
chain it derives, with **no look-ahead**:

* **25-delta risk reversal** — `IV(put25) − IV(call25)` on the nearest eligible
  expiry, delta/gamma from Black-Scholes at each contract's own IV; falls back
  to a 10%-OTM put-minus-call IV skew when the ladder is too coarse.
* **Term structure** — ATM IV of each expiry; slope is per-30-calendar-days so
  it is comparable across names with different expiry ladders.
* **Put-call ratio** — for volume, open interest and ΔOI, plus a |delta|-weighted
  OI ratio that discounts far-OTM lottery tickets.
* **Dealer gamma exposure (GEX)** — `Σ sign × Γ × OI × mult × spot` with sign
  −1 for calls / +1 for puts, i.e. the industry-standard assumption that dealers
  are short calls and long puts. Negative GEX = short gamma (trend-amplifying).
  This is a **model proxy from public chain data, not observable dealer
  positioning**, and is labelled 推算/近似 everywhere in the page.
* **IV surface** — an expiry × moneyness (K/S) IV grid rendered as a heat-map
  in the chain view (HK + US).

`backtest.py` stores the scalar factors on every historical event and `build.py`
on every chain / anomaly / universe item, so the live radar detail and the
chain view show the same numbers. HK values are replayable across the archived
~12 months; **US has no archived chain, so its factors are a current snapshot
only** and are labelled as such. `scripts/research.py` runs a time-ordered
70/30 out-of-sample study (rank IC + top/bottom-quartile 10-day spread) and
publishes `data/research_factors.json`; an incremental test checks whether a
factor improves the v5 signal before it is allowed into the score.

## Paper book (多空模拟盘)

Every session's flagged names are written to `data/paper.json` and traded on paper,
with the underlying (no option leverage, no theta). The rules are fixed in
`scripts/paper.py`:

| | |
| --- | --- |
| Direction | sign of the bucket's calibrated 10-day excess return (positive → long, negative → short); `\|edge\| < 0.6%` is not traded. HK is shrunk 65%, US (no local chain history) reuses the HK bucket at 55%. |
| Weight | `conviction = \|edge\| × (0.55 + 0.45 × min(rvol,5)/5)`. Daily gross 24% of starting capital, split evenly between the two sides, 12% cap on a one-sided day, 8% per name (and never more than half of its side), 16% per group. |
| Exit | stop −6%, target +8%, trailing 3% after +5%, time stop after 10 trading days, or an opposite signal. Costs: 35 bp round trip HK, 12 bp US. |
| NAV | `start × (1 + Σ weight × return)`, a fixed-notional attribution book, so re-running a build never double counts a day. |

The ledger is **idempotent per session**: `build.py` opens the day's trades once and
only re-marks on later runs. It is advanced by the nightly build, **not** by the live
refresh in the browser (the live path only re-scores the radar). The browser re-reads
`paper.json` on every load and on the **first 更新数据 click of the day** (tracked in
`localStorage`).

`backtest.py` replays the same rules over the whole event sample and stores the curve
under `backtest.json → paper`, so the chart has ~13 months of history from day one and
the live book simply continues from where the replay stopped. That replay is
**in-sample** (the calibration is fitted on the same events) and is labelled as such.

Because call-heavy flow has historically underperformed (−2.67% excess in the sample),
most signals land on the short leg, so the book usually carries negative net exposure.

## Live refresh (`live.js`)

| Step | Route | Notes |
| --- | --- | --- |
| HK option chains | HKEX `dqeYYMMDD.zip` + `hsio`/`hhio`/`htio`/`mhio` | fetched through a CORS proxy, unzipped with `DecompressionStream('deflate-raw')`, parsed in JS |
| HK / US quotes | `qt.gtimg.cn` | CORS-open, fetched directly, GBK decoded |
| HK / US daily bars | `web.ifzq.gtimg.cn` | CORS-open; used for the price chart and the two-week forecast |
| US option chains | `api.nasdaq.com` | per symbol; IV solved from the mid price |
| Volume baseline | `data/volhist.json` | 20-session medians, static |
| US OI baseline | `data/oihist.json` | previous session's per-contract OI (and derived ΔOI), static |
| Per-name ΔOI | `data/universe.json` | `c_doi` / `p_doi` = whole-chain net OI change vs the previous session, call / put (sum of `CHANGE IN OI`), powers the OI-margins leaderboard |
| Calibration | `data/backtest.json` | static |

HKEX and Nasdaq both refuse cross-origin reads, so the two feeds go through a public
CORS proxy (several providers tried in order; the last working one is remembered).
If you run your own proxy, paste it in **数据与规则 → 实时抓取通道** — it is stored in
`localStorage` and used first. Public proxies are unreliable and are frequently
rate-limited or shut down; when no channel works, **更新数据** silently reloads the
latest published snapshot and reports that the real-time channel is temporarily
unavailable (never a hard error). The radar keeps the published names marked **快照**,
and the chain lookup falls back to `data/chains/*.json` after a short timeout.

Because the two markets are fetched independently, the header reports them separately:
`港股期权 2026-12-03 实时 · 美股期权 2026-12-02 快照`.

If the public proxies are rate-limited from your network, deploy the 15-line worker
below (free tier is enough) and paste its URL into **数据与规则 → 实时抓取通道**:

```js
export default {
  async fetch(req) {
    const target = new URL(req.url).searchParams.get("url");
    if (!target) return new Response("missing url", { status: 400 });
    const r = await fetch(target, {
      headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36",
                 "accept": "application/json, text/plain, */*" }
    });
    const h = new Headers(r.headers);
    h.set("access-control-allow-origin", "*");
    return new Response(r.body, { status: r.status, headers: h });
  }
};
```

The page calls it as `<worker>?url=<encoded target>`, so `{url}` is optional — a plain
prefix ending in `?url=` works too.

## Update timing

The workflow probes the live feeds **hourly**. It compares the feed's own as-of date
with the last published date (and an OI fingerprint for intra-day refreshes): when the
data has advanced to a new session it runs `build.py` immediately and publishes; when
nothing changed it exits in seconds. This covers both the HKEX evening report and the
US OCC open-interest refresh without any fixed wait timer.

`option/data/meta.json → update` records the probe time, the data date, whether it was
fresh, and the build reason shown in the page footer. HK data rides along in the same
run (HKEX publishes its daily derivative report around 21:00 HKT).

**Only data is published by this pipeline — the backtest is never run automatically.**
`scripts/backtest.py` is a slow, research-only job run manually whenever the scoring
model changes; `build.py` reads the existing `backtest.json` calibration read-only to
produce forecasts. The page's "更新" button just re-fetches the server's latest
published data (cache-busted); a browser-side live grab is an opt-in extra that
requires a custom CORS proxy and silently falls back on failure.

## Data sources

| Data | Source |
| --- | --- |
| HK stock option chains | HKEX daily report `dqeYYMMDD.zip` — per contract: settlement price, IV, volume, open interest, OI change |
| HK index option chains | HKEX `hsio` / `hhio` / `htio` / `mhio` daily reports (HSI, HSCEI, HSTECH, Mini-HSI) |
| Nasdaq-100 membership | Nasdaq `quote/list-type/nasdaq100` |
| Contract sizes | HKEX *List of Stock Option Classes Available for Trading* (xlsx) |
| US option chains | Nasdaq public option-chain API; IV solved from mid price with Black-Scholes |
| Quotes / history | Tencent Finance (HK & US, adjusted daily bars; CORS-open) and Nasdaq historical (US) |
| IV / skew / PCR / GEX | derived in `scripts/ivfactors.py` from each chain's own contracts (HK IV from HKEX report; US IV solved from mid price); GEX is a model proxy, not dealer filings |

## Scheduled refresh

The workflow is live at `.github/workflows/options-radar-data.yml` (note: GitHub only
accepts workflow files pushed with a token that has the `workflow` scope). It runs
hourly at `:12` UTC, probes the feeds, rebuilds and commits `option/data` only when the
data has actually advanced, and rebases before pushing to coexist with the other
workflows. Nothing else is needed — the page is pure static.

## Local run

```bash
pip install requests pandas openpyxl
python option/scripts/build.py            # HK + US chains, anomalies, forecasts (~15 min)
python option/scripts/build.py --max-us 5 # quick smoke test with 5 US names
python option/scripts/backtest.py         # event study / calibration — manual only, NOT in the auto pipeline
python option/scripts/research.py         # factor + incremental OOS study (writes data/research_factors.json)
python option/scripts/update.py --force   # probe + build + stamp meta.update
python option/scripts/history_backfill.py # backfill data/history/days from git history of anomalies.json
python -m http.server -d option 8099      # then open http://localhost:8099
```

Output is plain JSON under `option/data/`: `meta.json`, `universe.json`,
`anomalies.json`, `backtest.json`, `volhist.json`, `research_factors.json`,
`state.json` and one `chains/<ID>.json` per underlying (lazy-loaded by the
page). Each chain carries a `factors` object and an `iv_surface` grid.

`data/history/days/<YYYY-MM-DD>.json` is the per-session archive consumed by the
历史数据 tab: the full radar records plus all eight OI TOP10 lists (call/put × 中国资产/美股 × 净增/净减), with
`data/history/index.json` listing the available dates and counts. Every build
rewrites the current session's file (idempotent); `scripts/history_backfill.py`
fills older sessions from the git history of `anomalies.json` / `universe.json`.

`volhist.json` holds the daily total option volume per name used for relative-volume
baselines. It is seeded from the HKEX archive by `backtest.py` and appended on every
live build; it is intentionally kept out of the browser payload.

## Notes and limits

* HKEX keeps roughly the last 12 months of daily reports online, so the event sample
  covers that window and grows by one session per day. Price paths and the baseline
  distribution use three years of daily bars.
* US option history has no free per-contract source, so US events accumulate from the
  first deployment onwards.
* This is a research tool, not investment advice.
