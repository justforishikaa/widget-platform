import editor from './index.html';

const SUPABASE = 'https://aypsguvpxjdclgoyogph.supabase.co';
const PUBLIC_KEY = 'sb_publishable_l8UTOrV6H_gmYw-paeaDNA_GwP4uGjN';
const COOKIE = '__Host-widget-studio';
const bridge = `setTimeout(async()=>{try{if(s?.access_token){const r=await fetch('/__session',{method:'POST',headers:{Authorization:'Bearer '+s.access_token}});if(r.status===401||r.status===403){await fetch('/__session',{method:'DELETE'});location.replace(location.pathname)}}else if(event==='SIGNED_OUT'){await fetch('/__session',{method:'DELETE'});location.replace(location.pathname)}}catch{}},0);`;
const hook = 'db.auth.onAuthStateChange((event,s)=>{session=s;';
const privateEditor = editor.includes(hook) ? editor.replace(hook,hook+bridge) : null;

function headers(extra={}) {
  return {'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"frame-ancestors 'none'",'X-Robots-Tag':'noindex, nofollow', ...extra};
}
function html(body,status=200,extra={}) {return new Response(body,{status,headers:headers({'Content-Type':'text/html; charset=utf-8',...extra})});}
function json(body,status=200,extra={}) {return new Response(JSON.stringify(body),{status,headers:headers({'Content-Type':'application/json; charset=utf-8',...extra})});}
function cookie(token='',age=0) {return COOKIE+'='+token+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+age;}
function getCookie(req) {
  const match=(req.headers.get('Cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(COOKIE+'='));
  return match?.slice(COOKIE.length+1)||'';
}
function tokenAge(token) {
  try {const part=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');const claims=JSON.parse(atob(part));return Math.max(0,Math.min(3600,Math.floor(claims.exp-Date.now()/1000)));}catch{return 0;}
}
function validTokenShape(token) {
  return !!token&&token.length<=3800&&/^[-_a-zA-Z0-9]+\.[-_a-zA-Z0-9]+\.[-_a-zA-Z0-9]+$/.test(token);
}
// Before authentication, a JWT claim is not trustworthy and an attacker can rotate tokens.
// The edge-provided address is the only stable client identity available here. Do not use
// client-supplied forwarding headers or store raw bearer tokens in the rate-limit counter.
async function authRateStatus(req,limiter) {
  const key='widget-studio:'+(req.headers.get('CF-Connecting-IP')?.trim()||'unknown-client');
  try {
    const result=await limiter.limit({key});
    return result?.success===true?200:result?.success===false?429:503;
  }catch{return 503;}
}
function rateResponse(status,head=false) {
  const error=status===429?'Too many authentication requests. Please wait a minute and retry.':'Authentication temporarily unavailable. Please try again.';
  return head?new Response(null,{status,headers:headers({'Retry-After':'60','Content-Type':'application/json; charset=utf-8'})}):json({error},status,{'Retry-After':'60'});
}
async function authorize(token,env) {
  if(!validTokenShape(token))return 401;
  const allowed=new Set(String(env.AUTHORIZED_EMAILS||'').split(/[,\n]/).map(v=>v.trim().toLowerCase()).filter(Boolean));
  if(!allowed.size)return 403;
  try{
    const response=await fetch(SUPABASE+'/auth/v1/user',{headers:{apikey:PUBLIC_KEY,Authorization:'Bearer '+token},redirect:'error'});
    if(response.status===401||response.status===403)return 401;
    if(!response.ok)return 503;
    const user=await response.json();
    if(!user?.id||!user.email_confirmed_at||typeof user.email!=='string'||!allowed.has(user.email.toLowerCase()))return 403;
    return tokenAge(token)>0?200:401;
  }catch{return 503;}
}
const login = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Widget Studio · Private</title><style>
*{box-sizing:border-box}body{margin:0;background:#f5f4f2;color:#232323;font:15px system-ui;min-height:100vh;display:grid;place-items:center;padding:20px}main{background:white;max-width:420px;width:100%;border:1px solid #e2dfdb;border-radius:22px;padding:36px;box-shadow:0 18px 80px #00000012}h1{font:500 36px Georgia;margin:0 0 8px}p{color:#666;line-height:1.5}label{display:block;margin:14px 0 6px}input,button{font:inherit;width:100%;padding:12px 14px;border:1px solid #d5d3cf;border-radius:10px}button{cursor:pointer;margin:8px 0;background:#fff;color:#222}button.primary{background:#262626;color:white}button:disabled{opacity:.6;cursor:wait}small{display:block;color:#777}#status{min-height:23px;color:#a53a36}hr{border:none;border-top:1px solid #e6e4e1;margin:18px 0}[hidden]{display:none!important}</style>
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script></head><body><main><small>PRIVATE WORKSPACE</small><h1>Widget Studio</h1><p>Sign in with your authorized account to continue.</p><section id="normal"><button id="google">Continue with Google</button><hr><form id="emailform"><label for="email">Email</label><input id="email" type="email" autocomplete="email" required><label for="password">Password</label><input id="password" type="password" autocomplete="current-password" required><button class="primary" type="submit">Sign in</button></form><button id="forgot">Forgot password?</button></section><form id="reset" hidden><label for="nextpw">New password</label><input id="nextpw" type="password" minlength="8" autocomplete="new-password" required><button class="primary">Update password</button></form><p id="status" role="status"></p></main><script>
const db=window.supabase.createClient('${SUPABASE}','${PUBLIC_KEY}');
const $=s=>document.getElementById(s), status=t=>{$('status').textContent=t;};
let busy=false,recovering=new URLSearchParams(location.hash.slice(1)).get('type')==='recovery';
const showRecovery=()=>{recovering=true;$('normal').hidden=true;$('reset').hidden=false;status('Choose a new password.');};
const redirectTo=location.origin+location.pathname;
async function establish(session){if(!session||busy||recovering)return;busy=true;status('Verifying your account…');try{const r=await fetch('/__session',{method:'POST',headers:{Authorization:'Bearer '+session.access_token}});if(r.ok){const url=new URL(location.href);for(const k of ['code','error','error_code','error_description'])url.searchParams.delete(k);if(url.hash.includes('access_token=')||url.hash.includes('error=')||url.hash.includes('type=recovery'))url.hash='';history.replaceState(null,'',url);location.reload();return;}if(r.status===403){status('This account is not authorized. Sign in with an approved account.');await db.auth.signOut();}else if(r.status===401){status('Session expired. Please sign in again.');await db.auth.signOut();}else if(r.status===429)status('Too many authentication requests. Please wait a minute and try again.');else status('Authentication service is temporarily unavailable. Try again.');}catch{status('Unable to connect. Try again.');}finally{busy=false;}}
db.auth.onAuthStateChange((event,session)=>setTimeout(()=>{if(event==='PASSWORD_RECOVERY')showRecovery();else if(session&&!recovering)establish(session);},0));
if(recovering)showRecovery();
db.auth.getSession().then(({data})=>{if(data.session&&!recovering)establish(data.session);});
$('google').onclick=async()=>{const {error}=await db.auth.signInWithOAuth({provider:'google',options:{redirectTo}});if(error)status(error.message);};
$('emailform').onsubmit=async e=>{e.preventDefault();const {data,error}=await db.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)status(error.message);else establish(data.session);};
$('forgot').onclick=async()=>{const email=$('email').value.trim();if(!email){status('Enter your email first.');return;}const {error}=await db.auth.resetPasswordForEmail(email,{redirectTo});status(error?error.message:'Check your email for a reset link.');};
$('reset').onsubmit=async e=>{e.preventDefault();const {error}=await db.auth.updateUser({password:$('nextpw').value});if(error){status(error.message);return;}recovering=false;const {data}=await db.auth.getSession();establish(data.session);};
</script></body></html>`;

export default {
  async fetch(req,env) {
    const url=new URL(req.url);
    if(url.pathname==='/__session'){
      if(req.headers.get('Origin')!==url.origin)return json({error:'Forbidden'},403);
      if(req.method==='DELETE')return new Response(null,{status:204,headers:headers({'Set-Cookie':cookie()})});
      if(req.method!=='POST')return json({error:'Method not allowed'},405);
      const rate=await authRateStatus(req,env.SESSION_RATE_LIMITER);
      if(rate!==200)return rateResponse(rate);
      const token=(req.headers.get('Authorization')||'').replace(/^Bearer /,'');
      const result=await authorize(token,env);
      if(result!==200)return json({error:result===503?'Unavailable':'Not authorized'},result,{'Set-Cookie':cookie()});
      return new Response(null,{status:204,headers:headers({'Set-Cookie':cookie(token,tokenAge(token))})});
    }
    if(!['/','/index.html','/widget-platform/'].includes(url.pathname))return new Response('Not found',{status:404,headers:headers()});
    if(!['GET','HEAD'].includes(req.method))return new Response('Method not allowed',{status:405,headers:headers()});
    const token=getCookie(req);
    // Forged cookie-shaped tokens can also reach upstream auth on page routes. Keep a
    // separate, more generous budget for page loads; public gates never consume it.
    if(validTokenShape(token)){
      const rate=await authRateStatus(req,env.PAGE_AUTH_RATE_LIMITER);
      if(rate!==200)return rateResponse(rate,req.method==='HEAD');
    }
    const result=await authorize(token,env);
    if(result===200&&privateEditor)return html(req.method==='HEAD'?null:privateEditor);
    if(result===200&&!privateEditor)return json({error:'Editor not available'},503);
    if(result===503)return html(req.method==='HEAD'?null:login,503);
    return html(req.method==='HEAD'?null:login,200,{'Set-Cookie':cookie()});
  }
};
