"""Restore actual local non-delivery logs into an empty installation, never a live recipient."""
import hashlib,json,shutil,subprocess,sys,tempfile
from collections import Counter
from pathlib import Path
from playwright.sync_api import expect,sync_playwright
from verify_restore61 import instance,local_pair,roundtrip


def compare_keys(source,restored):
    # Operate on the stopped disposable copy. Check every raw occurrence
    # against the stored event, then retry the ordinary capture operation.
    code=r"""
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {createPushLogArchive}=require('../src/server/pushlog-original-archive');
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?
  Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
function inspect(root){
 const archive=createPushLogArchive(path.join(root,'durable','pushlog-original-audit.json'));
 const {total,head,events}=archive.read({limit:500});
 assert.ok(total>0&&events.length===total);
 const keys=events.flatMap(event=>event.records.map(({record,recordHash,occurrence})=>{
   assert.equal(hash(record),recordHash);
   return recordHash+':'+occurrence;
 }));
 assert.equal(new Set(keys).size,keys.length);
 const rows=JSON.parse(fs.readFileSync(path.join(root,'pushlog.json')));
 const seen=new Map();
 for(const row of rows){
   const digest=hash(row),n=(seen.get(digest)||0)+1;
   seen.set(digest,n);assert.ok(keys.includes(digest+':'+n));
 }
 return {archive,rows,keys,total,head};
}
const original=inspect(process.argv[1]),copy=inspect(process.argv[2]);
assert.deepEqual(copy.keys,original.keys);assert.equal(copy.head,original.head);
assert.equal(copy.archive.capture(copy.rows),true);
const after=inspect(process.argv[2]);
assert.deepEqual(after.keys,original.keys);assert.equal(after.head,original.head);
console.log(JSON.stringify({keyCount:copy.keys.length,source:hash(original.keys),restored:hash(copy.keys),
 afterRetry:hash(after.keys),added:after.total-copy.total,headUnchanged:true}));
"""
    return json.loads(subprocess.check_output(['node','-e',code,str(source),str(restored)],
                      cwd=Path(__file__).parent, text=True))


def verify(work,browser):
    source=work/'original'
    source.mkdir(mode=0o700)
    tokens={}
    with instance(source,restore_log=True) as (base,password):
        editor,_,_,_,_,headers=local_pair(browser,base,password,devices=tokens)
        def read():
            return editor.request.get(base+'/api/push-log?n=200',headers=headers).json()
        before=read()
        assert before['sentToday']==0 and before['count']==len(before['log'])>0
        state=editor.request.get(base+'/api/config',headers=headers).json()
        assert not state.get('mailReady') and 'feishuWebhook' not in state.get('cfgSet',{})
        assert editor.request.post(base+'/api/config',headers=headers,
            data=dict(expectedRevision=state['revision'],digestSilent=True)).json()['ok']
        # Wait for the production log writer's throttled flush.
        for _ in range(80):
            if (source/'pushlog.json').is_file():break
            editor.wait_for_timeout(100)
        setup=(source/'wash-events').read_text()
        (source/'wash-events').write_text('')
    for f in ('pushlog.json','pushgov.json','config.json','access.json'):
        assert (source/f).is_file(),f
    proof=roundtrip(work)
    original=json.loads((source/'pushgov.json').read_bytes())
    index=original['assistantMessages']
    history=original['assistantHistory']
    assert not index['entries'] and not history['records']
    raw=(source/'pushlog.json').read_bytes()
    def identities(rows):
        return Counter((row['ts'],row['title'],row['status'],row.get('n',1)) for row in rows)
    expected=identities(before['log'])
    assert expected==identities(json.loads(raw))
    views=[]
    restored=work/'restored'
    with instance(restored,True) as (base,_):
        for width in (390,1440):
            page=browser.new_page(service_workers='block',viewport=dict(width=width,height=960),
                                  has_touch=width==390,is_mobile=width==390)
            page.set_default_timeout(9000)
            page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(tokens['edit'])+");localStorage.setItem('qd_role','edit')")
            page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
            with page.expect_response(base+'/api/push-log?n=200') as reply:
                page.goto(base+'/nova/index.html#/inbox/push',wait_until='domcontentloaded')
            snapshot=reply.value.json()
            rows=snapshot['log']
            assert identities(rows)==expected and snapshot['sentToday']==0
            assert len(rows)==snapshot['shown']==snapshot['count']
            expect(page.get_by_text('已读取 '+str(len(rows))+' 条 · 匹配',exact=False).first).to_be_visible()
            group=page.locator('select[name=push-reading-group]')
            articles=page.locator('article.fy-push-record')
            titles=[]
            for value in ('','internal'):
                group.select_option(value)
                titles.extend(articles.locator('h3').all_text_contents())
            assert Counter(titles)==Counter(r['title'] for r in rows)
            with page.expect_response(base+'/api/push-log?n=200&only=sent') as sent:
                page.locator('select[name=push-delivery]').select_option('sent')
            assert sent.value.json()['log']==[]
            views.append(dict(width=width,matched=len(rows),sent=0))
            page.close()
        assert not (restored/'wash-events').read_text()
    reopened=json.loads((restored/'pushgov.json').read_bytes())
    assert reopened['assistantMessages']==index and reopened['assistantHistory']['records']==history['records']
    assert identities(json.loads((restored/'pushlog.json').read_bytes()))==expected
    return dict(proof,keys=compare_keys(source,restored),views=views,setupCalls=setup.count('push;'),recoveryCalls=0,
                pushlogHash=hashlib.sha256(raw).hexdigest(),sourceCount=len(before['log']),
                scope='isolated device pairing, no configured delivery',indexEntries=len(index['entries']),
                physicalDevice=False,externalDelivery=False)


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        result=verify(Path(tmp),browser)
        browser.close()
    with open(sys.argv[1],'x') as output:json.dump(result,output,ensure_ascii=False,indent=2)
