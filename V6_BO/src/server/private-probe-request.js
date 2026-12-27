'use strict';

// Share only the outstanding private test slot. Never lend an editor's
// response to another session, or retain the hook, credentials or payload.
const pending = new WeakSet();
function acquirePrivateProbe(scheduler) {
  if (pending.has(scheduler)) return null;
  pending.add(scheduler);
  let active=true;
  return () => {
    if (active) pending.delete(scheduler);
    active=false;
  };
}

// A private self-test is a real outbound action. Require one explicit
// confirmation. No URL credentials, payload, channel selection or retries.
function validPrivateProbe(body,params,token) {
  if(typeof body!=='string'||body.length>1024||typeof token!=='string'||!token||params.size!==0)return false;
  let input;
  try { input=JSON.parse(body); } catch { return false; }
  if (!input||typeof input!=='object'||Array.isArray(input)||
      !Object.hasOwn(input,'confirm')||input.confirm!==true||
      Object.keys(input).some(key=>!['token','confirm'].includes(key))||
      (Object.hasOwn(input,'token')&&input.token!==token))return false;
  // In this flat body a second key, including one spelled with JSON escapes,
  // cannot replace an earlier refusal or a conflicting principal.
  const keys=body.match(/"(?:[^"\\]|\\[\s\S])*"\s*:/g);
  return keys?.length===Object.keys(input).length;
}

module.exports={validPrivateProbe,acquirePrivateProbe};
