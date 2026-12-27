"""Offline turnover recomputation at reported precision. Never mutates measurement inputs."""
from pathlib import Path
from decimal import Decimal as D,ROUND_HALF_UP
import sys,json,hashlib,csv,datetime as dt,re,subprocess,collections
repo,held,raw,batch,strategy,business,scratch,out=map(lambda x:Path(x).resolve(),sys.argv[1:9])
assert not out.is_relative_to(repo) and not scratch.is_relative_to(repo)
for d in [out,scratch]:d.mkdir(exist_ok=True,parents=True)
sys.path.insert(0,str(held))
from exchange import table
H=lambda b:hashlib.sha256(b).hexdigest()
def save(f,q):(out/f).write_text(json.dumps(q,ensure_ascii=False,indent=2)+'\n')
def toint(x):
 v=D(x.replace(',','')if isinstance(x,str)else x)
 assert v==int(v)
 return int(v)
def two(x):return x.quantize(D('.01'),rounding=ROUND_HALF_UP)
def pct(v,f):return D(v)*100/f
def rounded(v,f):return two(pct(v,f))
def utc(t):return dt.datetime.fromisoformat(t)
def numdate(t):return int(utc(t).timestamp()*1000)
def csvwrite(f,rows):
 with (out/f).open('w',newline='') as fp:
  w=csv.DictWriter(fp,fieldnames=rows[0],lineterminator='\n');w.writeheader();w.writerows(rows)
assert subprocess.check_output(['git','-C',repo,'rev-parse','HEAD']).decode().strip()=='aa526144453b477752f72deb06c00f3418e3e3d7'
sources={}
def verify(p,m=None):
 if m is None:m=p.with_name(p.name+'.meta')
 v=json.loads(m.read_bytes());b=p.read_bytes();digest=H(b)
 assert str(v.get('http',v.get('status')))=='200' and v['sha256']==digest and v.get('size',v.get('bytes'))==len(b)
 sources[p.name]=dict(received=v.get('knownAt',v.get('receivedAt')),hash=digest,url=v['url'])
 return b
def useTable(p):
 verify(raw/p)
 return list(table(raw/p))
def one(x):q=list(x);assert len(q)==1;return q[0]
def asPct(x):return str(x.quantize(D('.000001'),rounding=ROUND_HALF_UP))
def price4(r):return tuple(map(D,r))
js=verify(raw/'sse_stock.js').decode()
for word in ['structureRankParams.NEGO_VOL = 1','COMMON_SSE_SJ_GPSJ_GBJG_L','发行股本(万股/万份)','VOL: v.NEGO_VOL','_this.structureRankParams.SEARCH_DATE = searchDate']:assert word in js
src=(repo/'V6_BO/em.js').read_text()
for word in ['volume: scaled(f[6])','turnover: scaled(f[38])','mktcap: scaled(f[45], 8)','floatCap: scaled(f[44], 8)']:assert word in src
sh=[];native=[];shRanks={}
for suffix in ['22','25']:
 d='2026-12-'+suffix; name='rank'+suffix+'.json';r=json.loads(verify(batch/'sh'/name))
 assert r['sqlId']=='COMMON_SSE_SJ_GPSJ_GBJG_L'
 z=r['result'];assert len(z)==len(set(x['A_STOCK_CODE']for x in z))==10
 assert all(t['TRADE_DATE']==d.replace('-','')for t in z) and all(D(x['NEGO_VOL'])>=D(y['NEGO_VOL'])for x,y in zip(z,z[1:]))
 shRanks[d]=[(x['A_STOCK_CODE'],x['NEGO_VOL'],x['ISSUE_VOL'])for x in z]
 for i,t in enumerate(z,1):
  c=t['A_STOCK_CODE'];sym='sh'+c
  tfile=strategy/('tencent'+c+'.json');sfile=strategy/('sohu'+c+'.json');afile=business/('review-'+c+'.raw')
  if not(tfile.is_file() and sfile.is_file() and afile.is_file()):continue
  tx=json.loads(verify(tfile,tfile.with_suffix('.meta')))['data'][sym]
  so=json.loads(verify(sfile,sfile.with_suffix('.meta')).decode('gb18030'))[0]
  si=json.loads(verify(afile,afile.with_name(afile.name+'.json')))['result']
  assert so['status']==si['status']['code']==0 and so['code']=='cn_'+c and 'symbol='+sym+'&' in sources[afile.name]['url']
  x=one(v for v in tx['day']if v[0]==d);y=one(v for v in so['hq']if v[0]==d);a=one(v for v in si['data']if v['day']==d)
  assert price4(x[1:5])==price4([y[1],y[2],y[6],y[5]])==price4([a[k]for k in ['open','close','high','low']])
  lot=toint(x[5]);soLots=toint(y[7])
  v=lot*100;stock=toint(a['volume'])
  den=toint(D(t['NEGO_VOL'])*10000);issued=toint(D(t['ISSUE_VOL'])*10000)
  assert den<=issued and den>0 and den%100==issued%100==0
  q=rounded(v,den);ref=D(y[9].removesuffix('%'))
  # The two-decimal table shows units of 10,000 shares. Include a full last decimal place on either side.
  assert q==rounded(v,den-100)==rounded(v,den+100)==rounded(stock,den)==rounded(soLots*100,den)==ref
  rec=dict(day=d,ticker=c,rank=i,floatWan=t['NEGO_VOL'],issuedWan=t['ISSUE_VOL'],displayImpliedShares=den,sohuMinusTencentLots=soLots-lot,sinaLessLotsShares=stock-v,sinaMinusSohuShares=stock-soLots*100,computedPct6=asPct(pct(v,den)),pct2=str(q),sohuMatch=True,fullTickSensitivityStable=True,issuerVolumePct2=str(rounded(v,issued)),issuerInsteadChanges=rounded(v,issued)!=q)
  if suffix=='25':
   fields=tx['qt'][sym];assert fields[2]==c and D(fields[3])==D(x[2]) and D(fields[6])==D(fields[36])==lot and fields[30].startswith('20261225')
   assert D(fields[38])==q
   capDifference=D(fields[44])*10**8-den*D(x[2])
   assert abs(capDifference)<=D(500000)+100*D(x[2])
   rec.update(quoteSourceClock=fields[30],tencentMatch=True,floatCapDifferenceCNY=str(capDifference),usingRoundedMarketCapPct2=str(rounded(v,D(fields[45])*10**8/D(x[2]))))
   native.append(dict(code=c,receivedAt=numdate(sources[tfile.name]['received']),rosterReceivedAt=numdate(sources[name]['received']),fields=fields,shares=v,denominator=den,r2=float(q),issue=issued,wrongD=float(rounded(v,issued))))
  sh.append(rec)
assert len(sh)==6 and len(native)==3
assert {x['ticker']for x in sh}=={'601988','601857','600028'}
(scratch/'native-sh.json').write_text(json.dumps(native))
save('sse.json',dict(shRankingRowsByDate={k:len(v)for k,v in shRanks.items()},sameCompositionAndCapital=shRanks['2026-12-22']==shRanks['2026-12-25'],pairedTickerDates=len(sh),ohlcMatchedThreeFeeds=len(sh),sohuVsTencentIdenticalLots=sum(r['sohuMinusTencentLots']==0 for r in sh),tencentLotsConvertedToShares=True,roundingDifferenceRange=[min(r['sinaLessLotsShares']for r in sh),max(r['sinaLessLotsShares']for r in sh)],reportedTurnoverMatches=len(sh),tencentSnapshotRows=len(native),usingIssueVolumeChanges=sum(x['issuerInsteadChanges'] for x in sh),records=sh,scope='SSE 10-name ranking, exact date in every row, unit 10,000 shares with two displayed decimals. These are rounded quantities, not registration certificates. Historical quotes received later. Vendor feeds may share upstream inputs. No same-session claim.'))
roster=useTable('szroster.xlsx'); index=useTable('index399106.xlsx')
q=useTable('quotes2026-12-212026-12-25.xlsx')
info=json.loads(verify(raw/'index399106.json'))[0]['metadata']
assert info['subname']=='399106 深证综合指数 2026-12-25' and info['recordcount']==len(index)==2942
a={v['A股代码']:v for v in roster};ix={v['证券代码']:v for v in index}
assert len(a)==len(roster)==2906 and len(ix)==len(index) and a.keys()<=ix.keys()
ab=[];onlyB=set(ix)-set(a);abIDs=set()
for code,v in a.items():
 for k in ['总股本','流通股本']:assert toint(v['A股'+k])==toint(ix[code][k])
 b=v['B股代码']
 if not b:continue
 assert b in onlyB and b not in abIDs
 abIDs.add(b)
 for k in ['总股本','流通股本']:assert toint(v['B股'+k])==toint(ix[b][k])
 den=toint(v['A股流通股本']);dB=toint(v['B股流通股本'])
 row=one(t for t in q if t['交易日期']=='2026-12-25'and t['证券代码']==code)
 vol=toint(D(row['成交量(万股)'].replace(',',''))*10000)
 assert min(den,dB)>0
 ab.append(dict(code=code,b=b,rosterRow=v['line'],aIndexRow=ix[code]['line'],bIndexRow=ix[b]['line'],quoteRow=row['line'],positive=vol>0,AOnlyPct2=str(rounded(vol,den)),incorrectMixedPct2=str(rounded(vol,den+dB)),changedPct2=rounded(vol,den)!=rounded(vol,den+dB),understatementPP=asPct(pct(vol,den)-pct(vol,den+dB))))
assert len(ab)==33
csvwrite('ab.csv',ab)
save('capital.json',dict(day='2026-12-25',rosterA=len(a),sameAInIndex=len(a),withB=len(ab),correspondingBRows=len(abIDs),standaloneB=sorted(onlyB-abIDs),positive=sum(v['positive']for v in ab),wrongMixedChanges=sum(v['changedPct2']for v in ab),largestDifferencePP=max(ab,key=lambda v:D(v['understatementPP'])),description='Independent instrument matching on SZSE roster and SZSE 399106 components. Same exchange, no independent upstream claim. Negative control only, denominator A float plus B float incorrectly for an A quantity. Volumes are all-method daily amounts in 10,000 shares, not intraday provider volumes.'))
save('capital-inputs.json',sources)
