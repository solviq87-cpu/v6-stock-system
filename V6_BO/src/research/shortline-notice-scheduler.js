'use strict';

const fs=require('node:fs'),path=require('node:path');
const {privateRoot}=require('../core/research-workspace-store');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {readReviewNoticeConfiguration,reviewNoticeMatches}=require('./shortline-review-notice-policy');
const activeLeases=new Set();
const activeReviewLeases=new Set();
let authorityVersion=0;

// Called synchronously by the configuration writer on demotion. A worker
// retains the original, permanently revoked lease across a rapid re-promotion.
function revokeNoticeAuthority(){
  authorityVersion++;
  for(const flag of activeLeases)Atomics.store(flag,0,0);
}
// Public recovery shares the same primary-role revocation boundary. Returning
// to primary must not resurrect work started before the revocation.
function noticeAuthorityVersion(){return authorityVersion;}
// A saved assistant change revokes only ordinary review notices. It must not
// cancel factor-risk notifications or the original research/primary epoch.
function revokeReviewNoticeAuthority(){
  for(const flag of activeReviewLeases)Atomics.store(flag,0,0);
}
function noticeBooks(root){
  const base=privateRoot(root),books=[{book:'main',dir:base}],directory=path.join(base,'books');
  let handle;
  try{
    privateRoot(directory);handle=fs.opendirSync(directory);
    // Account ids are constrained by workbooks.mjs (max. 32 custom books).
    // Avoid loading research.json in the quote/HTTP process.
    for(let i=0;i<128&&books.length<33;i++){
      const entry=handle.readSync();if(!entry)break;
      if(entry.isDirectory()&&/^book-[0-9a-f]{16}$/.test(entry.name))books.push({book:entry.name,dir:path.join(directory,entry.name)});
    }
  }catch(e){if(e.code!=='ENOENT')throw e;}finally{handle?.closeSync();}
  return books.sort((a,b)=>a.book.localeCompare(b.book));
}
function createShortlineNoticeScheduler({root,getMarketSession,isPrimary,runJob,clock=Date.now,listBooks=noticeBooks,hasDue,readConfiguration,sendPrivate}){
  let pending=false,nextScan=0,latch=null,reviewLatch=null,cursor='',daySeen='',seenConfigured=false;
  const failures=new Map();
  const allowed=at=>{
    if(isPrimary()!==true||!Number.isSafeInteger(at))return null;
    const s=getMarketSession(at),day=aShareCalendarDate(at),local=new Date(at+8*3600000);
    const fromSession=String(s?.day||'').replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
    const actual=local.getUTCHours()*60+local.getUTCMinutes();
    return s?.openDay===true&&day===fromSession&&s.minute===actual&&actual>=900?day:null;
  };
  return async function tick(){
    const now=clock(),day=allowed(now);
    if(!day){if(latch)Atomics.store(latch,0,0);if(reviewLatch)Atomics.store(reviewLatch,0,0);return {scheduled:0};}
    if(pending||now<nextScan)return {scheduled:0};
    pending=true;nextScan=now+30000;
    if(day!==daySeen){daySeen=day;cursor='';failures.clear();}
    const review=readReviewNoticeConfiguration(readConfiguration,seenConfigured);
    if(review.configured===true)seenConfigured=true;
    // Register before the first await, so an off/on save during module loading
    // cannot give this same tick a new ordinary notification authority.
    reviewLatch=new Int32Array(new SharedArrayBuffer(4));Atomics.store(reviewLatch,0,review.allowed?1:0);activeReviewLeases.add(reviewLatch);
    const checkReview=()=>{
      if(!Atomics.load(reviewLatch,0))return;
      const current=readReviewNoticeConfiguration(readConfiguration,seenConfigured);
      if(current.configured===true)seenConfigured=true;
      if(!reviewNoticeMatches(review,current))Atomics.store(reviewLatch,0,0);
    };
    let scheduled=0,watch,lastObserved=now;
    function withinLaunchWindow(at){
      if(!Number.isSafeInteger(at)||at<lastObserved||at-now>=15000||allowed(at)!==day)return false;
      lastObserved=at;return true;
    }
    const observedCompletion=(at,startedAt)=>Number.isSafeInteger(at)?Math.max(startedAt,at):startedAt;
    try{
      const due=hasDue||(await import('./shortline/web-notices.mjs')).hasDueWebNotices;
      if(allowed(clock())!==day)return {scheduled};
      const books=listBooks(root),last=books.findIndex(b=>b.book===cursor);
      const ordered=last<0?books:books.slice(last+1).concat(books.slice(0,last+1));
      for(const {book,dir} of ordered){
        if(book!=='main'&&!/^book-[0-9a-f]{16}$/.test(book))continue;
        const time=clock();
        if(scheduled>=8||!withinLaunchWindow(time))break;
        if(failures.get(book)?.at>time)continue;
        // An expensive due-file read consumes this book's turn even when the
        // scan has no time left to launch it. Let the next book lead next time.
        cursor=book;
        let ready;
        try{ready=due({dir,day,now:time});}catch{
          ready=false;failures.set(book,{count:1,at:observedCompletion(clock(),time)+120000});
        }
        if(!ready)continue;
        if(!latch){
          latch=new Int32Array(new SharedArrayBuffer(4));Atomics.store(latch,0,1);activeLeases.add(latch);
          watch=setInterval(()=>{try{if(allowed(clock())!==day)Atomics.store(latch,0,0);}catch{Atomics.store(latch,0,0);}checkReview();},250);
          watch.unref();
        }
        checkReview();
        const dispatchAt=clock();
        if(!Atomics.load(latch,0)||!withinLaunchWindow(dispatchAt))break;
        scheduled++;
        let result;
        try{result=await runJob({action:'shortline-web-notices',root,book,day,now:dispatchAt,primaryFlag:latch.buffer,
          reviewFlag:reviewLatch.buffer,reviewConfigured:review.configured,reviewRevision:review.revision});}catch{}
        const completedAt=clock();
        lastObserved=observedCompletion(completedAt,dispatchAt);
        if(!result?.ok){
          const count=(failures.get(book)?.count||0)+1;
          failures.set(book,{count,at:lastObserved+Math.min(300000,30000*2**Math.min(count,4))});
          // The shared worker queue gives interactive requests priority.
          if(result?.httpStatus===503)break;
        }else{
          failures.delete(book);
          const batch=result.result;
          if(typeof sendPrivate==='function' && Array.isArray(batch?.messages) && batch.sourceStamp &&
             Atomics.load(latch,0) && completedAt>=dispatchAt && allowed(completedAt)===day){
            checkReview();
            const epoch=noticeAuthorityVersion(),stamp=batch.sourceStamp;
            for(const type of ['risk','review']){
              const rows=batch.messages.filter(n=>n.type===type);
              if(!rows.length || type==='review'&&!Atomics.load(reviewLatch,0))continue;
              const beforeSend=()=>{
                try{
                  const at=clock(),st=fs.statSync(path.join(dir,'research.json'));
                  if(at<completedAt || allowed(at)!==day || epoch!==noticeAuthorityVersion() ||
                     [st.dev,st.ino,st.mtimeMs].join('/')!==stamp ||
                     type==='review'&&!reviewNoticeMatches(review,readReviewNoticeConfiguration(readConfiguration,seenConfigured)))
                    return {ok:false,why:'研究通知授权或资料已变更'};
                  return {ok:true};
                }catch{return {ok:false,why:'研究通知无法核验'};}
              };
              if(beforeSend().ok){
                const text=rows.map(n=>n.title+'\n'+n.text).join('\n');
                sendPrivate(text,{private:true,beforeSend,...(type==='risk'?{priority:'P0'}:{})});
              }
            }
          }
        }
        if(!Number.isSafeInteger(completedAt)||completedAt<dispatchAt)break;
      }
      return {scheduled};
    }finally{
      clearInterval(watch);
      if(latch){Atomics.store(latch,0,0);activeLeases.delete(latch);latch=null;}
      if(reviewLatch){Atomics.store(reviewLatch,0,0);activeReviewLeases.delete(reviewLatch);reviewLatch=null;}
      pending=false;
    }
  };
}
module.exports={createShortlineNoticeScheduler,revokeNoticeAuthority,revokeReviewNoticeAuthority,noticeAuthorityVersion,noticeBooks};
