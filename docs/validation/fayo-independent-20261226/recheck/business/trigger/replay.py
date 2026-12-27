"""EV05. Offline reconstruction on the candidate, the original historical commit and read-only supplier files."""
from pathlib import Path
import subprocess,sys,json,hashlib,re,tempfile,datetime as dt,decimal,os
from openpyxl import load_workbook
assert __debug__
D=Path(__file__).resolve().parent
root,raw,venue=map(lambda n:Path(n).resolve(),sys.argv[1:4])
def git(*args):return subprocess.check_output(['git','-C',str(root),*args])
def H(b):return hashlib.sha256(b).hexdigest()
def load(p):return json.loads(p.read_bytes())
def stamp(ms):return dt.datetime.fromtimestamp(ms/1000,dt.timezone(dt.timedelta(hours=8))).isoformat(timespec='milliseconds')
def seconds(ms):return stamp(ms)[11:19]
Num=decimal.Decimal
base=git('rev-parse','HEAD').decode().strip()
assert base=='649386b78cd12f41f0698da6368d01a2973d6f23'
hist='4baad166ee0d8c879e1f4cfce30fc55188e2fc0d'
scope='Late public price checks and historical rule reconstruction. Two public signal IDs are separate. Only the first has trigger inputs. No private data, trading, notification, historical mutation, signing or future performance claim.'
out=dict(sha=base,original=hist,scope=scope)
docs=root/'docs/validation/fayo-1151-browser';old=docs/'review-4d7a387a';new=docs/'review-79330c88'
ev=old/'ev05';inputs=[ev/'checks.json',ev/'dom.json',ev/'pinned-dom.json',new/'quotes/checks.json',old/'sector/sector.json',new/'relay/relay.json']
out['sources']={str(p.relative_to(root)):H(p.read_bytes()) for p in inputs}
check,dom,pinned,radio,sector,relay=map(load,inputs)
target=check['verifiedUI'][0]; q=radio['matchedSignals'][0]; prior=target['below']
assert check['day']==radio['day']==sector['day']==relay['day']=='2026-12-25'
assert q['code']==target['code']=='002235' and q['source']==target['source']=='tencent'
first,paired=target['triggerSignal'],target['pairedRecord']
assert first==q['signalId'] and first.startswith('a0e0de0f') and paired.startswith('2764d715') and len(first)==len(paired)==64
assert all(q[k]==target[k] for k in ['quoteAt','receivedAt','price','pct']) and q['at']==target['triggerAt'] and q['strategyVersion']==target['version']
assert set(x['width']for x in pinned['paths'])=={390,1440}
for b in [dom,pinned]:
 assert b['涨停']['signal']==first and b['zt']['signal']==paired and b['涨停']['http']==b['zt']['http']==200
 assert all(x['signal']==first for x in b['paths'])
assert all(dom[k]['bodyHash']==pinned[k]['bodyHash'] for k in ('涨停','zt'))
assert all(x['riskVisible']for x in pinned['paths']) and not any(x['riskVisible']for x in dom['paths'])
assert q['earlierQuoteAt']!=prior['quoteAt']
events=['quoteAt','receivedAt','at','journalAt','radarAt','radarReadAt']
assert [q[k] for k in events]==sorted(q[k]for k in events)
out['links']=dict(triggerSignal=first,pairedRecord=paired,pairedRecordTriggerInputs=None,bodyDigests={k:dom[k]['bodyHash']for k in ('涨停','zt')},
 radarID=q['radarId'],radarRevision=q['radarRevision'],strategyVersion=target['version'],
 originalClock={k:stamp(q[k])for k in events},quoteToClockMs={k:q[k]-q['quoteAt'] for k in events},
 receiptToTriggerMs=q['at']-q['receivedAt'],priorClock=stamp(prior['quoteAt']),priorReceived=stamp(prior['receivedAt']),
 separateQuoteInRadarComparison=stamp(q['earlierQuoteAt']),redVisible=0,pinnedVisible=2)
ident={'trigger':first,'paired':paired,'triggerBody':dom['涨停']['bodyHash'],'pairedBody':dom['zt']['bodyHash'],'priorPublication':prior['pub']['sha256'],
       **{k:q[k]for k in ('radarId','radarSha','triggerArchiveHash','stateReadDigest','snapshotVersion')}}
# Limit the absence statement to tracked, checked-out validation artifacts. Compare both references and actual byte hashes.
matched={};mentions={};n=0
for name in git('ls-files','-z','docs/validation','V6_BO/docs/validation').decode().strip('\0').split('\0'):
 p=root/name
 if not p.is_file() or p.is_symlink():continue
 b=p.read_bytes();digest=H(b);n+=1
 for label,key in ident.items():
  if digest==key:matched.setdefault(label,[]).append(name)
  if key.encode() in b:mentions.setdefault(label,[]).append(name)
out['search']=dict(files=n,mentions=mentions,matchingBodyHashes=matched,coverage='Tracked files in the two validation directories, file bytes only. No assumptions about archives outside these locations.')
# Tencent detail pages have a code and time of day. Prove daily context independently against dated cumulative minute values.
log=load(raw/'io.json');assert len(log)==6
out['lateAcquisition']=log
blocks={};minute=None
for r in log:
 assert r['status']==200 and r['transportSHA']==H((root/'V6_BO/src/core/research-curl-bytes.js').read_bytes())
 assert r['at']>q['radarReadAt'] and r['receivedAt']>=r['at']
 if r['url']=='https://web.ifzq.gtimg.cn/appstock/app/minute/query?code=sz002235':
  b=(raw/'minute.bin').read_bytes();minute=json.loads(b)
 else:
  z=re.fullmatch(r'https://stock[.]gtimg[.]cn/data/index[.]php[?]appn=detail&action=data&c=sz002235&p=(0|14|30|31|33)',r['url']);assert z
  page=int(z[1]);b=(raw/(str(page)+'.bin')).read_bytes()
  line=re.fullmatch(r'\s*v_detail_data_sz002235=\[(\d+),"([^"]+)"\];?\s*',b.decode('ascii'));assert line and int(line[1])==page
  rows=[x.split('/')for x in line[2].split('|')];assert len(rows)==70 and all(len(x)==7 for x in rows)
  assert [int(x[0])for x in rows]==list(range(page*70,(page+1)*70))
  blocks[page]=rows
 assert len(b)==r['bytes'] and H(b)==r['sha256']
assert all(y['at']-x['receivedAt']>=14500 for x,y in zip(log,log[1:]))
assert set(blocks)=={0,14,30,31,33}
data=minute['data']['sz002235'];qt=data['qt']['sz002235'];assert data['data']['date']=='20261225' and qt[2]=='002235' and qt[30].startswith('20261225')
m={t:(Num(p),int(v),Num(c))for t,p,v,c in [a.split()for a in data['data']['data']]}
rows=[r for page in sorted(blocks)for r in blocks[page]]
assert [r[1]for r in rows]==sorted(r[1]for r in rows)
def minute_case(item,name):
 clock=seconds(item['quoteAt']);t=clock[:5].replace(':','')
 stamps=[r for r in rows if r[1]==clock];assert len(stamps)==1
 hit=stamps[0];allminute=[r for r in rows if r[1][:5]==clock[:5]]
 ix=rows.index(allminute[0]);jx=rows.index(allminute[-1]);window=rows[ix-1:jx+2]
 assert window[0][1][:5]<clock[:5]<window[-1][1][:5] and all(int(y[0])==int(x[0])+1 for x,y in zip(window,window[1:]))
 before=m[t];end=m[str(int(t)+1)];vol=sum(int(a[4])for a in allminute);cash=sum(Num(a[5])for a in allminute)
 dv=vol-(end[1]-before[1]);dc=cash-(end[2]-before[2]);assert not dv and abs(dc)<1 and Num(allminute[-1][2])==end[0]
 assert Num(hit[2])==Num(str(item['price'])) and int(hit[4])>0
 pct=((Num(hit[2])/Num(qt[4])-1)*100).quantize(Num('0.01'),rounding=decimal.ROUND_HALF_UP)
 assert pct==Num(str(item['pct']))
 return dict(role=name,clock=clock,seq=int(hit[0]),page=int(hit[0])//70,storedPrice=item['price'],storedPct=item['pct'],priceMatched=True,pctMatched=True,
  minuteRows=len(allminute),boundarySequencesContiguous=True,volumeDifferenceLots=dv,amountDifferenceCNY=float(dc),minuteLastPriceMatched=True)
out['priceChecks']=[minute_case(target,'trigger'),minute_case(prior,'earlier-publication')]
# Exchange evidence is used only for the day's opening, previous close and limits.
book=load_workbook(venue,read_only=True);sheet=book.worksheets[0];sheet.reset_dimensions()
row=next(sheet.iter_rows(min_row=757,max_row=757,values_only=True));book.close()
assert row[:2]==('2026-12-25','002235') and Num(row[3])==Num(qt[4]) and Num(row[4])==Num(qt[5]) and Num(row[7])==Num(qt[3])
assert all(Num(row[6])<=Num(str(x['price']))<=Num(row[5]) for x in [target,prior])
meta=load(Path(str(venue)+'.meta'));assert meta['status']==200 and meta['sha256']==H(venue.read_bytes()) and meta['url'].startswith('https://www.szse.cn/api/report/')
out['venue']=dict(file=venue.name,url=meta['url'],startedAt=meta['startAt'],knownAt=meta['knownAt'],sha256=H(venue.read_bytes()),row=757,previousCloseOpeningCloseMatch=True,insideDailyRange=True)
# Both archived end-of-day references share the same original source. They do not certify the intraday sector roster.
members=[r[1] for r in sector['rows']if r[0]=='sealed' and r[3]=='造纸']
assert sorted(members)==sorted(r['code'] for r in relay['items']if r['kind']=='sealed' and r['industry']=='造纸')==['002012','002235']
assert sector['pairKnownAt']>q['at'] and relay['knownAt']>q['at']
out['sector']=dict(archivedCount=target['inputs']['sectorCount'],sameIndustryAfterClose=members,
 afterCloseOnly=True,independentlyFrozenIntradayMembers=None,mainPct=target['inputs']['mainPct'])
# Execute only the audited stateless historical price, condition and reference functions. No server is started.
analysis=git('show',hist+':V6_BO/analysis.js');server=git('show',hist+':V6_BO/server.js')
lines=server.decode().splitlines()
assert 'sectorCount:secZT,mainPct' in lines[8052] and '0.25' in lines[8035] and 'STOP_REF_PCT = -3' in lines[13257]
chunk='\n'.join(lines[1414:1417]+lines[13257:13263]);gate=lines[8041].strip()
cond=','.join([lines[8050].split('conditionEvidence:[')[1].strip().rstrip(','),lines[8051].strip().rstrip('],')])
assert 'fundsSupport' in gate and 'sector-or-flow' in cond and 'limit-price' in cond
with tempfile.TemporaryDirectory() as td:
 tmp=Path(td);(tmp/'analysis.js').write_bytes(analysis)
 opening=root/'V6_BO/src/research/auction-display.js'
 code="""'use strict';const fs=require('node:fs'),A=require('./analysis.js');
 const {openingPrint}=require(process.argv[2]);
 const {x,prior,data0,minute,knownAt}=JSON.parse(fs.readFileSync(0,'utf8'));
 const op=openingPrint(x.code,'2026-12-25',data0,minute,knownAt);
 if(!op)throw new Error('opening cross-check');
 """+chunk+"""
 function evaluate(price,pct,secZT,mainPct){
  const s={price,pct,code:x.code,name:op.name},now=x.triggerAt;
  """+gate+"""
  const conditions=["""+cond+"""];
  return {nearLimit:A.isNearLimitUp(s.code,s.name,s.pct,0.25),conditions,reference:stopRefOf(s)};
 }
 const sample=evaluate(x.price,x.pct,x.inputs.sectorCount,x.inputs.mainPct);
 const compare=(price,pct,n,f)=>{const z=evaluate(price,pct,n,f);return z.nearLimit&&z.conditions.every(c=>c.value>=c.threshold)};
 console.log(JSON.stringify({openingAgrees:true,sample,
  passes:compare(x.price,x.pct,x.inputs.sectorCount,x.inputs.mainPct),
  beforePriceWithSameCount:compare(prior.price,prior.pct,x.inputs.sectorCount,x.inputs.mainPct),
  noSupport:compare(x.price,x.pct,1,null),fundsAtThree:compare(x.price,x.pct,1,3),
  previousPoint:compare(x.price,9.74,2,null),boundary:compare(x.price,9.75,2,null)}));
 """
 (tmp/'check.cjs').write_text(code)
 payload=dict(x=target,prior=prior,data0=(raw/'0.bin').read_text(),minute=minute,knownAt=max(r['receivedAt'] for r in log))
 result=json.loads(subprocess.check_output(['node','--require',str(D.parent/'head-522f/offline.cjs'),'check.cjs',str(opening)],cwd=tmp,input=json.dumps(payload).encode()))
assert result['openingAgrees'] and result['sample']['nearLimit'] and result['passes'] and result['fundsAtThree'] and result['boundary']
assert not any(result[k]for k in ('beforePriceWithSameCount','noSupport','previousPoint'))
assert result['sample']['reference']==target['risk']['stopLoss'] and result['sample']['conditions']==target['conditions']
assert target['risk']['text'] in lines[8054] and target['risk']['invalidWhen'] in lines[8055]
out['recalculation']=dict(historicalAnalysisSHA=H(analysis),historicalServerSHA=H(server),openingReaderSHA=H(opening.read_bytes()),riskBaseTextMatches=True,invalidationTextMatches=True,**result)
out['remaining']=dict(initialStatus=target['originalStatus'],missing=target['missing'],priorIsPairedRecord=False,
 laterDataCannotRecoverOriginalBody=True,originalIntradayBoardSourceUnverified=True,originalNewsUnverified=True,formalDelta=0)
print(json.dumps(out,ensure_ascii=False,indent=2))
