import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const origin='https://widget-test.example';
const editor=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const code=fs.readFileSync(new URL('../worker.mjs',import.meta.url),'utf8').replace("import editor from './index.html';",'const editor='+JSON.stringify(editor)+';');
const worker=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default;
const config=JSON.parse(fs.readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'));
const settings=Object.fromEntries(config.ratelimits.map(r=>[r.name,r]));
assert.equal(new Set(config.ratelimits.map(r=>r.namespace_id)).size,2);
assert.deepEqual(settings.SESSION_RATE_LIMITER.simple,{limit:30,period:60});
assert.deepEqual(settings.PAGE_AUTH_RATE_LIMITER.simple,{limit:120,period:60});
assert.equal(config.workers_dev,true);assert.equal(config.preview_urls,false);
function limiter(n) {
  const counts=new Map(),keys=[];
  return {counts,keys,async limit({key}){keys.push(key);const count=(counts.get(key)||0)+1;counts.set(key,count);return {success:count<=n};}};
}
function fixture() {
  return {AUTHORIZED_EMAILS:'owner@example.com,partner@example.com',
    SESSION_RATE_LIMITER:limiter(settings.SESSION_RATE_LIMITER.simple.limit),
    PAGE_AUTH_RATE_LIMITER:limiter(settings.PAGE_AUTH_RATE_LIMITER.simple.limit)};
}
const env=fixture();
const token=(id,exp=Math.floor(Date.now()/1000)+3600)=>Buffer.from('{}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:id,exp})).toString('base64url')+'.test';
const tokens={owner:token('owner'),partner:token('partner'),stranger:token('stranger'),unverified:token('unverified'),expired:token('owner',1)};
const users={owner:{id:'1',email:'owner@example.com',email_confirmed_at:'now'},partner:{id:'2',email:'partner@example.com',email_confirmed_at:'now'},stranger:{id:'3',email:'stranger@example.com',email_confirmed_at:'now'},unverified:{id:'4',email:'owner@example.com',email_confirmed_at:null}};
let upstreamCalls=0;
globalThis.fetch=async (_url,options)=>{upstreamCalls++;const t=options.headers.Authorization.slice(7), match=Object.entries(tokens).find(([k,v])=>v===t)?.[0];return match&&users[match]?Response.json(users[match]):new Response(null,{status:401});};
const request=(path='/',options={})=>new Request(origin+path,options);
const post=(t,requestOrigin=origin,ip='192.0.2.1',forwarded='192.0.2.2')=>request('/__session',{method:'POST',headers:{Origin:requestOrigin,Authorization:'Bearer '+t,'CF-Connecting-IP':ip,'X-Forwarded-For':forwarded}});
const page=(t,ip='192.0.2.1',method='GET')=>request('/',{method,headers:{Cookie:'__Host-widget-studio='+t,'CF-Connecting-IP':ip}});
const noEditor=async(r)=>{const html=await r.text();assert(!html.includes('function loadWidgets()'));assert(!html.includes('privateNameUser'));return html;};
let r=await worker.fetch(request(),env);assert.equal(r.status,200);const gate=await noEditor(r);assert(gate.includes('PRIVATE WORKSPACE'));for (const m of gate.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))if(!/\bsrc=/.test(m[1]))new vm.Script(m[2]);
await noEditor(await worker.fetch(request('/?embed=1'),env));await noEditor(await worker.fetch(request('/index.html'),env));assert.equal((await worker.fetch(request('/worker.mjs'),env)).status,404);
assert.equal((await worker.fetch(post(tokens.owner,'https://evil.example'),env)).status,403);
assert.equal((await worker.fetch(post(tokens.owner),{...env,AUTHORIZED_EMAILS:''})).status,403);
assert.equal((await worker.fetch(post(tokens.stranger),env)).status,403);
assert.equal((await worker.fetch(post(tokens.unverified),env)).status,403);
assert.equal((await worker.fetch(post(tokens.expired),env)).status,401);
assert.equal((await worker.fetch(post('not.a.token'),env)).status,401);
for(const key of ['owner','partner']){
 r=await worker.fetch(post(tokens[key]),env);assert.equal(r.status,204);
 const cookie=r.headers.get('set-cookie');assert(cookie.includes('HttpOnly')&&cookie.includes('Secure')&&cookie.includes('SameSite=Lax'));
 r=await worker.fetch(request('/',{headers:{Cookie:cookie.split(';')[0]}}),env);assert.equal(r.status,200);const h=await r.text();assert(h.includes('function loadWidgets()'));assert(h.includes("fetch('/__session'"));for(const m of h.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))if(!/\bsrc=/.test(m[1]))new vm.Script(m[2]);assert.equal(r.headers.get('cache-control'),'private, no-store');
}
r=await worker.fetch(request('/__session',{method:'DELETE',headers:{Origin:origin}}),env);assert.equal(r.status,204);assert(r.headers.get('set-cookie').includes('Max-Age=0'));
await noEditor(await worker.fetch(request('/',{headers:{Cookie:'__Host-widget-studio='+tokens.stranger}}),env));
console.log('Private Worker tests passed: signed-out, direct embed, unauthorised, unverified, expired, invalid, cross-origin, missing allowlist, two approved data sessions, logout, syntax and no-cache.');


// Fresh deterministic fixture. Upstream is mocked; these tests do not generate real traffic.
const abuse=fixture();
const assertThrottled=r=>{
  assert.equal(r.status,429);
  assert.equal(r.headers.get('retry-after'),'60');
  assert.equal(r.headers.get('set-cookie'),null);
  assert.equal(r.headers.get('cache-control'),'private, no-store');
};
const assertUnavailable=r=>{
  assert.equal(r.status,503);
  assert.equal(r.headers.get('set-cookie'),null);
  assert.equal(r.headers.get('retry-after'),'60');
};
const before=upstreamCalls;
for(let i=0;i<30;i++)assert.equal((await worker.fetch(post('bogus.claim.'+i),abuse)).status,401);
assert.equal(upstreamCalls-before,30);
const saturated=upstreamCalls;
// Changing the token/JWT claim or untrusted X-Forwarded-For does not evade the budget.
assertThrottled(await worker.fetch(post(tokens.owner,origin,'192.0.2.1','203.0.113.20'),abuse));
assert.equal(upstreamCalls,saturated);
assert.equal(abuse.SESSION_RATE_LIMITER.keys.at(-1),'widget-studio:192.0.2.1');
// No cookie deletion or upstream call for blocked sessions; legitimate separate IP can sign in.
assert.equal((await worker.fetch(post(tokens.partner,origin,'192.0.2.3'),abuse)).status,204);
assert.equal(upstreamCalls,saturated+1);
const beforeCrossOrigin=abuse.SESSION_RATE_LIMITER.keys.length;
assert.equal((await worker.fetch(post(tokens.owner,'https://evil.example'),abuse)).status,403);
assert.equal((await worker.fetch(request('/__session',{method:'GET',headers:{Origin:origin}}),abuse)).status,405);
assert.equal((await worker.fetch(request('/__session',{method:'DELETE',headers:{Origin:origin}}),abuse)).status,204);
assert.equal(abuse.SESSION_RATE_LIMITER.keys.length,beforeCrossOrigin);

// Anonymous gate, monitoring and malformed cookies consume no page auth budget.
const beforeAnon=abuse.PAGE_AUTH_RATE_LIMITER.keys.length;
assert.equal((await worker.fetch(request(),abuse)).status,200);
assert.equal((await worker.fetch(request('/?embed=1'),abuse)).status,200);
assert.equal((await worker.fetch(page('malformed'),abuse)).status,200);
assert.equal(abuse.PAGE_AUTH_RATE_LIMITER.keys.length,beforeAnon);
const beforePage=upstreamCalls;
for(let i=0;i<120;i++)assert.equal((await worker.fetch(page('bogus.claim.'+i),abuse)).status,200);
assert.equal(upstreamCalls-beforePage,120);
const afterPage=upstreamCalls;
assertThrottled(await worker.fetch(page(tokens.owner),abuse));
const head=await worker.fetch(page(tokens.owner,'192.0.2.1','HEAD'),abuse);
assertThrottled(head);assert.equal(await head.text(),'');
assert.equal(upstreamCalls,afterPage);
const separate=await worker.fetch(page(tokens.partner,'192.0.2.3'),abuse);
assert.equal(separate.status,200);assert((await separate.text()).includes('function loadWidgets()'));
assert.equal((await worker.fetch(request(),abuse)).status,200);
// Exhausting the page budget does not exhaust logout or other clients' session budget.
assert.equal((await worker.fetch(request('/__session',{method:'DELETE',headers:{Origin:origin}}),abuse)).status,204);
assert.equal((await worker.fetch(post(tokens.owner,origin,'192.0.2.3'),abuse)).status,204);
// Test fail-closed only for upstream-auth paths; no stale cookie clearing or upstream requests.
const outage=upstreamCalls;
for(const binding of [undefined,{async limit(){throw new Error('fixture unavailable');}},{async limit(){return {};}}]){
  const broken={...fixture(),SESSION_RATE_LIMITER:binding,PAGE_AUTH_RATE_LIMITER:binding};
  assertUnavailable(await worker.fetch(post(tokens.owner),broken));
  assertUnavailable(await worker.fetch(page(tokens.owner),broken));
  assert.equal((await worker.fetch(request(),broken)).status,200);
  assert.equal((await worker.fetch(request('/__session',{method:'DELETE',headers:{Origin:origin}}),broken)).status,204);
}
assert.equal(upstreamCalls,outage);
console.log('Rate-limiting regressions passed: exact thresholds, independent clients/budgets, no upstream auth calls after throttle, no cookie mutation, spoofed forwarding ignored, HEAD, public gate/monitor, logout, binding failures.');
