"""Independent offline check, operated on archived vendor bytes, with pandas and numpy."""
from pathlib import Path
from itertools import combinations
from hashlib import sha256
import base64
import json
import sys

import numpy as np
import pandas as pd

here = Path(__file__).resolve().parent
protocol = json.loads((here / "protocol.json").read_text())
report = json.loads((here / "report.json").read_text())
frames = {}
for identity in protocol["symbols"]:
    code = identity["code"]
    receipt = json.loads((Path(sys.argv[1]) / (code + ".json")).read_text())
    raw = base64.b64decode(receipt["rawEvidence"]["data"])
    expected = next(item for item in report["source"] if item["code"] == code)
    assert sha256(raw).hexdigest() == expected["rawSha256"]
    key = ("sh" if code.startswith("6") else "sz") + code
    values = json.loads(raw)["data"][key]["day"]
    frames[code] = pd.DataFrame([(r[0], float(r[2]), float(r[5])) for r in values],
                                columns=["day", "close", "lots"]).set_index("day").iloc[-120:]
close = pd.DataFrame({k: f.close for k, f in frames.items()})
volume = pd.DataFrame({k: f.lots for k, f in frames.items()})
assert close.shape == (120, 4) and not close.isna().any().any()
short = close.pct_change(5) * 100
long = close.pct_change(20) * 100
relative = long.sub(long.mean(axis=1), axis=0)
returns = np.log(close).diff()
efficiency = (np.log(close) - np.log(close.shift(5))).abs() / returns.abs().rolling(5).sum()
activity = volume / volume.rolling(5).mean().shift(1)
future = (close.shift(-5) / close - 1) * 100
pairs = list(combinations(close.columns, 2))
days = close.index[20:]
edges = {d: [] for d in days}
near = 0
matched = 0
checks = {}

for a, b in pairs:
    corr = returns[a].rolling(20).corr(returns[b])
    mask = (short[a] > 0) & (short[b] > 0) & corr.ge(protocol["strongPairMinCorrelation"])
    for day in days[mask[days]]:
        edges[day].append((corr[day], *sorted([a, b])))
    similar = (short[a] - short[b]).abs().le(protocol["sameStrengthMaxDifferencePp"])
    near += int(similar.loc[days].sum())
    eligible = similar & (relative[a] - relative[b]).abs().le(protocol["sameBasketRelative20SessionMaxDifferencePp"])
    matched += int(eligible.loc[days].sum())
    for name, metric in (("pathEfficiency", efficiency), ("relativeVolume", activity)):
        tally = checks.setdefault(name, dict(higherLater=0, equalLater=0, lowerLater=0, pending=0, tiedMetric=0, unavailable=0))
        for day in days[eligible[days]]:
            delta = metric.at[day, a] - metric.at[day, b]
            outcome = (future.at[day, a] - future.at[day, b]) * np.sign(delta)
            if pd.isna(delta):
                field = "unavailable"
            elif abs(delta) < 1e-12:
                field = "tiedMetric"
            elif pd.isna(outcome):
                field = "pending"
            elif abs(outcome) < 1e-12:
                field = "equalLater"
            else:
                field = "higherLater" if outcome > 0 else "lowerLater"
            tally[field] += 1

grouping = report["grouping"]
positive = int(short.loc[days].gt(0).sum().sum())
assert grouping["positiveCandidateOccurrences"] == positive
assert grouping["daysWithPairs"] == sum(bool(es) for es in edges.values())
assert grouping["similarEdges"] == sum(map(len, edges.values()))
disjoint = 0
for es in edges.values():
    seen = set()
    for _, a, b in sorted(es, key=lambda x: (-x[0], x[1], x[2])):
        if not seen.intersection([a, b]):
            seen.update([a, b])
            disjoint += 1
assert grouping["disjointPairs"] == disjoint
assert grouping["slotsAfterGrouping"] == positive - disjoint
assert report["matched"]["matchedPairDays"] == matched
assert report["matched"]["withinFiveSessionTolerance"] == near
for name, counts in checks.items():
    assert report["matched"][name] == counts
print(json.dumps(dict(pandas=pd.__version__, numpy=np.__version__, check="matched",
                      positiveStockDays=positive, eligiblePairDays=matched, disjointPairs=disjoint,
                      performanceSampleCount=0), indent=2))
