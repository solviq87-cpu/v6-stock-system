'use strict';
// Original rule fixture; the entire real evaluator is exercised, never a sender.
const test = require('node:test');
const assert = require('node:assert/strict');
const { fixture, NOW } = require('./helpers/push-rule-fixture');
const { evaluatePushRules, payloadDigest, ACTIVE_RESERVATION_CONTRACT_VERSION } = require('../src/core/push-rules');

function active(f, status = 'queued', change = {}) {
  const m = f.input.message, c = f.input.context;
  const row = f.delivery({messageId:m.id, eventVersion:m.eventVersion, change:m.change, status, ...change});
  c.previousDeliveries.push(row);
  const binding = {contractVersion:1,ruleSetVersion:'2026-11-30.2',messageId:m.id,eventId:m.eventId,
    eventVersion:m.eventVersion,userId:c.userId,accountId:c.accountId??null,change:m.change,
    systemId:c.systemId??null,channelVisibility:c.channel.visibility,channelOwnerId:c.channel.ownerId??null,
    payloadDigest:payloadDigest(f.input),projectedStatus:status,checkedAt:NOW};
  const proof = {...binding,reservationId:'original-reservation',claimId:'fenced-owner',sequence:status==='queued'?1:2,
    reservedAt:m.generatedAt,leaseUntil:NOW+1000,rawStatus:status==='queued'?'queued':'sending',
    durable:true,exclusiveClaim:true,transportStarted:false,receiptState:'not-attempted'};
  // Synthetic proof only. Do not install this fixture as the production resolver.
  f.options.verifyActiveReservation = request => {
    assert.deepEqual(request,binding); return proof;
  };
  return {proof,row};
}
const decision = f => evaluatePushRules(f.input,f.options);
const denied = (f,code='DUPLICATE_EVENT_VERSION') => {
  const r=decision(f); assert.equal(r.decision,'deny',JSON.stringify(r.reasons)); assert.ok(r.reasons.some(x=>x.code===code),JSON.stringify(r.reasons));
};
const allowed = f => {
  const r=decision(f); assert.equal(r.decision,'allow',JSON.stringify(r.reasons));
  assert.equal(r.canExecute,false); assert.equal(r.deliveryVerified,false); assert.equal(r.requiresFinalRecheck,true);
};
test('H01 exports a separate contract version, without replacing the catalog',()=>assert.equal(ACTIVE_RESERVATION_CONTRACT_VERSION,1));
test('initial decision unchanged; exact owned queued reservation can continue full review',()=>{
  const f=fixture(); allowed(f); active(f); const original=structuredClone(f.input.context.previousDeliveries); allowed(f);
  assert.deepEqual(f.input.context.previousDeliveries,original);
});
test('raw sending may continue only with an owned pre-transport claim; projected unknown remains unchanged',()=>{
  const f=fixture(); active(f,'unknown'); allowed(f); assert.equal(f.input.context.previousDeliveries[0].status,'unknown');
});
for(const status of ['queued','unknown','accepted','receiver-confirmed']) test('no verifier leaves '+status+' occupied',()=>{
  const f=fixture(); active(f,status); delete f.options.verifyActiveReservation; denied(f);
});
for(const status of ['accepted','receiver-confirmed']) test('even a proof does not release '+status,()=>{
  const f=fixture(); active(f,status); denied(f);
});
for(const [key,value] of Object.entries({messageId:'other',eventId:'other',eventVersion:2,userId:'other',accountId:'other',change:'update',
  systemId:'other',channelVisibility:'public',channelOwnerId:'other',payloadDigest:'0'.repeat(64),projectedStatus:'accepted',checkedAt:NOW-1,contractVersion:2,ruleSetVersion:'wrong',reservationId:'',claimId:'',
  sequence:0,reservedAt:NOW-10000,leaseUntil:NOW,rawStatus:'unknown',durable:false,exclusiveClaim:false,transportStarted:true,receiptState:'unknown'}))
  test('mismatched/unsafe proof rejects '+key,()=>{const f=fixture(); const {proof}=active(f); proof[key]=value; denied(f);});
for(const key of ['transportStarted','exclusiveClaim','durable','claimId','payloadDigest']) test('absent proof field denies '+key,()=>{
  const f=fixture(); const {proof}=active(f); delete proof[key]; denied(f);
});
test('raw unknown is not sending',()=>{const f=fixture(); const {proof}=active(f,'unknown'); proof.rawStatus='unknown'; denied(f);});
test('sending sequence cannot be first',()=>{const f=fixture(); const {proof}=active(f,'unknown'); proof.sequence=1; denied(f);});
test('throwing, async or boolean-only verifier never grants approval',()=>{
  for(const verifier of [()=>{throw Error('unavailable');},async()=>true,()=>true,()=>null]){const f=fixture(); active(f); f.options.verifyActiveReservation=verifier; denied(f);}
});
test('client-supplied proof in context cannot replace server verifier',()=>{
  const f=fixture(); const {proof}=active(f); delete f.options.verifyActiveReservation; f.input.context.activeReservation=proof; denied(f);
});
test('same event version but different message remains duplicate',()=>{const f=fixture(); active(f,'queued',{messageId:'other'}); denied(f);});
test('second same-version row, even rejected, prevents continuation',()=>{
  const f=fixture(); active(f); f.input.context.previousDeliveries.push(f.delivery({status:'rejected'})); denied(f);
});
test('higher occupied version still supersedes active claim',()=>{
  const f=fixture(); active(f); f.input.context.previousDeliveries.push(f.delivery({eventVersion:2})); denied(f,'SUPERSEDED_EVENT_VERSION');
});
test('new message body requires new original approval and cannot reuse old payload binding',()=>{
  const f=fixture(); active(f); f.input.message.text+=' 已发生变化。'; f.seal(); denied(f);
});
test('explicit user revocation still blocks active claim',()=>{
  const f=fixture(); active(f); f.input.context.authorized=false; assert.notEqual(decision(f).decision,'allow');
});
test('revoked event still blocks active claim',()=>{const f=fixture(); active(f); f.input.context.eventState='revoked'; denied(f,'EVENT_REVOKED');});
test('correction must still link the actual earlier delivery',()=>{
  const f=fixture('A06.01'); active(f); allowed(f);
  f.input.context.previousDeliveries.shift(); assert.notEqual(decision(f).decision,'allow');
});

test('fixture-only proof is rejected',()=>{const f=fixture();const {proof}=active(f);proof.fixtureOnly=true;denied(f);});
test('accessor on attestation does not count as original durable data',()=>{const f=fixture();const {proof}=active(f);Object.defineProperty(proof,'transportStarted',{get:()=>false,enumerable:true});denied(f);});
test('prototype-provided claim is rejected',()=>{const f=fixture();const {proof}=active(f);delete proof.exclusiveClaim;Object.setPrototypeOf(proof,{exclusiveClaim:true});denied(f);});
test('queued reservation must retain original first sequence',()=>{const f=fixture();const {proof}=active(f);proof.sequence=2;denied(f);});
