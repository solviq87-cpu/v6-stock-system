"""EV09. Run from repository root in isolated loopback with Node 22.
Only temporary, synthetic, nonempty models and original read-only HTTP calls.
Do not modify installed history, infer returns or approve production use.
"""
from pair import *

seed="""
const rows=[];
for(let t=Date.UTC(2026,6,1);rows.length<55;t+=86400000){
 const d=new Date(t);
 if([0,6].includes(d.getUTCDay()))continue;
 const previous=rows.at(-1)?.close??10;
 const close=rows.length%4===3?11:10;
 rows.push({date:d.toISOString().slice(0,10),open:10,close,low:9.8,high:close,
    volume:500000,amount:5000000,turnover:1,complete:true,pct:(close/previous-1)*100});
}
const codes=Array.from({length:24},(_,n)=>String(600001+n));
const la=require('./learnall'),zp=require('./ztpre');
la.ingestAll(Object.fromEntries(codes.map(code=>[code,{rows,limitPct:10,name:'isolated'}])));
zp.ingestAll(Object.fromEntries(codes.map(code=>[code,rows])));
const a=la.load(),b=zp.load();
if(!a.rules.up3?.single?.length||!b.rules?.length)throw Error('nonempty rule controls required');
"""
endpoints={'learnall':'/api/learnall-status','ztpre':'/api/ztpre'}


def read(page,name):
    token=page.evaluate("localStorage.getItem('qd_device')")
    r=page.request.get(base+endpoints[name],headers={'Origin':base,'Authorization':'Bearer '+token},max_redirects=0)
    j=r.json()
    rules=j.get('rules') if name=='ztpre' else (j.get('rulesUp3') or {}).get('single')
    return dict(status=r.status,ok=j.get('ok'),n=j.get('n'),rules=bool(rules),
                rates=any(j.get(k) is not None for k in ('baseZt','rateZt','rate')))


def install(file,content):
    stage=file.with_suffix('.test-stage')
    with stage.open('xb') as out:
        os.fchmod(out.fileno(),0o600)
        out.write(content)
    stage.replace(file)


def change(original,name,kind):
    if kind=='withdrawn':original['withdrawn']=True
    elif kind=='impossible-date':
        original['days']['2097-01-01']=original['days'].pop(next(iter(original['days'])))
    elif kind=='broken-single':
        key=next(k for k,v in original['stat'].items() if k.startswith('S:') and v[0]>max(v[1:])+2)
        original['stat'][key][0]-=1
    elif kind=='impossible-rule':
        rule=original['rules'][0] if name=='ztpre' else original['rules']['up3']['single'][0]
        rule.update(n=original['n']+1,rate=200)
        if name=='learnall':original['rules']['up3']['base']=2
    else:raise ValueError(kind)
    return json.dumps(original,ensure_ascii=False,separators=(',',':')).encode()


with pair() as (pc,phone,w,restart,retired):
    for page in (pc,phone):page.goto(base+'/manifest.json')
    subprocess.run(['node','-e',seed],cwd=w,check=True,stdout=subprocess.PIPE,
                   stderr=subprocess.PIPE,env=dict(HOME=str(w),PATH=os.environ['PATH'],TZ='Asia/Shanghai'))
    models={name:(w/(name+'.json')).read_bytes() for name in endpoints}
    restart()
    accepted={name:read(phone,name) for name in endpoints}
    affected=[]
    for name,content in models.items():
        expected=accepted[name]
        assert expected==dict(status=200,ok=True,n=json.loads(content)['n'],rules=True,rates=True)
        for tag in ('withdrawn','impossible-date','broken-single','impossible-rule'):
            bad=change(json.loads(content),name,tag)
            file=w/(name+'.json')
            install(file,bad)
            observed=read(pc,name)
            if observed['ok'] is True or observed['n'] is not None or observed['rules'] or observed['rates']:
                affected.append((tag,name))
            assert file.read_bytes()==bad
            install(file,content)
            assert read(phone,name)==expected and file.read_bytes()==content
    restart()
    for name,content in models.items():
        assert read(pc,name)==accepted[name] and (w/(name+'.json')).read_bytes()==content
    print('controls',len(models),'contradictions',8,'affected',affected,flush=True)
assert not affected
