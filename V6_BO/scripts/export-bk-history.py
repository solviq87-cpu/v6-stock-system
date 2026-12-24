"""Read only the pinned public research snapshot. Write local JSONL to stdout."""
import hashlib
import json
import sys
from pathlib import Path

import duckdb  # isolated offline tool, never imported by FAYO


def export(db):
    with db.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != "95601e2f1f5b62595a80e735a52da3a64c7446ebe7f8c984e3394b96f90e4778":
            raise ValueError("Expected FREE_DATA_v0/ashare_pit.duckdb")
    with duckdb.connect(str(db), read_only=True, config={"enable_external_access": False, "threads": 2}) as con:
        dates = [str(row[0]) for row in con.execute("""
          select calendar_date from trade_calendar where is_trading_day=1
          and calendar_date <= date '2026-09-24' order by 1 desc limit 253
        """).fetchall()][::-1]
        print(json.dumps(dates))
        # Use the final session universe only for the final session scan.
        # Keep delisted symbols in the historical file for earlier decisions.
        data = con.execute("""
          select b.security_id, cast(trade_date as varchar), open, high, low, close,
                 preclose, volume, amount, tradestatus, isST, a.ex_date is not null
          from bars b left join adj_factors a
          on b.security_id=a.security_id and b.trade_date=a.ex_date
          where b.trade_date between ? and ? and adjustflag='3'
          order by b.security_id, trade_date
        """, [dates[0], dates[-1]])
        last, bars = None, []
        while batch := data.fetchmany(10000):
            for security, *row in batch:
                if last != security:
                    if last:
                        print(json.dumps([last, bars], allow_nan=False))
                    last, bars = security, []
                if bars and row[0] <= bars[-1][0]:
                    raise ValueError("non-unique session")
                bars.append(row)
        if bars:
            print(json.dumps([last, bars], allow_nan=False))


if __name__ == "__main__":
    export(Path(sys.argv[1]))
