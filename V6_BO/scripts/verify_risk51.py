"""Check source-backed risk details against an isolated native workbench."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import runpy
import shutil
import socket
from subprocess import check_output
import tempfile
import time

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]


def verify(page, base, password, quote_rows, news_root, equity_root, local, output):
    token = page.request.post(base+'/api/lock/unlock', data={
        'password':password,'role':'edit','fp':'FAYO_QA_RISK_SOURCE'}).json()['token']
    headers={'Authorization':'Bearer '+token,'Origin':base}
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    path='/api/risk-workbench?account=pool'

    def archive_hashes():
        return {str(file.relative_to(local)):sha256(file.read_bytes()).hexdigest()
                for folder in ('data/risk-evidence/equity','data/news-evidence')
                for file in (local/folder).rglob('*.json')}

    before=archive_hashes()
    response=page.request.get(base+path,headers=headers)
    assert response.status==200 and 'no-store' in response.headers['cache-control']
    report=response.json()['result']
    sha=report['accountEpoch']
    cutoff=report['generatedAt']
    originals=json.loads(check_output(['node','-e',"""
      const [newsRoot,equityRoot,epoch,clock]=process.argv.slice(1),now=Number(clock);
      const news=require('./src/core/news-evidence-journal').query(newsRoot,{limit:50,now});
      const source=require('./src/core/account-equity-evidence').createAccountEquityEvidenceStore({root:equityRoot});
      const equity=source.read({accountId:'pool',accountEpoch:epoch,now,limit:500}).history;
      console.log(JSON.stringify({news:news.summary,equity:{status:equity.status,
        sampleCount:equity.sampleCount,completeSampleCount:equity.completeSampleCount,from:equity.from,to:equity.to}}));
    """,str(news_root),str(equity_root),sha,str(cutoff)],cwd=ROOT))
    by_root={row['rootCauseId']:row for row in report['risks']}
    market=by_root['market/evidence']
    news=by_root['stock/news-evidence']
    equity=by_root['account/equity-history']
    assert any(f"腾讯行情 {len(quote_rows)} 条" in line for line in market['facts'])
    assert any(f"当前新闻档案 {originals['news']['currentEvents']} 项" in line for line in news['facts'])
    assert any(f"新闻档案证据未知 {originals['news']['unknownEvents']} 项" in line for line in news['facts'])
    assert any(f"权益观察 {originals['equity']['sampleCount']} 个" in line for line in equity['facts'])
    assert originals['equity']['sampleCount']>1 and originals['news']['currentEvents']>0
    assert all(row['assessmentState']=='unable-to-assess' for row in (market,news,equity))
    assert report['summary']['status']=='incomplete-evidence' and report['recoveryReview']['riskCleared'] is False
    denied=page.request.get(base+path)
    assert 'result' not in denied.json()
    evidence={'scope':'original archive copies in a disposable native editor workbench',
              'RT091':{'status':report['summary']['status'],'unknown':report['summary']['unknown'],
                       'archiveUnchanged':archive_hashes()==before,'anonymousPrivateResult':False},
              'C09':{'viewportWidths':[],'originals':originals,'facts':{
                  row['rootCauseId']:row['facts'] for row in (market,news,equity)}},
              'unresolved':[{'root':row['rootCauseId'],'facts':row['facts'][:1]} for row in report['risks']
                            if row['assessmentState']=='unable-to-assess']}
    output.write_text(json.dumps(evidence,ensure_ascii=False,indent=2)+'\n')

    def expand(summary):
        disclosure=summary.locator('..')
        for _ in range(3):
            if disclosure.get_attribute('open') is None:
                summary.press('Enter')
            if disclosure.get_attribute('open') is not None:
                return
        raise AssertionError('risk evidence disclosure did not open')

    for width in (390,1440):
        page.set_viewport_size({'width':width,'height':880})
        page.goto(base+'/nova/index.html#/assets/risk')
        workbench=page.locator('[data-risk-workbench]')
        expect(workbench.get_by_text('当前风险证据不完整，仍需核验。',exact=True)).to_be_visible(timeout=12000)
        for key,label in [('market/evidence','腾讯行情'),('stock/news-evidence','新闻档案证据未知'),
                          ('account/equity-history','原账户权益观察')]:
            expand(workbench.locator('#risk-other-evidence > summary'))
            row=workbench.locator(f'[data-risk-root="{key}"]')
            expand(row.locator('details > summary'))
            expect(row.get_by_text(label,exact=False)).to_be_visible(timeout=10000)
        evidence['C09']['viewportWidths'].append(width)
        assert archive_hashes()==before
        output.write_text(json.dumps(evidence,ensure_ascii=False,indent=2)+'\n')



if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    for label in ('quotes','observations','breadth','news-root','equity-root','output'):
        parser.add_argument('--'+label,type=Path,required=True)
    args=parser.parse_args()
    launch=runpy.run_path(str(ROOT/'scripts/check-close-workbench.py'))['launch']
    with tempfile.TemporaryDirectory() as temporary, socket.socket() as sock:
        work=Path(temporary)
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
        sock.close()
        process,password=launch(work,args.quotes.resolve(),args.observations.resolve(),args.breadth.resolve(),port)
        try:
            shutil.copytree(args.news_root,work/'data/news-evidence')
            shutil.copytree(args.equity_root,work/'data/risk-evidence/equity')
            base=f'http://127.0.0.1:{port}'
            quotes=json.loads((args.quotes/'quotes.json').read_text())
            with sync_playwright() as pw:
                browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
                page=browser.new_page(service_workers='block')
                for _ in range(90):
                    try:
                        if page.request.get(base+'/api/lock/status',timeout=750).ok:
                            break
                    except Exception:
                        time.sleep(.4)
                else:
                    raise RuntimeError('isolated workbench did not start')
                verify(page,base,password,quotes,args.news_root.resolve(),args.equity_root.resolve(),work,args.output)
        finally:
            process.terminate()
            process.wait(timeout=15)
