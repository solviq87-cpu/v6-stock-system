"""Offline negative check on unmodified archive and a separate controlled UI contract."""
from pathlib import Path
import hashlib,json,subprocess,sys,tempfile
from playwright.sync_api import sync_playwright
from verify_restore61 import instance,HERE

archive=Path(sys.argv[1]).resolve()
moves=json.loads(subprocess.check_output(['node','-e',"""
const rows=require(process.argv[1]).snapshot.stocks;
const observe=require('./src/core/fast-stock-moves').createFastStockMoves();
const result=observe(rows.map(r=>r.code),rows,Date.parse('2026-12-21T10:00:00+08:00'));
console.log(JSON.stringify(result));
""",str(archive)],cwd=HERE.parent))
assert moves['requested']==moves['cadence']['invalid']==5577 and moves['observed']==moves['count']==0
with tempfile.TemporaryDirectory() as temp,instance(Path(temp)/'app') as (base,_),sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page()
    page.goto(base+'/nova/index.html')
    result=page.evaluate("""async data=>{
      const {fastMovesPanel}=await import('/nova/market.js');
      const draw=confirmation=>{
        const panel=fastMovesPanel({fastStockMoves:{...data,confirmation},isSnapshot:true,trading:false},{},false,new Set(['cadence']));
        document.body.replaceChildren(panel);
        return panel.querySelector('[data-fast-section=cadence]').innerText;
      };
      const original=draw();
      const sample={checkedAt:data.checkedAt,nominated:1,admitted:0,withdrawn:0,pending:1,missingDispatch:1};
      const full=draw(sample);
      return {archive:original.includes('其余无效 5577')&&!original.includes('公开提名'),
        controlled:full.includes('历史轮次公开提名 1 只，复核准入 0，撤回 0，待核 1')&&full.includes('缺少本轮请求发起凭据'),
        inconsistent:!draw({...sample,admitted:1}).includes('公开提名'),
        unrelated:!draw({...sample,checkedAt:data.checkedAt-1}).includes('公开提名')};
    }""",moves)
    assert all(result.values()),result
    browser.close()
print(json.dumps(dict(archiveSHA256=hashlib.sha256(archive.read_bytes()).hexdigest(),sourceDate='2026-12-18',
    replayClock='2026-12-21T10:00:00+08:00',requested=moves['requested'],invalid=moves['cadence']['invalid'],
    observed=moves['observed'],panel=result,live=False,scope='MD29 MD30 · 历史跨日拒绝与独立受控组件验证。未验证自然交易时段端到端确认。'),ensure_ascii=False,indent=2))
