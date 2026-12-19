"""Node 22 on PATH, DuckDB on PYTHONPATH. Optional argv[1] overrides FAYO checkout root."""
from pathlib import Path
from hashlib import sha256
from time import perf_counter_ns
from statistics import median
import json
import platform
import subprocess
import sys

import duckdb

if not __debug__:
    raise RuntimeError("Do not disable correctness assertions")
folder = Path(__file__).resolve().parent
root = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else folder.parents[3]
reference = json.loads(subprocess.check_output(["node", str(folder/"duck.cjs"), str(root)]))
assert reference["node"].startswith("v22.")
filename = root / reference["input"]
expected = reference.pop("expected")
samples = reference.pop("samples")
assert sha256(filename.read_bytes()).hexdigest() == reference["receiptHash"]

# These normalized columns are a derived view of a single validated, immutable receipt.
# They do not replace the application's replay, origin or safety checks.
projection = """
  SELECT r.stock.symbol AS symbol, r.stock.provider AS vendor,
         r.priceBasis AS basis, r.retrievedAt AS available,
         b.date AS trading_day, b.open AS o, b.high AS h, b.low AS l,
         b.close AS c, b.volume AS v, b.knownAt AS known_at
    FROM read_json(?, format='unstructured') r, unnest(r.stock.bars) t(b)
   WHERE r.provider = r.stock.provider AND r.priceBasis = r.stock.priceBasis
     AND r.stock.observedAt = r.retrievedAt AND r.units.volume = 'shares'
"""


def connect():
    return duckdb.connect(":memory:", config={"threads": 1})


def read(db, materialized=False, *, offset=0, basis="unadjusted"):
    source = "daily" if materialized else "(" + projection + ")"
    at = reference["asOf"] + offset
    args = [] if materialized else [str(filename)]
    query = f"""
      SELECT trading_day::VARCHAR, o, h, l, c, v, known_at
        FROM {source}
       WHERE vendor='sina' AND symbol='600000' AND basis=?
         AND available<=? AND known_at<=?
       ORDER BY trading_day
    """
    return db.execute(query, [*args, basis, at, at]).fetchall()


def check(rows):
    assert [list(r) for r in rows] == expected


def elapsed(start):
    return (perf_counter_ns() - start) / 1e6


start = perf_counter_ns()
db = connect()
first = read(db)
reference["firstDuckOpenReadMs"] = elapsed(start)
check(first)
start = perf_counter_ns()
db.execute("CREATE TEMP TABLE daily AS " + projection, [str(filename)])
reference["duckBuildMs"] = elapsed(start)
for cached in (False, True):
    check(read(db, cached))
    assert not read(db, cached, offset=-1)
    assert not read(db, cached, basis="qfq")

names = ["duckReopenJson", "duckJson", "duckReused"]
samples.update({k: [] for k in names})
for i in range(34):
    for k in (reversed(names) if i % 2 else names):
        start = perf_counter_ns()
        current = connect() if k == "duckReopenJson" else db
        rows = read(current, k == "duckReused")
        value = elapsed(start)
        if current is not db:
            current.close()
        check(rows)
        if i >= 3:
            samples[k].append(value)
db.close()
assert sha256(filename.read_bytes()).hexdigest() == reference["receiptHash"]
reference.update({
    "base": "ac685781c4f1c67c087f2943fe204d590b40b07f",
    "python": platform.python_version(), "duckdb": duckdb.__version__, "threads": 1,
    "scope": "offline-verified-archive; OS page cache uncontrolled; shared cloud CPU",
    "symbol": "600000", "provider": "sina", "unit": "shares", "bytes": filename.stat().st_size,
    "columns": ["date", "open", "high", "low", "close", "volume", "knownAt"],
    "from": expected[0][0], "to": expected[-1][0], "rows": len(expected),
    "knownAtMinusOneRows": 0, "qfqRows": 0, "sourceTimestamp": None,
    "warmup": 3, "repeats": 31, "allRowsMatched": True,
    "medianMs": {k: round(median(v), 6) for k, v in samples.items()},
    "timesMs": {k: [round(x, 6) for x in v] for k, v in samples.items()},
})
print(json.dumps(reference, indent=2, ensure_ascii=False))
