"""UI08. Original research publications, exact cutoff and intake on the product page."""
from datetime import datetime,timezone,timedelta
import hashlib,json,subprocess
from playwright.sync_api import expect
from verify_brief58 import main,local_pair
from verify_strategy_scope import ROOT

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    source=json.loads(subprocess.check_output(['node','--input-type=module','-e',
      "import {PUBLISHED_RESEARCH as rows} from './public/nova/published-research-data.mjs';console.log(JSON.stringify(rows))"],cwd=ROOT))
    def stamp(value):return int(datetime.fromisoformat(value.replace('Z','+00:00')).timestamp()*1000)
    for r in source:
        assert hashlib.sha256(r['body'].encode()).hexdigest()==r['sha256']
        assert hashlib.sha256(r['receipt'].encode()).hexdigest()==r['receiptSha256']
        r['known']=max(stamp(r['publishedAt']),stamp(r['observedAt']))
    first=min(r['known'] for r in source)
    reports=[]
    for width in (390,1440):
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=960))
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/lab/evolution',wait_until='domcontentloaded')
        status=page.locator('[data-research-status]')
        expect(status).to_have_attribute('data-research-status','ready',timeout=20000)
        panel=page.locator('[data-published-research]')
        panel.locator('summary').first.click()
        expect(panel).to_have_attribute('data-publication-status','ready')
        all_symbols=panel.get_by_role('button',name='仅在本目录查看全部证券')
        all_symbols.click()
        visible=panel.locator('[data-publication-id]:not([hidden])')
        expect(visible).to_have_count(len(source))
        cards=visible.evaluate_all("""nodes=>nodes.map(n=>[n.dataset.publicationId,n.dataset.publicationVersion,
          n.querySelectorAll('[data-publication-field]').length,n.querySelector('.fy-publication-history').textContent])""")
        for r,(identifier,commit,fields,history) in zip(source,cards):
            assert identifier==r['id'] and commit==r['sourceCommit'] and fields==30
            assert r['receiptSha256'] in history and r['sha256'] in history
        counts=[]
        for instant in (first-1,first):
            dt=datetime.fromtimestamp(instant/1000,timezone(timedelta(hours=8))).isoformat(timespec='milliseconds')[:23]
            page.get_by_label('历史时点（北京时间）',exact=True).evaluate("""(el,v)=>{el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}))}""",dt)
            all_symbols.click()
            selected=[r for r in source if r['known']<=instant]
            expect(visible).to_have_count(len(selected))
            for producer in ['QS','DTL']:
                n=sum(r['producer']==producer for r in selected)
                summary=status.locator('[data-producer='+producer+']')
                if n:expect(summary.get_by_text('已核对封存成果',exact=True).locator('..')).to_contain_text(str(n)+' 项')
                else:expect(summary).to_contain_text('所选截点没有已核对的')
            counts.append(len(selected))
        reports.append(dict(width=width,publications=len(cards),fields=sum(c[2] for c in cards),cutoffCounts=counts))
        page.close()
    assert not events.read_text()
    return dict(pages=reports,first=first,receipts=[r['receiptSha256'] for r in source],live=False)
if __name__=='__main__':main(verify)
