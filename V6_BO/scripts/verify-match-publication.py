"""FLOW03 engineering control only. Exercise the production clients with the existing HTTP fixture."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
from playwright.sync_api import sync_playwright, expect

SERVER = r"""
const source=require('node:fs').readFileSync('server.js','utf8');
const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
const serverSource=source.replace(anchor,anchor+`
  S.stocksAt=Date.now()-500;
  S.stocksVersion='a'.repeat(64);
  for(const row of S.stocks)Object.assign(row,{quoteAt:Date.now()-1000,receivedAt:S.stocksAt,quoteSource:'tencent'});
`);
const {createOpenFixture}=require('./tests/helpers/v6-studio-fixture');
(async()=>{
 const f=await createOpenFixture({serverSource,count:9,barEndAtLatestSession:true});
 try{
  const r=(await f.request('/api/quant-picks?board=all&max=50','POST',{})).body;
  if(!r.matchArchiveChecksum||r.archiveStatus!=='saved')throw Error('publication not saved');
  console.log(JSON.stringify([f.port,f.token,f.viewerToken,r.snapshotId,r.matchArchiveChecksum,r.asOf]));
  await new Promise(resolve=>process.stdin.once('data',resolve).once('end',resolve).resume());
 }finally{await f.close();}
})();
"""


def verify(browser, connection):
    port, editor, viewer, snapshot, checksum, at = connection
    views = []
    for width, role, token in [(1440,'edit',editor),(390,'view',viewer)]:
        page = browser.new_page(viewport={'width':width,'height':900}, service_workers='block')
        page.clock.set_fixed_time(at/1000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        for route in ['quant','matches']:
            page.goto(f'http://127.0.0.1:{port}/nova/index.html#/opportunities/'+route, wait_until='domcontentloaded')
            detail = page.locator('[data-quant-coverage="'+route+'"]')
            expect(detail).to_be_visible()
            if not detail.evaluate('el=>el.open'):
                detail.locator('summary').click()
            expect(detail).to_contain_text(snapshot)
            expect(detail).to_contain_text(checksum)
            expect(detail).to_contain_text('已保存')
            assert detail.evaluate('el=>el.scrollWidth<=el.clientWidth+1'), (width,route)
            views.append(dict(width=width, role=role, route=route, matched=True))
        page.close()
    return dict(scope='engineering-fixture', realMarket=False, views=views)


if __name__=='__main__':
    with subprocess.Popen(['node','-e',SERVER], cwd=Path(__file__).resolve().parents[1],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as proc:
        try:
            connection=json.loads(proc.stdout.readline())
            with sync_playwright() as api:
                browser=api.chromium.launch(executable_path=shutil.which('chromium'))
                result=verify(browser,connection)
                browser.close()
        finally:
            proc.stdin.close()
    assert proc.returncode==0
    with open(sys.argv[1],'x') as out:
        json.dump(result,out,indent=2)
