import {CARD_KINDS} from './card-system.mjs';

// Adapt the mounted original consumers. Never rebuild forms, change their
// listeners, infer data freshness or start business work from a card lifecycle.
export const STATION_CARD_RULES=Object.freeze([
 ['stock','.fy-stock-card,.fy-holding-card,.fy-stock-followup-card'],
 ['resonance','.fy-decision-card,.fy-decision-board'],
 ['delivery','.fy-push-record,.fy-channel-health-card'],
 ['risk','.fy-risk-item,.fy-risk-summary,.fy-decision-execution'],
 ['opportunity','.fy-opportunity-radar,[data-radar-code]'],
 ['sector','.fy-sector-card,.fy-sector-compact-row'],
 ['funds','.fy-flow-sankey,.fy-fund-flow'],
 ['pattern','.fy-pattern-card,[data-pattern-type]'],
 ['performance','.fy-producer-review,.fy-pick-review-row,.fy-close-review'],
 ['health','.fy-readiness,.fy-health-card'],
 ['market','.fy-market-map'],
 ['research','.fy-evolution-panel,.fy-intelligence-panel,.fy-research-card'],
 ['news','.fy-news-item,.fy-event-card'],
 ['account','.fy-paper-plan,.fy-account-review']
]);
const generic='.fy-panel,.fy-card,.fy-section,.fy-metric,.fy-empty,.panel,.metric,.plan-card';
const selector=[generic,'[data-fy-card-kind]',...STATION_CARD_RULES.map(([,s])=>s)].join(',');
export function routeCardKind(route=''){
 const [view,sub='']=String(route).split('/');
 if(view==='settings')return ['diagnostics','release'].includes(sub)?'health':'settings';
 if(view==='inbox')return ['push','compose'].includes(sub)?'delivery':'news';
 if(view==='assets')return ['risk','authority'].includes(sub)?'risk':sub==='daily-review'?'performance':'account';
 if(view==='lab')return sub==='sources'?'health':sub==='strategies'?'strategy':'research';
 if(view==='opportunities')return /relay|pattern|break|rising/.test(sub)?'pattern':'opportunity';
 if(view==='pulse')return sub==='sectors'?'sector':/review/.test(sub)?'performance':['stock','chart'].includes(sub)?'stock':sub==='events'?'news':'market';
 return 'workspace';
}
export function stationCardKind(node,route){
 const explicit=node?.getAttribute?.('data-fy-card-kind');
 if(Object.hasOwn(CARD_KINDS,explicit))return explicit;
 return STATION_CARD_RULES.find(([,s])=>node?.matches?.(s))?.[0]||routeCardKind(route);
}
export function attachStationCards(root,{route='workspace',scope='view',signal}={}){
 const records=new WeakMap();let serial=0,stopped=false,queued=false;
 const live=()=>!stopped&&!signal?.aborted;
 const set=(node,key,value)=>{if(node.getAttribute(key)!==value)node.setAttribute(key,value);};
 function adopt(node,viewRoot=false){
  if(!live()||node?.nodeType!==1||!node.matches(selector)&&!(viewRoot&&node.matches('div,section,article,details,form')))return;
  let record=records.get(node);
  if(!record){record={id:String(route).replace(/[^a-z0-9/-]/gi,'-')+':'+String(scope).replace(/[^a-z0-9-]/gi,'-')+':'+(++serial)};records.set(node,record);}
  const explicit=node.getAttribute('data-fy-card-kind');
  if(explicit!==record.assigned)record.declared=Object.hasOwn(CARD_KINDS,explicit)?explicit:null;
  const kind=record.declared||STATION_CARD_RULES.find(([,s])=>node.matches(s))?.[0]||routeCardKind(route);
  record.assigned=kind;
  set(node,'data-fy-card-kind',kind);set(node,'data-fy-card-id',record.id);
  set(node,'data-fy-card-contract','original-consumer-v1');
  // A generic adapter certifies presentation identity only. Existing data
  // states, source times and authority remain with each original reader.
  set(node,'data-fy-card-evidence-owner','original-reader');
  if(!node.classList.contains('fy-station-card'))node.classList.add('fy-station-card');
 }
 const isViewRoot=node=>scope==='view'&&root.matches('.fy-main')&&node.parentNode===root;
 function scan(node){if(!live()||node?.nodeType!==1||node!==root&&!root.contains(node))return;adopt(node,isViewRoot(node));if(node===root)for(const child of root.children)adopt(child,isViewRoot(child));for(const child of node.querySelectorAll(selector))adopt(child);}
 const pending=new Set();
 function flush(){queued=false;if(!live())return;for(const node of pending)scan(node);pending.clear();}
 const observer=typeof MutationObserver==='function'?new MutationObserver(changes=>{
  for(const change of changes){if(change.type==='attributes')pending.add(change.target);else for(const node of change.addedNodes)if(node.nodeType===1)pending.add(node);}
  if(!queued&&pending.size){queued=true;queueMicrotask(flush);}
 }):null;
 set(root,'data-fy-view-contract','original-workspace-v1');
 scan(root);observer?.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['class','data-code','data-section']});
 function stop(){stopped=true;observer?.disconnect();pending.clear();}
 signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();
 return {scan:()=>scan(root),stop,inspect:()=>[...root.querySelectorAll('[data-fy-card-contract]')].map(node=>({
  id:node.dataset.fyCardId,kind:node.dataset.fyCardKind,contract:node.dataset.fyCardContract,
  evidenceOwner:node.dataset.fyCardEvidenceOwner,tag:node.localName,
  heading:node.querySelector('h2,h3,h4,summary')?.textContent?.trim()||node.getAttribute('aria-label')||null,
  details:node.querySelectorAll('details,button,a[href]').length
 }))};
}
