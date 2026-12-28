"""Check #168 51.a–d against the original independent comparison, without publishing rows.

Run from the repository root with Python 3 and Node 22 on PATH. The old B audit
commit is required. This reconstructs the retained comparison denominators and
rankings, not the missing raw quotes or the original private decision matrix.
"""
import csv
import io
import json
import math
import subprocess
from collections import Counter
from hashlib import sha256
from pathlib import Path

if not __debug__:
    raise RuntimeError("Run with assertions enabled")

revision = "c1a8e6f30d5e2db1e97f2d66f22c84accaa29c52"
prefix = "docs/validation/fayo-independent-20261226/recheck/strategy/"


def original(name):
    return subprocess.check_output(["git", "show", revision + ":" + name])


def get(name):
    return original(prefix + name)


def obj(name):
    return json.loads(get(name + ".json"))


def table(name):
    return list(csv.DictReader(io.StringIO(get(name + ".csv").decode("utf-8-sig"))))


def digest(data):
    return sha256(data).hexdigest()


def check():
    results = obj("common")
    src = obj("common-source")
    rows = table("common")
    days = table("common-days")
    registry = obj("panel-extra")["registry"]
    warm = obj("warm-receipts")
    panel = obj("warm-panel")
    assert digest(get("common-plan.json")) == results["plan"] == src["plan"]
    assert digest(get("common-source.json")) == results["source"]
    assert digest(get("common.csv")) == results["csv"]
    assert digest(get("common-days.csv")) == results["daysCsv"]
    assert results["decisions"] == src["privateDecisions"]
    assert src["source"] == panel["archive"] == warm["digest"]
    assert src["window"] == 61 and len(src["versions"]) == 5
    assert src["plan"] in get("common.cjs").decode()
    changed = []
    for module, expected in src["versions"].items():
        name = "V6_BO/" + module
        assert digest(original(name)) == expected
        if digest(Path(name).read_bytes()) != expected:
            changed.append(module)
    current = json.loads(subprocess.check_output([
        "node", "-e", "console.log(JSON.stringify(require('./V6_BO/src/core/strategy-registry-coverage').declaredLeaves()))"
    ]))
    assert current == registry
    assert len(rows) == len(registry) == results["registry"] == 54
    assert len(set(r["declaredKey"] for r in rows)) == 54
    for decl, r in zip(registry, rows, strict=True):
        assert (decl["declaredKey"], decl["supportStatus"], decl.get("sourceVersion") or "") == (
            r["declaredKey"], r["support"], r["sourceVersion"])
    assert Counter(r["decision"] for r in rows) == {
        "no-historical-native-input": 8, "unavailable-fields": 35, "common-reference": 11}
    selected = [r for r in rows if r["decision"] == "common-reference"]
    assert Counter(r["declaredKey"].split(":")[0] for r in selected) == {"research36": 8, "playbook": 3}
    missing = {k.split("|")[0] for k in src["missing"]}
    assert missing == {r["declaredKey"] for r in rows
                       if r["declaredKey"].startswith("research36:") and r["decision"] == "unavailable-fields"}
    assert sum(src["missing"].values()) == src["missingFieldChecks"]

    sessions = json.loads(Path("V6_BO/config/research-calendar-2026.json").read_bytes())["sessions"]
    expected = [s["date"] for s in sessions if s["open"] and "2026-09-28" <= s["date"] <= "2026-12-25"]
    assert expected == [d["day"] for d in days] and len(days) == results["days"] == 60
    total = obj("panel-extra")["rawCodeCount"] * len(days)
    assert total == results["denominator"] == src["total"] == panel["rows"] == 70020
    eligible = sum(int(d["eligibleStocks"]) for d in days)
    priced = sum(int(d["withPrice"]) for d in days)
    assert eligible == src["admitted"] == results["complete"] == 57777
    assert priced == results["priceEligible"] == 51602
    common = 0
    for t, d in enumerate(days):
        assert 0 <= int(d["withPrice"]) <= int(d["eligibleStocks"]) <= 1167
        assert 0 <= int(d["pricedLeaves"]) <= int(d["evaluableLeaves"]) == len(selected)
        assert (int(d["withPrice"]) > 0) == (t + 5 < len(days))
        assert int(d["commonDay"]) == (int(d["pricedLeaves"]) == len(selected))
        assert int(d["allBasketsPriced"]) == 0
        common += int(d["commonDay"])
    assert common == results["pricedAllDays"] == 50
    assert sum(int(d["pricedLeaves"]) > 0 for d in days) == results["pricedAnyDays"] == 55
    assert sum(int(d["withPrice"]) for d in days if d["commonDay"] == "0") == results["eligibleNoMatchingDay"]
    assert sum(int(d["pricedLeaves"]) for d in days) == sum(int(r["hitDays"]) for r in selected)

    rejected = ("unmatured opening_limit_up closing_limit_down suspended_or_no_amount flagged "
                "ex_memo reference_break absent invalid outside_ordinary_limit lot_unaffordable "
                "no_lot_volume bad_signal_day").split()
    sums = Counter()
    for r in rows:
        counts = {k: int(v) for k, v in r.items() if k not in (
            "declaredKey", "support", "sourceVersion", "decision") and not k.startswith("slip")}
        assert all(v >= 0 for v in counts.values())
        assert total == counts["total"] == counts["unknown"] + counts["passes"] + counts["fails"]
        assert counts["passes"] == counts["withPrice"] + sum(counts[k] for k in rejected)
        assert counts["withPrice"] == counts["commonPricedHits"] + counts["unmatchedPricedHits"]
        assert max(counts["worst500"], counts["commonLosses"]) <= counts["commonPricedHits"]
        assert counts["allBasketsPricedDays"] == 0
        if r in selected:
            assert counts["passes"] + counts["fails"] == eligible and counts["commonDays"] == common
        else:
            assert counts["unknown"] == total and counts["commonDays"] == 0
            assert all(v == "" for k, v in r.items() if k.startswith("slip"))
        sums.update(counts)

    references = {}
    for bps in (0, 5, 25, 50):
        prefix = "slip" + str(bps)
        ref, = {float(r[prefix+"ReferenceBp"]) for r in selected}
        references[bps] = ref
        for r in selected:
            net = float(r[prefix+"NetBp"])
            diff = float(r[prefix+"DeltaBp"])
            assert math.isclose(net-ref, diff, abs_tol=1.1e-6)
            assert int(r[prefix+"Position"]) == 1 + sum(float(x[prefix+"DeltaBp"]) > diff for x in selected)
            assert int(r[prefix+"Reps"]) == 1000
            assert 0 <= int(r[prefix+"PositiveReps"]) <= 1000
            assert r[prefix+"StrictNetBp"] == r[prefix+"StrictDeltaBp"] == ""
            if not bps:
                assert net < 0 and float(r[prefix+"Lo95"]) < 0 < float(r[prefix+"Hi95"])
            else:
                assert net < float(r["slip0NetBp"]) and ref < references[0]
    # Pin the original formulae for both commissions, seller tax and per-leg
    # slippage. The retained aggregates cannot establish actual fills.
    matrix = get("panel-matrix.py").decode()
    for fragment in ("opening=a[i+1][2];closing=a[i+5][5]", "c=qty*opening;f=qty*closing",
                     "cost=commission(c)+commission(f)+(f*5+5000)//10000",
                     "sum((v*h+5000)//10000 for v in (c,f))",
                     "max(500,(8*v+5000)//10000)+(v+50000)//100000"):
        assert fragment in matrix
    return {
        "original": revision, "registry": len(rows), "changedCodeSinceOriginal": changed,
        "usable": len(selected), "unsupported": len(rows)-len(selected),
        "signalDays": len(days), "commonDays": common, "commonFullBasketDays": 0,
        "symbolDays": total, "eligible": eligible, "priceEligible": priced,
        "passes": sums["passes"], "fails": sums["fails"], "unknown": sums["unknown"],
        "priceRejectedOrImmature": {k: sums[k] for k in rejected if sums[k]},
        "commonPricedHits": sums["commonPricedHits"], "commonOver1pct": sums["commonOver1pct"],
        "commonLosses": sums["commonLosses"], "referencesBp": references, "rankChecks": len(selected)*4,
        "privateDecisionsReplayed": False, "productionRanking": False, "formalSignoff": False
    }


if __name__ == "__main__":
    print(json.dumps(check(), sort_keys=True))
