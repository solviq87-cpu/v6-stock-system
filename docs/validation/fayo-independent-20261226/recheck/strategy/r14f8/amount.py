"""Read a single SZSE amount from the previously held workbook. Keep exact values private."""
from pathlib import Path
from decimal import Decimal as D
import sys,os,hashlib,json,openpyxl
if not __debug__:raise RuntimeError('Assertions required')
O=Path(__file__).resolve().parent;P=Path(os.environ['FAYO_PRIVATE']);R=Path(sys.argv[1]);M=Path(sys.argv[2]);f=M/'quotes2026-12-212026-12-25.xlsx'
H=lambda f:hashlib.sha256(f.read_bytes()).hexdigest();J=lambda f:json.loads(f.read_bytes())
m=J(Path(str(f)+'.meta'));assert m['status']==200 and m['sha256']==H(f)
d=openpyxl.load_workbook(f,read_only=True,data_only=True);sheet=d.active;sheet.reset_dimensions()
rows=sheet.iter_rows(values_only=True);header=next(rows);assert header[10]=='成交金额(万元)'
z=next(v for v in rows if str(v[0]).startswith('2026-12-25')and str(v[1]).zfill(6)=='002594')
v=D(str(z[10]).replace(',',''));assert v>0
a=R/'docs/validation/fayo-wb122-real-market-input-20261225.json';r=next(x for x in J(a)['stocks']if x['symbol']=='002594')['bars'][-1]
assert r['date']=='2026-12-25' and all(D(str(r[k]))==D(str(z[i]))for i,k in enumerate(('open','high','low','close'),4))
private=dict(amountCNY=int(v*10000),source10k=str(v))
assert private['amountCNY']==v*10000
target=P/'amount14.json';target.write_text(json.dumps(private))
out=dict(source={k:m[k]for k in ('name','status','startAt','knownAt','sha256','bytes')},symbol='002594',day=r['date'],archive=H(a),currency='CNY',sourceUnit=header[10],scale=10000,ohlc=4,actualLate=True,private=H(target),scope='SZSE all trades, published to 0.01 ten-thousand CNY. Not auction-only. Never backdated, never mixed into the signal as known.')
(O/'amount.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
