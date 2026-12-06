'use strict';
/**
 * Reject a quote response as redirected if its type is `opaqueredirect`,
 * `redirected` is true, its status is an integer from 300 through 399, or
 * its nonempty URL string differs from the requested URL by exact comparison.
 * A manual/no-follow request can still receive a redirected HTTP 200 from a
 * noncompliant transport or intermediary. Do not expose or fetch the reported
 * final URL.
 *
 * With a response and a nonempty request URL string, a missing, empty, or
 * matching response URL does not by itself trigger rejection. Without a response
 * or a nonempty request URL string, the check returns false without inspecting
 * redirect indicators. A false result is not proof that no redirect occurred
 * and does not authorize following one.
 */
function hasQuoteRedirect(response,requestedUrl){
 if(!response||typeof requestedUrl!=='string'||!requestedUrl)
  return false;
 if(response.type==='opaqueredirect'||response.redirected===true)
  return true;
 if(Number.isInteger(response.status)&&response.status>=300&&response.status<400)
  return true;
 return typeof response.url==='string'&&response.url.length>0&&
  response.url!==requestedUrl;
}
module.exports={hasQuoteRedirect};
