"""Compare the real chart projection with independent decimal arithmetic on retained originals."""
from decimal import Decimal, ROUND_HALF_UP
import hashlib, json, subprocess, sys
from pathlib import Path

base = Path(__file__).resolve().parents[1]
root = Path(sys.argv[1])
calendar = json.loads((base/'config/research-calendar-2026.json').read_bytes())
previous, last = {}, None
for day in calendar['sessions']:
    if day['open']:
        previous[day['date']] = last
        last = day['date']

sources, hashes = [], []
for directory in ('tx','ths-close'):
    for file in sorted((root/directory).glob('??????.json')):
        raw = file.read_bytes()
        obj = json.loads(raw)
        h = obj.get('history',obj)
        assert h['code']==file.stem and h['src']==directory.split('-')[0] and h['adjust']=='qfq'
        sources.append(h)
        hashes.append(hashlib.sha256(raw).hexdigest())
assert sources
js = """
const {chartSeries}=require('./src/core/stock-measurements');
const open=new Set(require('./config/research-calendar-2026.json').sessions.filter(x=>x.open).map(x=>x.date));
const data=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
process.stdout.write(JSON.stringify(data.map(h=>chartSeries(h,{code:h.code,session:d=>open.has(d)}).rows
  .map(r=>[r.date,r.adjustedPreviousClose,r.chg,r.pct,r.amp]))));
"""
views=json.loads(subprocess.check_output(['node','-e',js],cwd=base,input=json.dumps(sources).encode()),parse_float=Decimal)
report=[]
for source,view,digest in zip(sources,views,hashes,strict=True):
    prior = None
    checked = 0
    for row,values in zip(source['rows'],view,strict=True):
        assert row['date']==values[0]
        if prior and previous.get(row['date'])==prior['date']:
            close,high,low,ref=[Decimal(str(v)) for v in (row['close'],row['high'],row['low'],prior['close'])]
            def pct(delta):
                return (delta*100/ref).quantize(Decimal('0.01'),rounding=ROUND_HALF_UP)
            assert values[1:]==[ref,close-ref,pct(close-ref),pct(high-low)], (source['code'],values)
            checked+=1
        else:
            assert values[1:]==[None]*4, (source['code'],values)
        prior=row
    report.append(dict(code=source['code'],provider=source['src'],sha256=digest,through=prior['date'],
                       comparisons=checked,noAdjacentReference=len(view)-checked))
print(json.dumps(dict(priceBasis='qfq',liveCertified=False,files=report),indent=2))
