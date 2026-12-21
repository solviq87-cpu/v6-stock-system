"""One read-only pass over the frozen browser matrix. No cross-run fills."""
from verify_pages85 import prepare,wait_for_scan,main,local_pair,expect
import hashlib,json,re,subprocess
from pathlib import Path
from collections import Counter

def build_identity():
    cwd=Path(__file__).resolve().parents[1]
    def git(*args):
        return subprocess.check_output(['git',*args],cwd=cwd,text=True).strip()
    sha=git('rev-parse','HEAD')
    paths=git('diff','--relative','--name-only','HEAD','--','.').splitlines()
    paths+=git('ls-files','--others','--exclude-standard','--','.').splitlines()
    if not paths:return dict(version=sha)
    assert all((cwd/name).is_file() for name in paths)
    return dict(baseVersion=sha,changes={name:hashlib.sha256((cwd/name).read_bytes()).hexdigest() for name in sorted(paths)})

def verify(browser,base,password,root):
    build=build_identity()
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    meta=wait_for_scan(editor,base,token)['closeScan']
    reference=json.loads((Path(__file__).resolve().parents[2]/'docs/validation/fayo-1149-candidate-cards.json').read_text())
    keys={(c,p,f) for c,p,f,_ in reference['fields']}
    assert len(keys)==297 and len(reference['routes'])==68
    code='600884'
    errors=[]
    editor.on('pageerror',lambda e:errors.append(e.name))
    editor.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    editor.goto(base+'/nova/index.html?symbol='+code+'#/settings/diagnostics',wait_until='domcontentloaded')
    editor.get_by_text('核验 40 张卡片',exact=True).click()
    editor.wait_for_function("document.querySelectorAll('[data-card-audit]').length===40",timeout=240000)
    cards=editor.locator('[data-card-audit]').evaluate_all('els=>els.map(el=>[...el.children].map(c=>c.textContent))')
    assert [row[0][:3] for row in cards]==[f'C{i:02}' for i in range(1,41)]
    routes={}
    fields={}
    reasons={}
    for row in cards:
        card=row[0][:3]
        for line in row[1:]:
            parts=line.split(' · ')
            if not parts[0].startswith('/api/') or len(parts)<2:continue
            path,value=parts[:2]
            key=(card,path,value)
            if key in keys:
                assert key not in fields and len(parts)>=3
                fields[key]=parts[2]
            elif path in reference['routes'] and (value.startswith(('已读取','业务条件','回包未通过','HTTP ','请求失败','缺少可验证'))):
                assert routes.setdefault(path,value)==value
                reasons[path]=line[len(path)+3:]
        total=re.search('字段符合 (\\d+)/(\\d+)',row[0])
        states=[v for k,v in fields.items() if k[0]==card]
        if total:assert [int(x) for x in total.groups()]==[states.count('ok'),len(states)]
    print('routes',len(routes),set(reference['routes'])-set(routes),'fields',len(fields),list(keys-set(fields))[:4],Counter(fields.values()),errors,flush=True)
    assert set(routes)==set(reference['routes']) and set(fields)==keys and not events.read_text() and not errors
    for width in [1440,390]:
        editor.set_viewport_size(dict(width=width,height=900))
        editor.wait_for_function('document.documentElement.scrollWidth <= innerWidth')
    current=editor.request.get(base+'/api/state',headers={'Origin':base,'Authorization':'Bearer '+token}).json()
    assert current['closeScan']['snapshotId']==meta['snapshotId']
    assert build==build_identity()
    return dict(scope='isolated-original-browser-archive',code=code,day=meta['day'],snapshot=meta['snapshotId'],
                **build,cards=len(cards),pushCalls=0,
                totals=dict(read=list(routes.values()).count('已读取'),exactFields=list(fields.values()).count('ok')),
                routes=routes,fields=[[*k,v] for k,v in fields.items()])

if __name__=='__main__':main(verify,prepare)
