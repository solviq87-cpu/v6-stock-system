from verify_limit190 import prepare as baseprepare,main,local_pair,Path,shutil,sys,json
def prepare(original):
 def start(root,*args,**kw):
    (root/'data').mkdir(exist_ok=True)
    shutil.copyfile(Path(sys.argv[2])/'data/market-display-snapshot.json',root/'data/market-display-snapshot.json')
    return baseprepare(original)(root,*args,**kw)
 return start
from playwright.sync_api import expect
import hashlib

def verify(browser,base,password,root):
    edit,view,key,visitor,origin,_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    raw=(Path(sys.argv[2])/'data/market-display-snapshot.json').read_bytes()
    snapshot=json.loads(raw)
    moves=snapshot['fields']['abMove']
    conditions=snapshot['fields']['myrules']
    market=json.loads((root/'stocks_snapshot.json').read_bytes())
    assert moves['stockSnapshotVersion']==market['snapshotVersion']==snapshot['stockPublication']['version']
    assert moves['stockSnapshotAt']==market['at']
    proof=[]
    for page,role,token in [(edit,'edit',key),(view,'view',visitor)]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        page.set_default_timeout(14000)
        page.goto(base+'/nova/index.html#/opportunities/all',wait_until='domcontentloaded')
        data=page.request.get(base+'/api/state',headers=dict(origin,Authorization='Bearer '+token)).json()
        assert data['abMove']['status']=='stale' and not data['abMove']['items'] and data['abMove']['count'] is None
        prior=data['abMove']['previousObservation']
        assert prior['scanCoverage']==moves['scanCoverage'] and data['myrules']['all']==conditions['all']
        directory=page.locator('.fy-signal-directory').first
        if not directory.evaluate('el=>el.open'):directory.locator('summary').first.click()
        directory.get_by_role('searchbox').fill('异动轨迹')
        directory.get_by_role('button',name='异动轨迹').click()
        page.wait_for_url('**#/opportunities/movement')
        records=[]
        for source in ('directory','aggregate'):
            if source=='aggregate':
                page.go_back()
                tools=page.get_by_text('更多筛选与工具',exact=True).first
                if not tools.evaluate('el=>el.closest("details")?.open'):tools.click()
                page.locator('select[aria-label="选择股票池"]').select_option('movement')
                page.wait_for_url('**#/opportunities/movement')
            panel=page.locator('[data-move-record]')
            expect(panel).to_have_attribute('data-move-record',market['snapshotVersion'])
            if not panel.evaluate('e=>e.open'):panel.locator('summary').click()
            text=panel.inner_text()
            assert all(k in text for k in ['历史异动记录','实评 61','缺日线 2969','排除 2552','收到 5582','原命中 11'])
            rendered=panel.locator('[data-move-code]').all_inner_texts()
            assert len(rendered)==len(moves['items'])==len(prior['items'])
            for row,line in zip(moves['items'],rendered):
                b=row['historyEvidence']
                gain=round((b['endClose']/b['startClose']-1)*100,2)
                assert row['gain']==gain and row['status']==('top' if gain>=row['threshold'] else 'near')
                assert gain>=row['nearThr'] and row['code'] in line and str(gain)+'%' in line and b['startDay'] in line and b['endDay'] in line
                assert ('冲突或已撤销' in line)==bool(row.get('sourceConflict') or row.get('evidenceStatus')=='invalidated')
            expect(page.locator('.fy-pool-board .fy-stock-card[data-code]')).to_have_count(0)
            records.append(dict(source=source,lines=rendered))
            print(role,source,len(rendered))
        page.locator('select[aria-label="选择股票池"]').select_option('conditions')
        page.wait_for_url('**#/opportunities/conditions')
        panel=page.locator('[data-original-rules]')
        expect(panel).to_have_attribute('data-original-rules',conditions['date'])
        panel.locator('summary').first.click()
        assert '未留存明细 27 只' in panel.inner_text()
        rendered=[]
        for row in conditions['all']:
            detail=panel.locator('[data-rule-stock="'+row['code']+'"]')
            detail.locator('summary').click()
            lines=detail.locator('[data-rule-index]').all_inner_texts()
            assert len(lines)==14
            for v,line in zip(row['items'],lines):
                state='缺数未判' if v.get('unknown') else '命中' if v['ok'] else '未命中'
                assert ' · '+state+' · ' in line and v['name'] in line and v['note'] in line
            gate=row['items'][10]
            result='unknown' if gate.get('unknown') else 'fail' if not gate['ok'] else 'pass' if row['hits']>=row['minHits'] else 'fail' if row['hits']+row['unknown']<row['minHits'] else 'unknown'
            assert result==row['verdict']
            assert {'unknown':'未判定','fail':'原判排除','pass':'原判通过'}[result] in detail.inner_text()
            rendered.append(dict(code=row['code'],verdict=result,digest=hashlib.sha256(json.dumps(lines).encode()).hexdigest()))
            detail.locator('summary').click()
        cards=page.locator('.fy-pool-board .fy-stock-card[data-code]')
        expect(cards).to_have_count(len(conditions['items']))
        assert all('十四条件 · 命中' in t and '第 11 项' in t for t in cards.all_inner_texts())
        print(role,len(rendered),cards.count())
        proof.append(dict(role=role,width=page.viewport_size['width'],movement=records,rules=rendered,cardCount=cards.count(),summary=panel.inner_text()[:165]))
    assert not events.read_text()
    return dict(paths=proof,live=False,pushCalls=0,hash=hashlib.sha256(raw).hexdigest(),snapshot=market['snapshotVersion'],
        asOf=moves['asOf'],coverage={k:v for k,v in moves['scanCoverage'].items() if type(v)==int},
        rules={k:v for k,v in conditions.items() if k not in ['items','all']})
if __name__=='__main__':main(verify,prepare)
