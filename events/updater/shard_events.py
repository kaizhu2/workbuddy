#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Split monolithic events/data.js (~79 MB) into a lightweight index (~3.6 MB)
plus 64 deterministic per-stock event shards + 3 per-market curve shards under events/data/shards/."""
import json
import os
from pathlib import Path

SHARD_COUNT = 64


def shard_id_for(code: str) -> str:
    h = 0
    for i, ch in enumerate(str(code)):
        h = (h + ord(ch) * (i + 1)) % SHARD_COUNT
    return f"{h:02x}"


def load_full_event_data(events_dir: Path) -> dict:
    data_js = events_dir / "data.js"
    raw = data_js.read_text(encoding="utf-8")
    prefix = "window.EVENT_DATA = "
    idx = raw.find(prefix)
    body = raw[idx + len(prefix):].rstrip().rstrip(";") if idx >= 0 else raw
    D = json.loads(body)
    if D.get("sharded"):
        shards_dir = events_dir / "data" / "shards"
        merged_events = dict(D.get("events") or {})
        if shards_dir.exists():
            for sf in sorted(shards_dir.glob("ev_*.json")):
                merged_events.update(json.loads(sf.read_text(encoding="utf-8")))
        D["events"] = merged_events
        if not D.get("curvesByMkt"):
            cbm = {}
            for mk in ("a", "hk", "us"):
                cf = shards_dir / f"curves_{mk}.json"
                if cf.exists():
                    cbm[mk] = json.loads(cf.read_text(encoding="utf-8"))
            D["curvesByMkt"] = cbm
    return D


def write_sharded_event_data(events_dir: Path, D: dict) -> tuple:
    shards_dir = events_dir / "data" / "shards"
    shards_dir.mkdir(parents=True, exist_ok=True)

    full_events = D.get("events") or {}
    full_cbm = D.get("curvesByMkt") or {}

    # 1. Precompute KPI summary & full eventCounts so index page never needs all 9,600 stocks
    n_stocks = len(full_events)
    n_events = 0
    type_cnt = {}
    mkt_cnt = {}
    for code, v in full_events.items():
        mk = (v or {}).get("mkt") or ""
        for e in (v or {}).get("ev") or []:
            t = e.get("t")
            n_events += 1
            type_cnt[t] = type_cnt.get(t, 0) + 1
            if t not in mkt_cnt:
                mkt_cnt[t] = {"all": 0, "a": 0, "hk": 0, "us": 0}
            mkt_cnt[t]["all"] += 1
            if mk in mkt_cnt[t]:
                mkt_cnt[t][mk] += 1

    # Merge computed mkt_cnt into eventCounts so every type has {all,a,hk,us}
    ec = dict(D.get("eventCounts") or {})
    for t, obj in mkt_cnt.items():
        if not isinstance(ec.get(t), dict):
            ec[t] = obj

    # 2. Write 64 stock event shards
    buckets = {f"{i:02x}": {} for i in range(SHARD_COUNT)}
    for code, node in full_events.items():
        buckets[shard_id_for(code)][code] = node
    for sid, payload in buckets.items():
        tmp = shards_dir / f"ev_{sid}.json.tmp"
        dst = shards_dir / f"ev_{sid}.json"
        tmp.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False), encoding="utf-8")
        os.replace(tmp, dst)

    # 3. Write 3 per-market curve shards
    for mk in ("a", "hk", "us"):
        if mk in full_cbm:
            tmp = shards_dir / f"curves_{mk}.json.tmp"
            dst = shards_dir / f"curves_{mk}.json"
            tmp.write_text(json.dumps(full_cbm[mk], ensure_ascii=False, separators=(",", ":"), allow_nan=False), encoding="utf-8")
            os.replace(tmp, dst)

    # 4. Write lightweight events/data.js (~3.5 MB)
    slim = dict(D)
    slim["sharded"] = True
    slim["shardCount"] = SHARD_COUNT
    slim["kpiSummary"] = {
        "nStocks": n_stocks,
        "nEvents": n_events,
        "nTypes": sum(1 for t in (D.get("types") or []) if type_cnt.get(t)),
    }
    slim["eventCounts"] = ec
    slim["events"] = {}
    slim["curvesByMkt"] = {}

    out_js = events_dir / "data.js"
    tmp_js = events_dir / "data.js.tmp"
    out_str = "window.EVENT_DATA = " + json.dumps(slim, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + ";\n"
    tmp_js.write_text(out_str, encoding="utf-8")
    os.replace(tmp_js, out_js)
    return out_js.stat().st_size, n_stocks, n_events


if __name__ == "__main__":
    ev_dir = Path(__file__).resolve().parent.parent
    data = load_full_event_data(ev_dir)
    sz, ns, ne = write_sharded_event_data(ev_dir, data)
    print(f"[shard_events] Wrote slim events/data.js ({sz/1024/1024:.2f} MB) + 64 ev shards + 3 market shards ({ns} stocks, {ne} events)")
