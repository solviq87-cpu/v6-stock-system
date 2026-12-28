"""FD025. Use the already pinned DuckDB archive. Never publish into the live chart cache."""
import hashlib,json,runpy,subprocess,sys,tempfile
from pathlib import Path

HERE=Path(__file__).resolve().parent
CODE='688065'
KEY='CN:SSE:'+CODE


def extract(db):
    import duckdb
    pin=runpy.run_path(str(HERE/'verify-holding-history.py'))['SHA']
    with db.open('rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()==pin
    with duckdb.connect(str(db),read_only=True,config={'enable_external_access':False,'threads':2}) as c:
        rows=c.execute("""
          select b.security_id,cast(trade_date as varchar),open,high,low,close,preclose,volume,amount,tradestatus,
             (select back_factor from adj_factors a where a.security_id=b.security_id and a.ex_date<=b.trade_date
              order by ex_date desc limit 1)
          from bars b where b.security_id=? and adjustflag='3' and trade_date between '2023-03-01' and '2023-06-30'
          order by trade_date
        """,[KEY]).fetchall()
        dates=c.execute("""select cast(calendar_date as varchar) from trade_calendar where is_trading_day=1
             and calendar_date between '2023-03-01' and '2023-06-30' order by calendar_date""").fetchall()
    assert len(rows)==82 and [r[1] for r in rows]==[r[0] for r in dates]
    # QFQ anchored at the last session of this historical window only.
    # Never use the provider's raw prices as a current adjusted feed.
    anchor=rows[-1][-1]
    bars=[]
    for key,day,o,h,l,close,pre,shares,amount,status,factor in rows:
        assert key==KEY and factor==anchor>0 and (not bars or bars[-1]['close']==pre)
        assert type(shares) is int and ((shares==amount==status==0) or (shares>0 and amount>0))
        ratio=factor/anchor
        bars.append(dict(code=CODE,date=day,open=o*ratio,high=h*ratio,low=l*ratio,close=close*ratio,
                         volume=shares/100,reportedVolumeShares=shares,amount=amount,tradeStatus=status))
    zero=[b['date'] for b in bars if b['amount']==0]
    assert zero==['2023-06-16','2023-06-19','2023-06-20','2023-06-21']
    return dict(code=CODE,src='FREE_DATA_v0 · 2023-06-30 前复权基准',adjust='qfq',frequency='1d',
        receivedAt=db.stat().st_mtime_ns//1000000,volumeUnit='lots',sharesPerLot=100,
        amountUnit='CNY',amountMethod='reported',rows=bars,sourceKey=KEY,sourceSHA256=pin,
        anchorFactor=anchor,rawBasis='unadjusted')


def run():
    check=runpy.run_path(str(HERE/'verify-daily-cursor.py'))
    assets=Path(sys.argv[2])
    db=Path(sys.argv[3]).resolve()
    archive=json.loads(subprocess.check_output([str(db.parent/'py/bin/python'),__file__,'extract',db]))
    with tempfile.TemporaryDirectory() as tmp:
        local=Path(tmp)/'derived.json'
        local.write_text(json.dumps(archive))
        check['sources'].clear()
        check['sources'][CODE]=str(local)
        def verify(*args):
            proof=check['verify'](*args)
            zero=[row['date'] for row in archive['rows'] if row['amount']==0]
            assert all([r[0] for r in v['zeroReadouts']]==zero for v in proof['views'])
            proof.update({k:v for k,v in archive.items() if k!='rows'})
            proof.update(scope='Private historical cache only. Database mtime is a local copy clock, not publication.',
                         sample=[b for b in archive['rows'] if '2023-06-15'<=b['date']<='2023-06-26'])
            return proof
        assert (assets/'fayo-history/2026-12-21.json').is_file()
        check['main'](verify,check['prepare'])


if __name__=='__main__':
    if not __debug__:raise RuntimeError('assertions required')
    if sys.argv[1]=='extract':print(json.dumps(extract(Path(sys.argv[2])),allow_nan=False))
    else:run()
