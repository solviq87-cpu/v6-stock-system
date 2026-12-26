"""Replay a sealed news journal, including a real provider amendment. No network responses substituted."""
import datetime as dt
from hashlib import sha256
import json
from pathlib import Path
import shutil
import sys
from urllib.parse import urlsplit
from verify_brief58 import main, local_pair, expect

base_dir=Path(sys.argv[2])
manifest=json.loads((base_dir/'journal-index.json').read_bytes())
entries={k:v for k,v in manifest['files'].items() if k.startswith('news-evidence/')}
assert entries and not manifest['failed']
def prepare(launch):
    def wrapper(root,*args,**kw):
        for key,digest in entries.items():
            src=base_dir/key
            assert src.resolve().parent==(base_dir/'news-evidence').resolve() and not src.is_symlink()
            assert sha256(src.read_bytes()).hexdigest()==digest
            target=root/'data'/key
            target.parent.mkdir(parents=True,exist_ok=True)
            shutil.copyfile(src,target)
        return launch(root,*args,**kw)
    return wrapper

def bj(ms):
    return dt.datetime.fromtimestamp(ms/1000,dt.timezone(dt.timedelta(hours=8))).strftime('%Y-%m-%d %H:%M:%S')

def verify(browser,base,password,root):
    editor,viewer,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    path='/api/research/news-evidence'
    def at(ms):
        r=editor.request.get(base+path+'?limit=50&asOf='+str(ms),headers=dict(origin,Authorization='Bearer '+key))
        assert r.status==200,r.status
        return r.json()['result']
    rows=sorted([json.loads((base_dir/k).read_bytes()) for k in entries if k.endswith('.json')],key=lambda x:x['sequence'])
    last=next(x for x in rows[:-9:-1] if x['evidence']['kind']=='revised')
    before=at(last['recordedAt']-1)
    after=at(last['recordedAt'])
    match=lambda r:r['evidence']['eventId']==last['evidence']['eventId'] and r['evidence']['source']==last['evidence']['source']
    old=next(x for x in before['rows'] if match(x) and x['current'])
    assert old['eventHash']==last['evidence']['supersedes']
    assert not any(r['eventHash']==last['eventHash'] for r in before['rows'])
    new=next(x for x in after['rows'] if match(x) and x['current'])
    assert new['eventHash']==last['eventHash'] and not new['eligibleForResearchSupport']
    assert not any(x['current'] and x['eventHash']==old['eventHash'] for x in after['rows'])
    views=[]
    for role,token in [('edit',key),('view',visitor)]:
        for width in [1440,390]:
            page=browser.new_page(service_workers='block',viewport=dict(width=width,height=930),has_touch=width==390)
            page.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') else r.abort())
            page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
            requests=[]
            page.on('request',lambda r:requests.append(r.method) if urlsplit(r.url).path==path else None)
            page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
            expect(page.locator('#bootStatus')).to_have_count(0,timeout=30000)
            page.locator('[data-go=opp]:visible').first.click()
            card=page.locator('#card-C19')
            expect(card).to_be_visible()
            if role=='view':
                expect(card).to_contain_text('仅编辑身份可见')
                assert not requests
            else:
                with page.expect_response(lambda r:urlsplit(r.url).path==path) as pending:
                    card.get_by_role('button',name='重读政策与新闻证据').click()
                assert pending.value.status==200
                ret=pending.value.json()['result']
                assert ret['total']==len(rows) and not ret['canTrade'] and not ret['canNotify']
                item=card.locator('.list-item').filter(has_text=new['evidence']['title']).filter(has_text='已修订').first
                expect(item).to_be_visible()
                for v in ['未知 · 不作研究支持','来源修订时间未知',bj(new['recordedAt']),bj(new['evidence']['publishedAt']),bj(new['evidence']['receivedAt'])]:
                    expect(item).to_contain_text(v)
                assert set(requests)=={'GET'}
            print(role,width,requests)
            views.append(dict(role=role,width=width,reads=len(requests)))
            page.close()
    assert not events.read_text()
    return dict(views=views,live=False,original=old['eventHash'],revision=new['eventHash'],cutoff=new['recordedAt'],prior=old['recordedAt'],provider=new['evidence']['source'],rows=len(rows),summary=after['summary'],notifications=0,physicalDevice=False)
if __name__=='__main__':main(verify,prepare)
