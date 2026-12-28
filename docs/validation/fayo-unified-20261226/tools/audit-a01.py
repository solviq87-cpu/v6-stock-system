"""Validate existing A01 outputs independently of the strategy code. No new trials."""
from pathlib import Path
from datetime import datetime, timedelta, timezone
import json,hashlib,math,statistics,collections

if not __debug__: raise RuntimeError('Assertions must be enabled')
D=Path(__file__).resolve().parents[1]/'proof'
load=lambda file:json.loads(Path(file).read_bytes())
sha=lambda file:hashlib.sha256(Path(file).read_bytes()).hexdigest()
plan=load(D/'plan.json')
report=load(D/'replay.json')
assert sha(D/'plan.json')==report['freeze']==(D/'freeze').read_text().splitlines()[1].split()[0]
assert sha(plan['data'])==plan['sha256']
cal=Path('V6_BO/config/research-calendar-2026.json')
assert sha(cal)==report['calendar']
days=[d['date'] for d in load(cal)['sessions'] if d['open']]
data=load(plan['data'])
by_symbol={x['symbol']:{b['date']:b for b in x['bars']} for x in data['stocks']}
tz=timezone(timedelta(hours=8))
def clock(day,hour):
 return datetime.fromisoformat(day).replace(hour=hour,tzinfo=tz)
def known(b,day,asof):
 try:
  return (b['closed'] is True and b['date']==day and b['priceBasis']=='unadjusted'
          and clock(day,15)<=datetime.fromisoformat(b['knownAt'])<=datetime.fromisoformat(b['observedAt'])<=asof)
 except (TypeError,ValueError,KeyError):return False

def verify(w):
 lo,hi=map(days.index,w['period'])
 assert w['horizon']==5
 seen=collections.defaultdict(set)
 count=0
 for e in w['ledger']:
  d=e['day'];i=days.index(d);code=e['code'];stock=by_symbol[code]
  assert lo<=i<i+1<i+5<=hi
  assert days[i+1]==e['entry'] and days[i+5]==e['exit']<=report['lastInput']
  assert not seen[code].intersection(range(i,i+6))
  seen[code].update(range(i,i+6))
  hist=days[i-20:i+1]
  assert len(hist)==21 and all(known(stock[x],x,clock(d,16)) for x in hist)
  assert all(known(stock[x],x,clock(x,16)) for x in days[i+1:i+6])
  assert stock[d]['close']>max(stock[x]['high'] for x in hist[:-1])
  assert math.isclose(stock[d]['volume']*20/sum(stock[x]['volume'] for x in hist[:-1]),e['ratio'])
  buy=stock[days[i+1]]['open']
  assert abs(10000*(stock[days[i+5]]['close']/buy-1)-e['rawBp'])<1e-7
  assert abs(10000*(min(stock[x]['low'] for x in days[i+1:i+6])/buy-1)-e['adverseBp'])<1e-7
  count+=1
 assert [x['ratio'] for x in w['trials']]==plan['ratios']
 for trial in w['trials']:
  byday=collections.defaultdict(list)
  for e in w['ledger']:
   if e['ratio']>trial['ratio']:byday[e['day']].append(e['rawBp'])
  assert trial['days']==len(byday) and trial['n']==sum(map(len,byday.values()))
  if byday:
   gross=statistics.mean(statistics.mean(x) for x in byday.values())
   assert all(abs(gross-cost-result)<=.000501 for cost,result in zip(plan['costBp'],trial['netDailyBp'],strict=True))
 return dict(period=w['period'],count=count,lastExit=max((e['exit'] for e in w['ledger']),default=None))
checks=[]
for fold,bounds in zip(report['folds'],plan['windows'],strict=True):
 a,b=fold['train'],fold['validation']
 assert [days.index(x) for x in a['period']+b['period']]==bounds
 assert bounds[2]-bounds[1]>plan['embargo'] and plan['holdout'][0]-bounds[3]>plan['embargo']
 checks.append([verify(a),verify(b)])
w=next(x for x in report['final'] if x['horizon']==5)
assert [days.index(x) for x in w['period']]==plan['holdout']
e=w['ledger'][0];d=e['day'];b=by_symbol[e['code']][d]
assert known(b,d,clock(d,16))
for fault in [dict(closed=False),dict(observedAt=None),dict(observedAt=clock(e['entry'],16).isoformat()),dict(knownAt=clock(d,14).isoformat())]:
 assert not known({**b,**fault},d,clock(d,16))
print(json.dumps(dict(experiment=plan['id'],report=sha(D/'replay.json'),folds=checks,
 holdout=verify(w),unobservedCalendarTail=[x for x in days if x>report['lastInput']],
 clockNegativeControls=4,retrained=False,pricePathsOnly=True,
 note='Archive timestamps only. No proof of original capture, point-in-time membership, execution or 60-session forward observation. Same-day exit at horizon 1 is not a T+1 compliant fill.'),indent=2))
