"""MD17. No outbound call. Replay held official originals and recompute SDK differences."""
import json,gzip,hashlib,os,subprocess,sys,datetime,socket,runpy,collections,statistics
from pathlib import Path
from decimal import Decimal as D
assert __debug__ and {k for _,k in socket.if_nameindex()}=={'lo'}
repo=Path(sys.argv[1]).resolve()
V=repo/'V6_BO';docs=repo/'docs';root=docs/'validation/fayo-data-capability-20261211/real-intake-20261212'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
files={}
def digest(p):
 files[str(p.relative_to(repo))]=sha(p)
def data(p):
 digest(p);return json.loads(p.read_bytes())
def iso(ms):return datetime.datetime.fromtimestamp(ms/1000,datetime.timezone.utc).isoformat(timespec='milliseconds')
capture=V/'integration/six-photo-final-live-20261106bi.json'
sdk=data(capture)
route=V/'scripts/six-photo-sources.py';digest(route)
assert route.read_text().count("period='5',adjust=''")>=2
assert sdk['paidServicesUsed']==sdk['verifiedLive']==sdk['canTrade']==False
rows={x['id']:x for x in sdk['sources']}
def summarize(rec):
 fields=['id','interface','upstream','sdkVersion','requestAttempted','status']
 return {**{k:rec.get(k) for k in fields},'receiptUTC':iso(rec['observedAt']),'retained':len(rec.get('data',{}).get('records',[])),'truncated':rec.get('data',{}).get('truncated')}
sdkRetained=[summarize(v) for v in rows.values() if v.get('requestAttempted')]
def keyed(s,key,day=False):
 r=rows[s];assert r['status']=='returned' and r['instrument']['code']==sdk['code']
 ret={x[key][:10] if day else x[key]:x for x in r['data']['records']};assert len(ret)==len(r['data']['records'])
 return ret
def dec(v):return D(str(v))
a,b=[keyed(s,'日期',True) for s in ('akshare.daily','efinance.daily')]
assert len(a)==len(b)==5 and a.keys()==b.keys()
assert rows['akshare.daily']['upstream']==rows['efinance.daily']['upstream']=='eastmoney'
daily={k:sum(dec(q[k])==dec(b[d][k]) for d,q in a.items()) for k in ('开盘','最高','最低','收盘','成交量','成交额')}
m,n=keyed('akshare.minute.em','时间'),keyed('akshare.minute.sina','day')
joint=sorted(m.keys()&n.keys())
assert len(m)==len(n)==len(joint)==200
pairs=list(zip(('开盘','最高','最低','收盘'),('open','high','low','close')))
def valid(q,fields):
 op,hi,lo,cl=[dec(q[k]) for k in fields]
 return 0<lo<=min(op,cl)<=max(op,cl)<=hi
minute=dict(currentAdapterPeriodMinutes=5,labelsAllOnFiveMinuteGrid=all(s.endswith(':00') and int(s[14:16])%5==0 for s in joint),matched=len(joint),emOnly=len(m)-len(joint),sinaOnly=len(n)-len(joint),bothTruncated=all(rows[s]['data']['truncated'] for s in ['akshare.minute.em','akshare.minute.sina']),
 emValid=sum(valid(m[s],[q[0] for q in pairs]) for s in joint),sinaValid=sum(valid(n[s],[q[1] for q in pairs]) for s in joint),
 matches={b:sum(dec(m[s][a])==dec(n[s][b]) for s in joint) for a,b in pairs},
 ohlcMatch=sum(all(dec(m[s][a])==dec(n[s][b]) for a,b in pairs) for s in joint),
 volumeIfLotsVsSharesMatch=sum(dec(m[s]['成交量'])*100==dec(n[s]['volume']) for s in joint),amountMatch=sum(dec(m[s]['成交额'])==dec(n[s]['amount']) for s in joint),
 firstCloseMismatch=next((s for s in joint if dec(m[s]['收盘'])!=dec(n[s]['close'])),None),
 maxCloseDiffCents=int(max(abs(dec(m[s]['收盘'])-dec(n[s]['close']))*100 for s in joint)))
bao=data(root/'baostock-basic.json')
assert bao['status']=='failed' and bao['networkRetries']==0
fund=data(docs/'function-integration/provider-szse-check.json')['routes'][0]
assert fund['id']=='szse-fund' and all(r['status']==200 for r in fund['requests']) and fund['consumer']['status']=='observed'
legacy=data(root/'consumer.json')
for f in ['scripts/exchange-roster.py','scripts/import-official-security-observations.py','scripts/inspect-official-research-inputs.js','src/core/official-security-observations.js','src/core/research-calendar-source.js']:digest(V/f)
for f in ['securities.json','shanghai-observation.json','disclosures.json','BSE-calendar.json']:digest(root/f)
# Native consumer re-runs the intake verifier and compares the archived source hashes.
env={'PYTHONDONTWRITEBYTECODE':'1','PATH':os.environ['PATH']}
native=json.loads(subprocess.check_output(['node',V/'scripts/inspect-official-research-inputs.js',root],env=env))
for node in [native,legacy]:
 assert node['asOf']==node['disclosures']['asOf']
 del node['asOf'],node['disclosures']['asOf']
assert native==legacy and native['researchOnly'] and not native['canTrade'] and not native['canNotify']
# Independently compare the entire SZSE workbook to the candidate roster parser.
r=runpy.run_path(str(V/'scripts/exchange-roster.py'))
raw=root/'sources/szse-xlsx.raw.gz';digest(raw)
wb=gzip.decompress(raw.read_bytes());meta=data(root/'sources/szse-xlsx.meta.json')
assert hashlib.sha256(wb).hexdigest()==meta['sha256']
shares={};ids={x[1]:x for x in r['shenzhen_rows'](wb,float_shares=shares)}
assert len(ids)==native['counts']['szseCurrent']
market=Path(sys.argv[2]).resolve()
parsed=runpy.run_path(str(market/'exchange.py'))['roster'](raw)
assert ids.keys()==parsed.keys()
assert all(ids[k]==[x['板块'],k,x['A股简称'],x['A股上市日期']] for k,x in parsed.items())
assert all(int(parsed[k]['A股流通股本'].replace(',',''))==s for k,s in shares.items())
print(json.dumps(dict(candidate=subprocess.check_output(['git','-C',repo,'rev-parse','HEAD']).decode().strip(),hashes=files,
 sdk={'stock':sdk['code'],'retainedAudit':sdkRetained,'dailySameUpstreamMatches':daily,'minuteComparison':minute},
 baostock={'version':bao['version'],'error':bao['errorCode'],'status':bao['status'],'networkRetries':bao['networkRetries']},
 official={'consumerMatchedExceptTwoReadClocks':True,'datasetHash':native['datasetHash'],'states':native['counts'],'shanghai':native['shanghai']['counts'],'calendar':native['calendar'],'consistentSZSEIdentities':len(ids),'consistentSZSEShareCounts':len(shares),'independentParserSHA':sha(market/'exchange.py'),
 'seatCases':len(native['disclosures']['rows']),'ambiguousSeatCases':sum(bool(x['ambiguousAnonymousSeats']) for x in native['disclosures']['rows']),
 'historicalUniverseComplete':native['completeHistoricalUniverse'],'canTrade':native['canTrade'],'canNotify':native['canNotify'],
 'observations':[{k:q[k] for k in ['symbol','exchange','studyDate','status','historicalEligible']} for q in native['securityChecks']],
 'SZSEMonthArchive':{'requests':len(fund['requests']),'qualifiedRows':fund['qualifiedRows'],'consumer':fund['consumer']}},
 scope='The 11/06 records are retained SDK results only. The two daily wrappers use the same upstream. Matching a minute label does not guarantee matching periods, access, unit or upstream identity. Official samples are limited to personal retrospective verification. No new logins or live observations.'),ensure_ascii=False,indent=2))
