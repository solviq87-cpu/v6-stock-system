"""Read Phoenix's visible labels and preserve the original per-field status codes."""
import re

BUTTON = '查看 40 张卡片数据状态'
TOTAL = re.compile(r'数据正常 (\d+)/(\d+) 项')


def card_rows(page):
    page.get_by_role('button', name=BUTTON, exact=True).click()
    page.wait_for_function("document.querySelectorAll('[data-card-audit]').length===40", timeout=240000)
    # The frozen layout places routes and fields inside two native disclosures.
    # Open these only, never the issuer's separate research/action controls.
    cards = page.locator('[data-card-audit]').evaluate_all("""els=>els.map(el=>{
        const rows=[], fields=[];
        el.open=true;
        for(const child of el.children){
            if(child.tagName!=='DETAILS'){rows.push(child.textContent);continue;}
            const title=child.querySelector(':scope>summary')?.textContent;
            if(!['数据来源与异常原因','逐项数据状态'].includes(title))continue;
            child.open=true;
            for(const p of child.querySelectorAll(':scope>p')){
                if(!p.textContent.startsWith('/api/'))continue;
                if(!p.getClientRects().length)throw Error('审计明细未显示');
                if(title==='数据来源与异常原因'){rows.push(p.textContent);continue;}
                const parts=p.textContent.split(' · '), state=p.dataset.fieldState;
                if(parts.length!==3||!state)throw Error('逐项状态缺失');
                if((state==='ok')!==(parts[2]==='数据正常'))throw Error('逐项实值与页面展示不一致');
                fields.push(state);
                rows.push([parts[0],parts[1],state].join(' · '));
            }
        }
        return {rows,fields};
    })""")
    for card in cards:
        states = card['fields']
        total = TOTAL.search(card['rows'][0])
        if states or total:
            assert total and tuple(map(int,total.groups())) == (states.count('ok'),len(states))
    return [card['rows'] for card in cards]
