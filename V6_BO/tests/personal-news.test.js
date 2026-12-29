'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const journal=require('../src/core/news-evidence-journal');
const {openNews}=require('../src/server/personal-news');

const NOW=Date.parse('2026-12-25T16:00:00+08:00');
const stock={code:'600000'};
const negative={code:'fixture-1',title:'公司涉嫌财务造假被证监会立案调查',
  summary:'因涉嫌信息披露违法违规，证监会决定对公司立案调查',
  showTime:'2026-12-25 15:59:00',url:'https://example.test/news',stockList:['1.600000']};

function setup(t,projection){
  t.mock.timers.enable({apis:['Date'],now:NOW+10000});
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'private-news-'));
  const dir=path.join(root,'data','news-evidence');
  const previous=process.env.V6_NEWS_EVIDENCE_DIR;
  delete process.env.V6_NEWS_EVIDENCE_DIR;
  t.after(()=>{
    if(previous!==undefined)process.env.V6_NEWS_EVIDENCE_DIR=previous;
    fs.rmSync(root,{recursive:true,force:true});
  });
  if(projection)fs.writeFileSync(path.join(root,'news.json'),JSON.stringify(projection),{mode:0o600});
  const open=()=>openNews({root,readJsonSafe:()=>null});
  function capture(rows,now=NOW){
    const result=journal.captureProviderBatch(dir,rows,{now});
    assert.equal(result.rejected,0);
    assert.equal(result.captured,rows.length);
  }
  return {open,capture,dir,root};
}

function assertHeld(review,status='unknown'){
  assert.equal(review.status,status);
  assert.equal(review.canRecommend,false);
  assert.equal(review.canNotify,false);
  assert.equal(review.canTrade,false);
  assert.equal(review.verified,false);
}

test('local JSON and the technical observation flag cannot certify live two-column coverage',t=>{
  const fake={source:'eastmoney-fast-news',status:'available',checkedAt:NOW,columnsComplete:true};
  const {open}=setup(t,{riskSnapshot:fake,retrievalCoverageSnapshot:fake,canRecommend:true,
    badAll:[{id:'declared',codes:['000002'],newsEvidence:{eventHash:'a'.repeat(64)}}]});
  const api=open();
  assert.equal(api.newsRiskSnapshotView(NOW).status,'unknown');
  for(const row of [stock,{...stock,newsCoverageRequired:false,canRecommend:true,riskSnapshot:fake}]){
    const review=api.reviewRecommendationNews(row,NOW);
    assertHeld(review);
    assert.equal(review.snapshotCheckedAt,null);
    assert.equal(review.coverageStatus,'unknown');
    assert.deepEqual(review.matches,[]);
  }
  const legacy=api.reviewRecommendationNews({code:'000002'},NOW);
  assertHeld(legacy);
  assert.equal(legacy.reason,'UNBOUND_NEGATIVE_NEWS');
});

test('verified current negative survives missing coverage, unbound rows and unrelated timing gaps',t=>{
  const {open,capture,dir}=setup(t,{badAll:[{id:'unbound',codes:[stock.code]}]});
  capture([{...negative,code:'undated',showTime:null},negative]);
  const original=journal.readJournal(dir)[1];
  for(const row of [stock,{...stock,newsCoverageRequired:false}]){
    const review=open().reviewRecommendationNews(row,NOW);
    assertHeld(review,'blocked');
    assert.equal(review.reason,'CURRENT_NEGATIVE_NEWS');
    assert.equal(review.coverageStatus,'unknown');
    assert.equal(review.matches.length,1);
    assert.equal(review.matches[0].association,'direct-security');
    assert.equal(review.matches[0].eventHash,original.eventHash);
    assert.equal(review.matches[0].knownAt,NOW);
    assert.equal(JSON.stringify(review).includes(negative.summary),false);
  }
});

test('sector veto requires an explicit sector and three China calendar days are inclusive',t=>{
  const {open,capture}=setup(t);
  capture([{...negative,title:'电力行业遭重大处罚',showTime:'2026-12-23 00:00:00'},
    {...negative,code:'old',stockList:['0.000001'],showTime:'2026-12-22 23:59:59'}]);
  const api=open();
  const review=api.reviewRecommendationNews({code:'000001',sector:'电力'},NOW);
  assertHeld(review,'blocked');
  assert.deepEqual(review.matches.map(m=>m.association),['explicit-sector']);
  for(const sector of ['电力设备','行业待核实','水电']){
    const other=api.reviewRecommendationNews({code:'000001',sector},NOW);
    assertHeld(other);
    assert.deepEqual(other.matches,[]);
  }
});

test('a later retraction changes the live veto without changing the decision as of the earlier scan',t=>{
  const {open,capture}=setup(t);
  const api=open();
  assertHeld(api.reviewRecommendationNews(stock,NOW));
  capture([negative]);
  assertHeld(api.reviewRecommendationNews(stock,NOW),'blocked');
  capture([{...negative,retracted:true,summary:'撤稿说明',revisedAt:'2026-12-25 16:00:01'}],NOW+2000);
  assertHeld(api.reviewRecommendationNews(stock,NOW+2000));
  assertHeld(api.reviewRecommendationNews(stock,NOW),'blocked');
  assertHeld(api.reviewRecommendationNews(stock,NOW-1));
  assertHeld(open().reviewRecommendationNews(stock,NOW+2000));
});

test('a changed or rolled back private journal cannot clear the risk review',t=>{
  const {open,capture,dir,root}=setup(t);
  capture([negative]);
  const api=open();
  assertHeld(api.reviewRecommendationNews(stock,NOW),'blocked');
  const file=path.join(dir,'000001.json');
  const event=JSON.parse(fs.readFileSync(file,'utf8'));
  const durable=path.join(root,'durable');
  fs.mkdirSync(durable,{mode:0o700});
  fs.writeFileSync(path.join(durable,'news-journal-tip.json'),
    JSON.stringify({sequence:1,eventHash:event.eventHash}),{mode:0o600});
  event.evidence.title='not the original';
  fs.writeFileSync(file,JSON.stringify(event));
  const damaged=api.reviewRecommendationNews(stock,NOW);
  assertHeld(damaged);
  assert.equal(damaged.reason,'NEWS_EVIDENCE_UNAVAILABLE');
  fs.unlinkSync(file);
  const rollback=open().reviewRecommendationNews(stock,NOW);
  assertHeld(rollback);
  assert.equal(rollback.reason,'NEWS_EVIDENCE_UNAVAILABLE');
});
