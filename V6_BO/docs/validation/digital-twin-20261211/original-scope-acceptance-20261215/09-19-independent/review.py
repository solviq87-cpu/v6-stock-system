"""Static source identity and independent arithmetic only. Does not invoke business code."""
from pathlib import Path
import sys,subprocess as sp,hashlib,json,base64,collections,datetime
from decimal import Decimal as D
P=Path('/workspace/private-prod-evidence')
R=Path('/workspace/recovery-evidence/dat-breadth-review')
M=Path('/workspace/next-market')
H='c93c4788a05bf059f9c60af35d00c048c36a2e48'
base='f6901a96fb20adf4d65be009bf50aca72a39d702'
dir='V6_BO/docs/validation/digital-twin-20261211/next-original-market-20261215/'
read=lambda f:json.loads(Path(f).read_bytes())
sha=lambda b:hashlib.sha256(b).hexdigest()
git=lambda f,h=H:sp.check_output(['git','show',h+':'+f],cwd=M)
s=json.loads(git(dir+'result.json'))
review={}
for r in read(R/'breadth-source-manifest.json')['files']:
 f=str(Path(r['path']).relative_to('/workspace/rerun-consumers'));b=git(f,base)
 assert sha(b)==r['sha256'] and len(b)==r['bytes'] and git(f)==b
review['manifestSourceFilesChecked']=len(read(R/'breadth-source-manifest.json')['files'])
review['files']={f:sha(git(f)) for f in [dir+'result.json',dir+'run.cjs','V6_BO/src/core/decision-model.mjs','V6_BO/server.js','V6_BO/src/research/shortline-v6-data.js']}
for f in ['V6_BO/src/core/decision-model.mjs','V6_BO/server.js','V6_BO/src/research/shortline-v6-data.js']:
 assert git(f,base)==git(f)
review['privateArtifacts']={}
for name in ['dabanke-20261207','market-recovery-public','market-recovery-public-postclose','close-review-2026-12-15']:
 t=read(next(P.glob(name+'?transport.json')));t=t.get('structuredContent',t)
 b=(P/(name+'.json')).read_bytes()
 assert t['ok'] and not t['more'] and len(b)==t['size']==t['bytes'] and t['offset']==0
 assert t['encoding']=='base64' and base64.b64decode(t['content'])==b and sha(b)==t['sha256']
 review['privateArtifacts'][name]=sha(b)
for r in s['inputs']:
 b=(P/r['file']).read_bytes()
 assert len(b)==r['bytes'] and sha(b)==r['sha256']
review['marketInputChecks']=len(s['inputs'])
d=read(P/'dabanke-20261207.json');a=d['index'];u=a['distribution']
g=read(P/'market-recovery-public.json')['state']
w=g['closeWatch'];assert w==read(P/'market-recovery-public-postclose.json')['state']['closeWatch']
assert w['day']=='2026-12-14'
f=read(R/'breadth-observed-records.json')
assert f['owningArchive']['record']==u
for i in f['publicCoverage']:assert i['record']==g['coverage'][int(i['originalPointer'].split('/')[-1])]
x=next(i for i in g['coverage']if i['day']=='2026-12-07' and i['kind']=='market-distribution')
assert x['knownAt']>u['knownAt'] and dict(x,knownAt=u['knownAt'])==u
assert u['quoteAt']<=u['knownAt']==a['knownAt']<=d['knownAt']<s['asOf']
b=u['buckets'];assert len(b)==11 and sum(b.values())==u['observed']
assert sum(b[k]for k in b if k.startswith('up_'))+b['over_7']+b['limit_up']==u['adv']==1556
assert sum(b[k]for k in b if k.startswith('down_'))+b['below_7']+b['limit_down']==u['dec']==3887
assert b['limit_up']==u['upLimit']==53 and b['limit_down']==u['downLimit']==49 and b['flat']==u['flat']==135
l=next(i for i in g['coverage']if i['day']=='2026-12-10'and i['kind']=='breadth')
assert l['observed']==l['total']==l['adv']+l['dec']+l['flat']==5222
assert l['quoteAt']<=l['knownAt']<s['asOf']
review['09.cdef']={'07':[u[k] for k in ['adv','dec','flat','observed','total','upLimit','downLimit']],'10':[l[k]for k in ['adv','dec','flat','observed','total']]}
net=[D(str(i['mainInflow']))*100 for i in w['items']];assert all(i==int(i)for i in net)
assert all(r['flowSource']=='新浪主力净流入（超大单口径）' and r['flowKnownAt']<=w['knownAt'] for r in w['items'])
assert len({r['code']for r in w['items']})==len(net)==50
assert sum(net)==s['flow']['netCents'] and sum(i for i in net if i>0)==s['flow']['positiveCents'] and sum(i<0 for i in net)==s['flow']['negative']==3
daily=[i for i in d['disclosures']['rows'] if not i['span']['multi']]
pairs={(r['code'],*(round(D(str(r[k]))*100) for k in ['buy','sell','net'])) for r in daily}
assert len(daily)==59 and len(pairs)==len({r[0] for r in pairs})==57
assert sum(n for _,_,_,n in pairs)==s['disclosure']['reportedNetCents'] and sum(n>0 for _,_,_,n in pairs)==30
assert sum(buy-sell!=n for _,buy,sell,n in pairs)==40 and all((buy-sell)*n>0 for _,buy,sell,n in pairs)
review['09.h']={'netUnderProjectCentsConvention':int(sum(net)),'positive':sum(i>0 for i in net),'nonUniqueDailyDisclosures':len(daily)-len(pairs)}
t={i['date']:i['metrics']['theme']['value']for i in g['history'] if 'theme'in i['metrics'] and i['date']>='2026-12-01'}
comp=[t[i['date']]!=t[i['previousDay']]for i in g['history'] if i['date'] in t and i['previousDay'] in t]
assert len(t)==8 and len(comp)==6 and sum(comp)==5
assert s['themes']['briefs']==[r for r in d['pocket']['briefs'] if r['key']in ('rotation','hotwords')]
review['09.i']=[len(t),len(comp),sum(comp)]
eco=next(i for i in a['ecology']if i['label']=='当日封板')
assert eco['success']==51 and eco['total']==79
assert (u['adv']+4)*100 < 35*u['total'] and s['weather']['status']=='red'
assert [i['change']for i in a['market']['indices']]==[-.5,-.95,-2.25,-2.54,-4.02]
assert a['market']['amount']==1590000000000 and a['market']['comparisons'][0][1]==-22.3
review['09.ks']={'upperAdvPct':(u['adv']+4)*100/u['total'],'downPct':u['dec']*100/u['observed'],'sealedExcludedST':[51,79]}
m=read(P/'original-factor/sealed.raw')['data']
q=read(P/'close-review-2026-12-15.json')
assert q['sealed']['complete'] and q['broken']['complete'] and q['poolPair']['compatible']
new={r['c']:r['lbc']for r in m['pool']};broken={r['symbol']for r in q['broken']['records']}
assert len(new)==m['tc']==40 and new=={r['symbol']:r['consecutiveLimits'] for r in q['sealed']['records']} and new.keys().isdisjoint(broken)
groups=collections.defaultdict(list)
for r in w['items']:groups[r['sector']].append(r)
assert max(i['level']for i in w['items'])==6 and max(new.values())==3
assert len(groups['电力'])==8 and sum(r['hybk']=='电力'for r in m['pool'])==2
assert q['promotion']['stages']==s['stages']
results=[]
for sector,items in groups.items():
 if len(items)<2:continue
 byLevel=sorted(items,key=lambda r:(-r['level'],-r['amount']))
 lead=byLevel[0]
 if lead['level']<2:continue
 assert len({(r['level'],r['amount']) for r in items})==len(items)
 top=next(r for r in sorted(items,key=lambda r:(-r['level'],r['firstSeal'])))
 rem=byLevel[1:]
 if rem and rem[0]['level']>=2: rem=rem[1:]
 if rem:rem.remove(max(rem,key=lambda r:r['amount']))
 promoted=lambda x:new.get(x['code'])==x['level']+1
 old=next(r for r in s['leaders']['priorLeaderGroups']if r['industry']==sector)
 assert promoted(top)==old['leaderPromoted'] and old['assists']==len(items)-1 and sum(promoted(r)for r in items if r!=top)==old['assistsPromoted']
 results.append([sector,top==lead,promoted(lead),lead['code']in broken,len(rem),sum(promoted(r)for r in rem)])
review['19.a']={'columns':['closeWatch label','leader same','server leader promoted','server leader broken (later file)','follow','follow promoted'],'groups':results}
print(json.dumps(review,ensure_ascii=False,indent=2))
