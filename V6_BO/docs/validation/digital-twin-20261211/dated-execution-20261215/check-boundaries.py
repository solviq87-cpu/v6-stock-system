"""Offline comparison of dated buy/sell boundaries. Run from the repository root."""
from decimal import Decimal, ROUND_HALF_UP
from itertools import product
from subprocess import run
import json
cases=[]
days=['2019-07-19','2019-07-22','2020-08-21','2020-08-24','2021-11-12','2021-11-15','2026-07-03','2026-07-06','2026-12-03']
for (symbol,market),date,st,cents,side in product([('000001','main'),('600000','main'),('300001','chinext'),('688001','star'),('830799','bse')],days,[False,True],[1,2,4,5,9,10,11,20,115,265,1045,1715,3305,100000],['buy','sell']):
 if market=='bse':rate=30 if date>='2021-11-15' else None
 elif market=='star':rate=20 if date>='2019-07-22' else None
 elif market=='chinext':rate=20 if date>='2020-08-24' else 5 if st else 10
 else:rate=5 if st and date<'2026-07-06' else 10
 if rate:
  sign=1 if side=='buy' else -1
  limit=round(Decimal(cents)*Decimal(100+sign*rate)/100+Decimal('0.00000'),8).quantize(Decimal('1'),rounding=ROUND_HALF_UP)
  if market!='bse' and date>='2026-07-06' and limit==cents:limit=max(1,cents+sign)
  expected=float(limit/100)
 else:expected=None
 cases.append([{'symbol':symbol,'market':market},{'date':date,'isST':st,'open':cents/100},side,expected])
js="""
const fs=require('node:fs'),engines=['./V6_BO/src/strategy/historical-session','./V6_WEB/src/vendor/historical-session'].map(x=>require(x));
const cases=JSON.parse(fs.readFileSync(0,'utf8'));let diffs=[],n=0;
for (const engine of engines)for(const [s,b,side,expected] of cases){
 const actual=engine.atLockedLimit(b,{close:b.open},s,side);
 const blocked=expected===null||(side==='buy'?b.open>=expected:b.open<=expected);
 if((actual.boundary??null)!==expected||actual.blocked!==blocked)diffs.push({s,b,side,expected,blocked,actual});
 n++;
}
console.log(JSON.stringify({n,discrepancies:diffs.length,example:diffs[0]}));
"""
result=json.loads(run(['node','-e',js],input=json.dumps(cases),text=True,capture_output=True,check=True).stdout)
print(json.dumps(result, ensure_ascii=False))
if result['n'] != 5040 or result['discrepancies'] != 0:
    raise SystemExit(1)
