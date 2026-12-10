"""
v7 calibration robustness — is the bearish-tilt gain real or regime overfit?

CAL4 (bearish tilt 1.5x) looked great on OOS, but that multiplier was chosen
after seeing OOS.  Honest test:
  1) Select the tilt parameter by PURGED CV inside TRAIN only (3 inner folds,
     pick the tilt with best inner-OOS NAV, no peeking at outer OOS).
  2) Apply that frozen tilt to the outer OOS.
  3) Also plot the full tilt sensitivity on outer OOS: a single narrow peak
     = overfit; a broad plateau = genuine.
  4) Walk-forward: refit the global spread + selected tilt on expanding past
     windows at 3 OOS sub-periods and report each sub-period's NAV.

Writes v7_calib_robust.json.  Read-only.
"""
import gzip
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paper as P  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "v7_events.json.gz")
OUT = os.path.join(HERE, "v7_calib_robust.json")
PURGE = 10
TILTS = (1.0, 1.25, 1.5, 1.75, 2.0)


def load():
    with gzip.open(SRC, "rt", encoding="utf-8") as f:
        return json.load(f)["events"]


def bof(sc):
    return ">=7" if sc >= 7 else ("5.5-7" if sc >= 5.5 else "<5.5")


def to_paper(e):
    return dict(e, forecast={"bucket": e["dir"] + "|" + bof(e["score"]),
                             "flow": 1 if e["dir"]=="bullish" else -1,
                             "flow_label": "看涨" if e["dir"]=="bullish" else "看跌"})


def make_calib(spread, tilt, base_up, base_mean):
    b = {}
    for bb in ("<5.5", "5.5-7", ">=7"):
        b[f"bullish|{bb}"] = {"n":1,"mean":0,"win":0.5,"excess":round(spread/2,2),"win_excess":0}
        b[f"bearish|{bb}"] = {"n":1,"mean":0,"win":0.5,"excess":round(-spread/2*tilt,2),"win_excess":0}
    return {"base_up":base_up,"base_mean":base_mean,"buckets":b,"window":None,
            "shrink":P.POLICY["shrink"]}


def run(evs, calib):
    res = P.replay([to_paper(e) for e in evs], calib)
    nav = res.get("nav") or []
    stt = res.get("stats", {})
    return {"nav": round(nav[-1]["nav"],2) if nav else 100.0,
            "trades": stt.get("trades",0), "win": stt.get("win"),
            "pf": stt.get("pf"), "max_dd": stt.get("max_dd")}


def spread_of(train):
    bull=[e["r10"] for e in train if e["dir"]=="bullish" and e.get("r10") is not None]
    bear=[e["r10"] for e in train if e["dir"]=="bearish" and e.get("r10") is not None]
    if len(bull)<8 or len(bear)<8: return None
    return sum(bull)/len(bull)-sum(bear)/len(bear)


def main():
    ev=load()
    days=sorted({e["d"] for e in ev}); n=len(days)
    split=int(n*0.65)
    tr_days=days[:split]; oos_days=days[split+PURGE:]
    train=[e for e in ev if e["d"] in set(tr_days)]
    oos=[e for e in ev if e["d"] in set(oos_days)]
    allr=[e["r10"] for e in ev if e.get("r10") is not None]
    base_up=round(sum(1 for x in allr if x>0)/len(allr),3)
    base_mean=round(sum(allr)/len(allr),3)
    out={"oos_window":[min(e["d"] for e in oos),max(e["d"] for e in oos)],
         "n_train":len(train),"n_oos":len(oos),"tilts":list(TILTS)}

    # --- 1) select tilt by purged inner-CV on TRAIN only ---
    m=len(tr_days); inner=[]
    for f in range(3):
        cut=int(m*(0.5+0.15*f))
        itrain=set(tr_days[:cut]); itest=set(tr_days[cut+PURGE:cut+PURGE+max(1,m//8)])
        te=[e for e in train if e["d"] in itest]
        if not te: continue
        inner.append(([e for e in train if e["d"] in itrain],te))
    cv={t:[] for t in TILTS}
    for itrain,ite in inner:
        sp=spread_of(itrain)
        if sp is None: continue
        for t in TILTS:
            cv[t].append(run(ite,make_calib(sp,t,base_up,base_mean))["nav"])
    cv_score={t:(round(sum(v)/len(v),2) if v else None) for t,v in cv.items()}
    # choose tilt with best mean inner-OOS NAV, tie -> smaller tilt (parsimony)
    valid=[(v,t) for t,v in cv_score.items() if v is not None]
    chosen=max(valid,key=lambda x:(x[0],-x[1]))[1] if valid else 1.0
    out["inner_cv_nav"]={str(t):cv_score[t] for t in TILTS}
    out["chosen_tilt_train_only"]=chosen

    # --- 2) frozen tilt on outer OOS ---
    sp=spread_of(train)
    out["train_spread"]=round(sp,3)
    out["frozen_oos"]=run(oos,make_calib(sp,chosen,base_up,base_mean))

    # --- 3) tilt sensitivity on outer OOS (diagnostic only) ---
    sens={}
    for t in TILTS:
        sens[str(t)]=run(oos,make_calib(sp,t,base_up,base_mean))
    out["oos_tilt_sensitivity"]=sens
    navs=[sens[str(t)]["nav"] for t in TILTS]
    out["oos_nav_range"]=[min(navs),max(navs)]
    out["broad_plateau"]=bool(max(navs)-min(navs)<15 and all(v>=100 for v in navs))

    # --- 4) walk-forward sub-periods: refit spread on expanding past ---
    months=sorted({e["d"][:7] for e in oos})
    sub={}
    for mkey in months:
        prior=[e for e in ev if e["d"][:7]<mkey and e.get("r10") is not None]
        sp2=spread_of(prior)
        if sp2 is None: sp2=sp
        mo=[e for e in oos if e["d"][:7]==mkey]
        sub[mkey]=run(mo,make_calib(sp2,chosen,base_up,base_mean))
        sub[mkey]["spread_used"]=round(sp2,3)
    out["walkforward_months"]=sub
    out["wf_positive_months"]=sum(1 for v in sub.values() if v["nav"]>100)

    with open(OUT,"w",encoding="utf-8") as f:
        json.dump(out,f,ensure_ascii=False,indent=2)
    print("[v7_calib_robust] wrote",OUT)
    print("[v7_calib_robust] inner-CV NAV by tilt:",cv_score)
    print("[v7_calib_robust] chosen tilt (TRAIN only):",chosen)
    print("[v7_calib_robust] frozen OOS:",out["frozen_oos"])
    print("[v7_calib_robust] OOS tilt sensitivity:",{k:v["nav"] for k,v in sens.items()})
    print("[v7_calib_robust] broad plateau:",out["broad_plateau"])
    print("[v7_calib_robust] walk-forward months:",{k:(v["nav"],v["spread_used"]) for k,v in sub.items()})


if __name__=="__main__":
    main()
