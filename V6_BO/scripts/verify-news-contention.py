"""SYS16 / STATE06 / STATE08: controlled writer lock in a disposable archive only."""
import hashlib,json,shutil,sys
from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
from verify_brief58 import main,local_pair,expect


def prepare(original):
    def launch(root,*args,**kw):
        shutil.copytree(Path(sys.argv[2]),root/'data/news-evidence')
        return original(root,*args,**kw)
    return launch


def check(browser,base,password,root):
    editor,viewer,key,visitor,origin,headers=local_pair(browser,base,password)
    archive=root/'data/news-evidence'
    assert not archive.samefile(sys.argv[2])
    def digest():
        return hashlib.sha256(b''.join(p.read_bytes() for p in sorted(archive.glob('*.json')))).hexdigest()
    before=digest()
    events=root/'wash-events'
    events.write_text('')
    rows=[json.loads(p.read_bytes()) for p in archive.glob('*.json')]
    code='000560'
    selected=[r for r in rows if code in r['evidence']['securities']]
    assert len(selected)==1
    row=selected[0]
    cutoff=row['recordedAt']
    title=row['evidence']['title']
    stamp=datetime.fromtimestamp(cutoff/1000,ZoneInfo('Asia/Shanghai')).replace(tzinfo=None).isoformat(timespec='milliseconds')
    result=[]
    for width in (1440,390):
        page=browser.new_page(viewport=dict(width=width,height=950),has_touch=width==390,service_workers='block')
        page.set_default_timeout(12000)
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/lab/evidence',wait_until='domcontentloaded')
        panel=page.locator('section').filter(has=page.get_by_role('heading',name='原文证据室',exact=True)).last
        panel.get_by_label('证券代码（留空查看全部）',exact=True).fill(code)
        panel.locator('input[type=datetime-local]').first.fill(stamp)
        def read(status):
            with page.expect_response(lambda r:r.url.startswith(base+'/api/research/news-evidence?')) as reply:
                panel.get_by_role('button',name='读取新闻与公告证据',exact=True).click()
            response=reply.value
            assert response.status==status and 'asOf='+str(cutoff) in response.url
            data=response.json()
            if status==200:
                assert data['ok'] and data['result']['asOf']==cutoff
                assert [v['eventHash'] for v in data['result']['rows']]==[row['eventHash']]
                expect(panel).to_contain_text(title)
            else:
                assert not data['ok'] and data['status']=='unknown' and 'result' not in data
                expect(panel).not_to_contain_text(title)
        read(200)
        lock=archive/'.lock'
        lock.touch(mode=0o600,exist_ok=False)
        try:
            read(422)
        finally:
            lock.unlink()
        read(200)
        result.append(dict(width=width,statuses=[200,422,200],oldTitleCleared=True))
        page.close()
    assert before==digest() and not events.read_text()
    return dict(views=result,symbol=code,asOf=cutoff,eventHash=row['eventHash'],archive=before,
                live=False,lockControl=True,pushCalls=0)


if __name__=='__main__':
    main(check,prepare)
