# 期权异动雷达 · Options Flow Radar

Live page: **https://kaizhu2.github.io/workbuddy/option/**

A static, browser-only dashboard that scans **every HK-listed stock with listed
options** (no index options) plus **US-listed China/HK ADRs with options and a market
cap above USD 500m**, flags the 3–5 most unusual names of the session, shows the
option chain behind each flag, forecasts the next two weeks, and backtests the signal.

## What the page does

| Tab | Content |
| --- | --- |
| **异动雷达** | The strongest 3–5 names of the session: option volume, score, direction, call/put notional, largest single contract, main contract, two-week call. Click a row for the full picture. |
| **期权链查询** | Type any HK code (`00700`) or US symbol (`BABA`). Four stacked views: ① volume by expiry, ② open interest by expiry, ③ top-10 call / top-10 put contracts by notional, ④ the full strike ladder for the expiry you click. |
| **历史回测** | Event study of every flagged name: average price path from t-5 to t+10, hit rates by direction and score bucket, and the three-year unconditional baseline. |
| **数据与规则** | Universe, update timing, detection thresholds and data sources. |

## Detection logic

Per contract, a score combines:

* volume / open-interest ratio (0.5×, capped at 12)
* notional premium `price × volume × contract size` (1.3× log10)
* absolute volume (0.6×, capped)
* implied vol above the at-the-money level (up to +1.0)
* 3%–18% out-of-the-money, i.e. a directional bet (+0.45)
* fresh positions: today's OI change above 15% of OI (+0.5)
* penalty when volume is below 60% of OI (churn against existing inventory, −0.8)

Floors: HK contracts need ≥ HKD 1.5m notional and 300 lots; US contracts ≥ USD 250k
and 500 lots; the underlying needs ≥ HKD 5m / USD 0.5m of flagged notional.

Those per-contract scores then collapse into a **0–10 name score**: 60% intensity
(mean of the five strongest contracts / 4) + 40% scale (`log10` USD notional / 2.5).
Only the top 5 names of the session pass, with a floor of 4.8; if fewer than three
clear the floor, the top three are kept. That is what keeps the radar at 3–5 names
per day instead of a dozen.

Direction is the sign of call minus put notional across the whole chain (±12% band),
not just the flagged contracts.

## Two-week forecast

The flow signal is **not** trusted blindly. `scripts/backtest.py` measures what
actually happened after similar events and stores conditional statistics
(direction × score bucket → mean 10-day excess return and hit rate versus the
same-window baseline). The live forecast applies those numbers with a 35% shrink
toward the baseline, then builds a ±1 ATR (10-day) band adjusted for the IV premium.
Max Pain and the largest-OI strike (gamma wall) come from the nearest expiry.

US names have no free historical option chain, so their forecast is flagged as
uncalibrated and only reflects the flow direction.

## Update timing

The US option feed (OCC clearing → Nasdaq) publishes the previous session's volume
and open interest in the US morning, which is **Beijing evening**. The job therefore:

1. probes at **08:00 Beijing** whether the previous session is already published;
2. builds immediately if it is;
3. otherwise keeps probing hourly and builds **30 minutes after** it detects the refresh.

`option/data/meta.json → update` records the probe time, the data date, whether it was
fresh, and the build reason shown in the page footer. HK data rides along in the same
run (HKEX publishes its daily derivative report around 21:00 HKT).

The backtest refreshes weekly, not daily.

## Data sources

| Data | Source |
| --- | --- |
| HK stock option chains | HKEX daily report `dqeYYMMDD.zip` — per contract: settlement price, IV, volume, open interest, OI change |
| Contract sizes | HKEX *List of Stock Option Classes Available for Trading* (xlsx) |
| US option chains | Nasdaq public option-chain API; IV solved from mid price with Black-Scholes |
| Quotes / history | Tencent Finance (HK, adjusted) and Nasdaq historical (US) |

## Enabling the scheduled refresh

GitHub only accepts workflow files from a token with the `workflow` scope, so the
workflow ships as a template at `option/ci/options-radar.yml`. To turn it on, either

* upload that file through the GitHub web UI as `.github/workflows/options-radar.yml`
  (Actions → New workflow → “set up a workflow yourself”), or
* push it with a token that has `workflow` scope:

```bash
git mv option/ci/options-radar.yml .github/workflows/options-radar.yml
git commit -m "ci: enable options radar data refresh" && git push
```

Once present it runs hourly between 07:00 and 23:00 Beijing time, probes the US feed,
builds when the data is ready (or 30 minutes after it refreshes) and commits
`option/data`. Nothing else is needed — the page is pure static.

## Local run

```bash
pip install requests pandas openpyxl
python option/scripts/build.py            # HK + US chains, anomalies, forecasts
python option/scripts/backtest.py         # event study (weekly)
python option/scripts/update.py --force   # probe + build + stamp meta.update
python -m http.server -d option 8099      # then open http://localhost:8099
```

Output is plain JSON under `option/data/`: `meta.json`, `universe.json`,
`anomalies.json`, `backtest.json`, `state.json` and one `chains/<ID>.json` per
underlying (lazy-loaded by the page).

## Notes and limits

* HKEX keeps roughly the last 12 months of daily reports online, so the event sample
  covers that window and grows by one session per day. Price paths and the baseline
  distribution use three years of daily bars.
* US option history has no free per-contract source, so US events accumulate from the
  first deployment onwards.
* This is a research tool, not investment advice.
