"""FLOW06. Private copy of the public journal, isolated paper account. No notification."""
import hashlib,json,shutil,sys
from pathlib import Path
from verify_risk_holdings import simulated_lot,local_pair,main,expect


def verify(browser,base,password,root):
    page,viewer,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    code=sys.argv[3]
    assert len(code)==6 and code.isdigit()
    archive=root/'data/news-evidence'
    archive.mkdir(exist_ok=True,parents=True)
    assert not list(archive.glob('*.json'))
    files=sorted(Path(sys.argv[2]).glob('*.json'))
    by_hash={}
    for src in files:
        assert not src.is_symlink() and src.stem.isdigit()
        record=json.loads(src.read_bytes())
        if code in record['evidence']['securities']:by_hash[record['eventHash']]=record
        shutil.copyfile(src,archive/src.name)
    assert by_hash
    def digest():
        return hashlib.sha256(b''.join(p.read_bytes() for p in sorted(archive.glob('*.json')))).hexdigest()
    before=digest()
    fill=simulated_lot(page,base,headers,code)
    api='/api/risk-workbench?account='
    for h in [origin,dict(origin,Authorization='Bearer '+visitor)]:
        for route in (api+'pool&code='+code,'/api/research/news-evidence?symbol='+code):
            denied=viewer.request.get(base+route,headers=h).json()
            assert not denied.get('ok') and 'result' not in denied
    def news(report):
        return {r['references']['eventHash']:r for r in report['risks'] if r['rootCauseId'].startswith('news/holding/')}
    for query in ['pre','pool&code=600276']:
        assert not news(page.request.get(base+api+query,headers=headers).json()['result'])
    scoped=page.request.get(base+api+'pool&code='+code,headers=headers).json()['result']
    assert scoped['selectedCode']==code and scoped['account']['id']=='pool'
    assert set(news(scoped))==set(by_hash)
    results=[]
    for width in [1440,390]:
        mobile=width==390
        p=browser.new_page(viewport={'width':width,'height':950},has_touch=mobile,is_mobile=mobile,service_workers='block')
        p.set_default_timeout(12000)
        p.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
        p.goto(base+'/nova/index.html#/lab/evidence',wait_until='domcontentloaded')
        group=p.locator('section').filter(has=p.get_by_role('heading',name='原文证据室',exact=True)).last
        group.get_by_label('证券代码（留空查看全部）',exact=True).fill(code)
        with p.expect_response(lambda r:r.url.startswith(base+'/api/research/news-evidence?')) as response:
            action=group.get_by_role('button',name='读取新闻与公告证据',exact=True)
            action.tap() if mobile else action.click()
        source=response.value.json()['result']
        assert source['attention']['symbol']==code
        current={r['eventHash']:r for r in source['rows'] if r['current']}
        assert set(current)==set(by_hash)
        for key_hash,rec in by_hash.items():
            assert current[key_hash]['recordedAt']==rec['recordedAt']
            expect(group.get_by_text(key_hash[:12],exact=True)).to_be_visible()
            expect(group).to_contain_text(rec['evidence']['title'])
        with p.expect_response(lambda r:r.url.startswith(base+api+'pool')) as response:
            p.goto(base+'/nova/index.html#/assets/risk',wait_until='domcontentloaded')
        report=response.value.json()['result']
        assert report['account']['id']=='pool' and report['accountEpoch']==scoped['accountEpoch']
        assert report['accountRevision']==fill['revision'] and report['readOnly'] and not report['canTrade']
        rows=news(report)
        assert set(rows)==set(current)
        box=p.locator('[data-risk-workbench]')
        rendered=[]
        for event,row in rows.items():
            ref=row['references']
            raw=by_hash[event]
            e=raw['evidence']
            assert ref['holdingSymbols']==[code] and ref['accountEpoch']==report['accountEpoch']
            assert ref['recordedAt']==row['sourceAt']==raw['recordedAt']
            assert ref['sourceEventId']==e['eventId'] and ref['sourceRevisionId']==e['sourceRevisionId']
            assert ref['publisher']==e['source'] and ref['receivedAt']==e['receivedAt'] and ref['publishedAt']==e['publishedAt']
            assert not row['canTrade'] and not row['canNotify'] and row['status']=='unknown'
            assert news(scoped)[event]['rootCauseId']==row['rootCauseId']
            card=box.locator('[data-risk-root="'+row['rootCauseId']+'"]')
            expect(card).to_have_count(1)
            if not card.is_visible():box.locator('#risk-other-evidence > summary').click()
            expect(card.get_by_text('原文凭证 '+event[:12],exact=False)).to_be_visible()
            expect(card).to_contain_text(code)
            rendered.append(dict(eventHash=event,root=row['rootCauseId'],knownAt=ref['recordedAt'],
                publishedAt=e['publishedAt'],receivedAt=e['receivedAt'],publisher=e['source'],
                revision=e['sourceRevisionId'],sourceId=e['eventId'],status=row['status']))
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
        results.append(dict(width=width,journalAt=source['asOf'],riskAt=report['generatedAt'],rows=rendered))
        p.close()
    assert before==digest() and not events.read_text()
    return dict(symbol=code,scope='real archived news, disposable simulated position only',journalHash=before,
                events=len(files),account='pool',revision=fill['revision'],anonymousAndViewerDenied=True,
                separateAccountAndCode=True,unchangedJournal=True,notifications=0,trade=False,screens=results)


if __name__=='__main__':main(verify)
