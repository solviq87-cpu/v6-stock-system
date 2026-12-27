"""STAR opening units, independent source clocks and exact exercise with the native reader. Use archived pairs only."""
from panel import *
import re,subprocess
def run(repo,copy,local,out):
 result={'cases':[],'source':'Tencent public detail page 0 and dated minute query. Four low-frequency pairs. All received on 2026-12-26.',
  'boundary':'70 vendor prints per page, often grouped. The dealer page has no date and only displays whole lots. Pair with dated securities by symbol, opening, time, amount and previous-close identity. The minute field is the precise source for STAR share totals. No claim to individual exchange executions.',
  'late':'15:00 and 15:30 are different provider slots. No inference of post-market order type from a later cumulative change. No 12/25 cutoff receives retrospective input.'}
 windows=[]
 for c in ['688001','688002','688981','600000']:
  base=str(Path(local)/('opening-'+c))
  receipts=json.load(open(base+'-capture.json'))
  assert len(receipts)==2 and all(x['status']==200 for x in receipts)
  reads=[Path(base+'-'+str(i)+'.bin').read_bytes()for i in range(2)]
  assert all(H(b)==x['sha256'] for b,x in zip(reads,receipts))
  assert 15000<=receipts[1]['at']-receipts[0]['receivedAt']
  m=re.fullmatch(rb'\s*v_detail_data_sh'+c.encode()+rb'=\[0,"([^"]+)"\];?\s*',reads[0]);assert m
  detail=[r.split('/') for r in m[1].decode().split('|')]
  assert len(detail)==70 and all(int(r[0])==i and (not i or r[1]>=detail[i-1][1]) for i,r in enumerate(detail))
  obj=json.loads(reads[1])['data']['sh'+c]
  assert obj['data']['date']=='20261225'
  q=obj['qt']['sh'+c];assert q[2]==c and q[30].startswith('20261225')
  minute=[r.split() for r in obj['data']['data']]
  assert len(minute)==267 and all(len(r)==4 and(not i or r[0]>minute[i-1][0]) for i,r in enumerate(minute))
  star=c.startswith('688');unit='shares' if star else 'displayed lots'
  t0,x0,v0,a0=minute[0];seq,t,px,_,lots,cash,_=detail[0]
  assert t0=='0930' and t in ('09:25:00','09:25:01')
  assert D(px)==D(x0)==D(q[5]) and D(cash)==D(a0)
  shares=int(v0)*(1 if star else 100)
  assert int(lots)==(shares+50)//100 and abs(D(cash)-D(px)*shares)<=1
  fifteen=next(row for row in minute if row[0]=='1500');end=minute[-1]
  assert int(q[6])==int(fifteen[2])
  if star:assert int(fifteen[2])==json.load(open(Path(out)/'units.json'))['star'][c]
  for m in minute[:4]:
   cutoff=m[0][:2]+':'+m[0][2:]+':00'
   assert cutoff<detail[-1][1]
   eligible=[r for r in detail if r[1]<cutoff]
   lotSum=sum(int(r[4]) for r in eligible);amt=sum(int(r[5]) for r in eligible)
   windows.append(dict(code=c,before=cutoff,displayRows=len(eligible),displayWholeLots=lotSum,displayCashYuan=amt,
      minuteNative=int(m[2]),minuteUnit=unit,minuteCashYuan=m[3],minusDisplayedNative=int(m[2])-lotSum*(100 if star else 1),
      minusDisplayedYuan=str(D(m[3])-amt)))
  row=dict(code=c,day='2026-12-25',name=q[1],quoteDate=q[30],attempts=receipts,
   detailRows=len(detail),lastTime=detail[-1][1],firstTime=t,price=px,firstLots=int(lots),wholeLotTimes100=int(lots)*100,
   minuteCode=t0,firstMinuteQuantity=int(v0),minuteUnit=unit,amountYuan=int(cash),displayDeltaShares=shares-int(lots)*100,
   amountMinusPriceSharesYuan=str(D(cash)-D(px)*shares),firstPreciseShares=shares if star else None,
   minuteRows=len(minute),at1500Native=int(q[6]),at1530Native=int(end[2]),
   deltaNative=int(end[2])-int(q[6]),deltaAmountYuan=str(D(end[3])-D(fifteen[3])))
  for k,r in [('before',repo),('proposed',copy)]:
   parsed=json.loads(subprocess.check_output(['node',str(Path(out)/'prints.cjs'),r,local,'offline',c]))
   assert parsed['attempts']==receipts
   matched=parsed['matched']
   assert bool(matched)==(c=='600000' or k=='proposed' and t=='09:25:00'),(k,c,matched)
   if matched:
    assert matched['knownAt']==receipts[1]['receivedAt'] and matched['lots']==int(lots)
    if star:assert matched['volumeShares']==shares
    else:assert 'volumeShares' not in matched
   row[k]={'moduleSha':parsed['readerSha'],'matched':matched}
  result['cases'].append(row)
 write_json(out,'opening-units.json',result)
 write_csv(out,'opening-windows.csv',windows)
if __name__=='__main__':run(*sys.argv[1:])
