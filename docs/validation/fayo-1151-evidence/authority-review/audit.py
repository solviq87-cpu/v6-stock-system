from pathlib import Path
from collections import Counter
from subprocess import check_output
import hashlib,json,re,io,csv
BASE='45c6423380898e64d533f9f7177a744337b342b5'
proj=Path('/workspace/project')
ev=Path('evidence')
desk=Path('../desktop')
a=Path('../authority')
def git(*args):return check_output(['git','-C',proj,*args])
def rev(path,base=BASE):return git('show',base+':'+path)
def sha(b):return hashlib.sha256(b).hexdigest()
def reply(d):
 b=json.dumps(d,ensure_ascii=False,separators=(',',':')).encode()
 return (len(b),sha(b))
def receipt(x):return x['bytes'],x['digest']
files={}
def load(p):
 b=p.read_bytes()
 files[str(p)]=sha(b)
 return json.loads(b)
def snap(n,k):return load(desk/n/(k+'.json'))
def ident(q):return (q['id'],q['path'],q['method'])
def stages(n):
 t=snap(n,'owner')
 assert all(l['at']<=r['at']for l,r in zip(t,t[1:]))
 out={r['event']:r for r in t}
 assert len(t)==len(out)
 return out
def allowed(rows):
 assert all(r['http']==200 and not r['denied'] and r['method']=='GET' and r['via']=='basic' and 'no-store' in r['cache'] and r['bytes']>0 and re.fullmatch('[0-9a-f]{64}',r['digest'])for r in rows)
 assert [r['path']for r in rows if r['owner']]==['/api/state']
 return Counter(r['path']for r in rows)
assert git('rev-parse',BASE+'^').decode().strip()=='0d5a68e5c25e27a703bfd4ca8259a9928dc54c24'
assert set(git('diff','--name-only',BASE+'^',BASE).decode().splitlines())=={'V6_BO/public/nova/tianshu.html','V6_BO/public/sw.js','V6_BO/tests/phoenix-paused-owner.test.mjs'}
source={}
for file in ['server.js','public/nova/client.js','public/nova/tianshu-session.mjs','public/nova/muse-p2b-permission-guard.mjs','public/nova/muse-wiring-permissions.mjs','public/nova/tianshu.html','public/sw.js','tests/owner-only-access-http.test.js','tests/phoenix-paused-owner.test.mjs']:
 b=rev('V6_BO/'+file)
 assert b==(Path('base/V6_BO')/file).read_bytes()
 if file not in ['public/nova/tianshu.html','public/sw.js','tests/phoenix-paused-owner.test.mjs']:assert b==rev('V6_BO/'+file,BASE+'^')
 source[file]=sha(b)
build=load(a/'build.log')
assert build['sourceSha']==BASE and build['productionDeployed'] is False
raw=rev('docs/validation/fayo-168-20261217/items.csv')
items=list(csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))))
state,=[r for r in items if r['编号']=='STATE07']
assert state['独立验收对象']=='权限受限 · 全链路异常传播与恢复验证'
assert state['原要求定位']=='8种状态与恢复'
R=Counter((r['编号'],r['独立验收对象'].split()[0],m)for r in items if re.fullmatch(r'RT\d{3}',r['编号'])for m in re.findall(r'\b(GET|POST)\b',r['请求方法']))
assert R==Counter(map(ident,load(a/'routes.json')))
assert len(R)==sum(R.values())==126 and {a for a,b,c in R}=={f'RT{i:03d}'for i in range(1,106)}
s=rev('V6_BO/server.js').decode()
public=set(re.findall(r"p === '(/api/[^']+)'",re.search(r'const isAuth = (.*?);',s,re.S)[1]))
A=Counter(k for k in R if k[1] in public)
P=R-A
assert len(A)==6 and len(P)==120 and len(set(k[0]for k in P))==99
denied=reply(dict(ok=False,locked=True,needPassword=True,reason='revoked',error=re.search(r"if \(why === 'revoked'\) return '([^']+)'",s)[1]))
assert denied[0]==253
otp=reply(dict(ok=False,code='OTP_CHANNEL_UNAVAILABLE',error=re.search(r"code: 'OTP_CHANNEL_UNAVAILABLE',\s+error: '([^']+)'",s)[1]))
assert otp[0]==155 and otp[1].startswith('8c334e12')
h='auth0d5a'
hh=stages(h)
assert list(hh)==['recovery','allowed','devices-menu','revoked','denied','retiredUI','restart','restored','still-denied','complete']
assert hh['revoked']['count']==1 and hh['revoked']['http']==200
assert hh['retiredUI']['noSession'] and hh['retiredUI']['noWorkspace'] and [403,'/api/state']in hh['retiredUI']['status']
assert not any(hh['complete'][k]for k in ['live','physical','external'])
read=allowed(snap(h,'allowed'))
assert len(read)==15 and read==allowed(snap(h,'restored'))
m={}
for phase in ['denied','restart','still-denied']:
 x=snap(h,phase)
 assert x['at']<=hh[phase]['at'] and not hh[phase]['misses']
 assert Counter(map(ident,x['protected']))==P and Counter(map(ident,x['bootstrap']))==A
 m[phase]={ident(r):r for r in x['protected']}
 for r in m[phase].values():
  assert (r['http'],r['denied'],r['owner'],r['cache'],r['via'])==(403,True,False,'no-store','basic')
  assert receipt(r)==denied
payloads=[]
for k in sorted(P):
 trace=[dict(stage=phase,state='permission-denied' if m[phase][k]['http']==403 else 'unexpected')for phase in m]
 payloads.append(dict(injectedState='permission-denied',role='unknown',route=k[1],method=k[2],denied=m['denied'][k]['denied'],leakedFields=[] if all(receipt(m[v][k])==denied for v in m)else ['unknown'],trace=trace))
guard=json.loads(check_output(['node','contract.mjs'],input=json.dumps(payloads).encode()))
pre=snap('active4-fixed','bootstrap')
assert Counter(map(ident,pre))==A and all(not(r['accessGranted'] or r['owner'] or r['ok']) and r['via']=='basic' and r['http']==200 for r in pre)
q,=[r for r in pre if r['channelUnavailable']]
assert q['id']=='RT030' and receipt(q)==otp
old,=[r for r in snap('active3-fixed','bootstrap')if r['id']=='RT030']
assert receipt(old)==otp and old['accessGranted']
negative=stages('pause2-0d5a')
assert negative['ready']['paused'] and negative['retired']['privateRows']==2 and negative['retired']['oldSession'] and negative['retired']['visibleLogin']==0 and 'stopped' in negative
active=stages('active2-0d5a')
assert not active['ready']['paused'] and active['retired']['privateRows']==0 and not active['retired']['oldSession'] and active['retired']['visibleLogin']==1 and active['complete']['restored']==8
urls={'/api/state','/api/quant-picks?board=all&max=50','/api/strategy/dashboard','/api/risk-workbench','/api/paper/ledger','/api/research/agent-status','/api/learn-status','/api/lock/devices'}
widths={}
for n,w in [('pause3-fixed',1440),('active4-fixed',390)]:
 events=stages(n)
 assert list(events)==['devices-menu','ready','held','late','retired','complete'] and events['ready']['width']==w and events['ready']['paused'] is True
 assert events['held']['count']==8 and events['late']['trigger']==403 and events['late']['keys']==1
 held=snap(n,'held')
 assert Counter(r['id']for r in held)==Counter(urls)
 assert all(r['status']==200 and r['bytes']>0 and re.fullmatch('[0-9a-f]{64}',r['digest'])for r in held)
 late=snap(n,'late')
 assert late['trigger']==403 and late['denied']==1 and late['shown']==[]
 assert Counter(late['completed'])==Counter(urls) and Counter(map(tuple,late['errors']))==Counter((u,'AbortError')for u in urls)
 watch=snap(n,'watched')
 assert watch and all(x==['/api/lock/status',200]for x in watch)
 r=events['retired']
 assert not r['oldSession'] and r['privateRows']==0 and r['visibleLogin']==1 and r['elapsed']<negative['retired']['elapsed']
 done=events['complete']
 assert done['noNetwork'] and not done['external'] and not done['realDevice'] and done['restored']==8
 assert allowed(snap(n,'recovered'))==Counter(urls)
 widths[w]=dict(paused=True,elapsedMs=r['elapsed'],remainingSession=False,privateRows=r['privateRows'],login=r['visibleLogin'],statusReads=len(watch),abortedAfter403=len(late['errors']),lateDelivered=len(late['shown']),readsAfterNewOwnerGrant=8)
taps={}
for p,n in [(Path('private/boundary.tap'),11),(Path('private/owner-only.tap'),10),(a/'session.tap',40)]:
 t=p.read_text();assert f'# pass {n}\n' in t and '# fail 0\n' in t and '# skipped 0\n' in t
 taps[p.name]=n
 files[str(p)]=sha(p.read_bytes())
for name in ['transition.py','flows.py','auth.py','run.py']:
 files[str(a/name)]=sha((a/name).read_bytes())
result=dict(id='STATE07',criterion=state['独立验收对象'],base=BASE,originalInventorySha256=sha(raw),bundle=build['bundleHash'],routeIds=105,methodPairs=len(R),protectedIds=99,protectedMethods=len(P),protectedByMethod=dict(Counter(k[2]for k in P)),oldCredentialDenied={p:len(v)for p,v in m.items()},serverBodyBytesAndSHA256=denied,authenticatedReadsBeforeAndAfter=len(read),bootstrapNoGrant=[r['id']for r in pre],bootstrapErrorBytesAndSHA256=otp,previousPaused1440={'elapsedMs':negative['retired']['elapsed'],'oldSession':True,'privateRows':2},previousRunning390Ms=active['retired']['elapsed'],fixedViewports=widths,contract=guard,tests=taps)
ev.joinpath('receipts.json').write_text(json.dumps(dict(source=source,receipts=files),indent=2)+'\n')
ev.joinpath('summary.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(result,ensure_ascii=False))
