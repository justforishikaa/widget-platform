const fs=require('node:fs'), http=require('node:http'), assert=require('node:assert/strict');
const {chromium}=require('playwright');
let chromiumPackage;try{chromiumPackage=require('@sparticuz/chromium').default}catch{};
const source=fs.readFileSync(process.env.QA_SOURCE||process.argv[2]||require('node:path').join(__dirname,'../index.html'),'utf8');
const TYPES=['analog','digital','flip','world','photo','outline','bold','serif','dot','quote','progress','counter','countdown','gallery','button','timer','habit','calculator','reading','moon','ambient','weather','music','weekly','study','todo','stopwatch','calendar','links','flashcards'];
const rows=new Map(),favorites=new Map();
let browser, base, server;
const sent=[];
function sessionMock(user){
 const getUser=()=>({id:user,email:user+'@example.test',user_metadata:{full_name:user}});
 const api=async(op,values={})=>fetch('/mock',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({op,user,...values})}).then(r=>r.json());
 const db={auth:{onAuthStateChange(cb){setTimeout(()=>cb('INITIAL_SESSION',{user:getUser()}),0)},getUser:async()=>({data:{user:getUser()}})},from(table){
   if(table==='widget_studio_display_names')return{select:()=>({maybeSingle:async()=>({data:{display_name:user},error:null})})};
   if(table==='icon_favorites')return {select:()=>({eq:(k,u)=>api('favorite-list',{u})}),upsert:row=>api('favorite-add',{row}),delete:()=>({eq:(k,u)=>({eq:(k,id)=>api('favorite-remove',{u,id})})})};
   if(table!=='saved_widgets')throw Error('Unexpected mock table '+table);
   return{select:()=>({eq:(k,u)=>api('select',{u})}),upsert:(row)=>api('upsert',{row}),delete:()=>({eq:(k,id)=>({eq:(k,u)=>api('delete',{id,u})})})};
 }};
 window.supabase={createClient:()=>db};
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.lastClipboard=text},readText:async()=>window.lastClipboard}});
}
(async()=>{
server=http.createServer((req,res)=>{
 if(req.url==='/mock'){
   let body='';req.on('data',x=>body+=x);req.on('end',()=>{
     const d=JSON.parse(body);let result={error:null};
     if(d.op==='favorite-list'&&d.u===d.user){result.data=[...(favorites.get(d.user)||[])].map(icon_id=>({icon_id}));}
     else if(d.op==='favorite-add'&&d.row.user_id===d.user){if(!favorites.has(d.user))favorites.set(d.user,new Set());favorites.get(d.user).add(d.row.icon_id);}
     else if(d.op==='favorite-remove'&&d.u===d.user){favorites.get(d.user)?.delete(d.id);}
     else if(d.op==='select'&&d.u===d.user)result.data=[...rows.values()].filter(r=>r.user_id===d.user);
     else if(d.op==='upsert'&&d.row.user_id===d.user&&(!rows.has(d.row.id)||rows.get(d.row.id).user_id===d.user))rows.set(d.row.id,d.row);
     else if(d.op==='delete'&&d.u===d.user&&rows.get(d.id)?.user_id===d.user)rows.delete(d.id);
     else if(d.op!=='delete')result.error={message:'Isolated fixture rejected cross-account operation'};
     res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(result));
   });return;
 }
 res.writeHead(200,{'content-type':'text/html'});res.end(source);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port+'/';
const sentinel={id:'sentinel-countdown',name:'Original countdown fixture',user_id:'owner',widget_type:'countdown',settings:{clientId:'original-countdown',url:base+'?embed=1&type=countdown&target=2028-01-01'}};rows.set(sentinel.id,sentinel);
const otherSentinel={id:'other-sentinel',name:'Other account secret fixture',user_id:'other',widget_type:'quote',settings:{clientId:'other-original',url:base+'?embed=1&type=quote&text=private-other'}};rows.set(otherSentinel.id,otherSentinel);
browser=await chromium.launch(chromiumPackage?{headless:true,executablePath:await chromiumPackage.executablePath(),args:chromiumPackage.args}:{headless:true});
async function account(user,viewport={width:375,height:812}){
 const context=await browser.newContext({viewport});
 await context.addInitScript(sessionMock,user);
 await context.route('**/*',r=>{let u=r.request().url();if(u.startsWith(base))return r.continue();if(u.includes('open-meteo.com'))return r.fulfill({json:u.includes('geocoding')?{results:[{name:'Test City',country:'India',latitude:23,longitude:77}]}:{current:{temperature_2m:25,weather_code:0,relative_humidity_2m:50},daily:{time:['2026-12-26'],weather_code:[0],temperature_2m_max:[20],temperature_2m_min:[30]}}});return r.abort()});
 const p=await context.newPage();p.on('pageerror',e=>console.log('PAGEERROR',String(e)));await p.goto(base+'#saved');await p.waitForFunction(()=>window.widgetAccountReady&&/cloud widget|No widgets/.test(window.widgetCloudStatus||''));return {context,p};
}

const {p,context}=await account('owner');await p.goto(base+'#icons');await p.locator('.icon-studio-grid button').first().waitFor({state:'visible'});const id=await p.locator('.icon-studio-grid button').first().getAttribute('title');await p.locator('.icon-studio-grid button').first().click();
await p.getByRole('button',{name:'Add to cloud favorites',exact:true}).click();await p.getByRole('button',{name:'Remove from cloud favorites',exact:true}).waitFor();assert(favorites.get('owner').has(id));
await p.goto(base+'#saved');await p.goto(base+'#icons');await p.getByRole('button',{name:'Cloud favorites',exact:true}).click();await p.waitForFunction(id=>[...document.querySelectorAll('.icon-studio-grid button')].some(b=>b.title===id),id);await p.locator('.icon-studio-grid button').first().click();await p.getByRole('button',{name:'★ Remove favorite',exact:true}).click();await p.getByRole('button',{name:'☆ Add favorite',exact:true}).waitFor();assert(!favorites.get('owner').has(id));console.log('PASS cloud favorite Add/List/Remove actual app via mock gateway');
await p.getByRole('link',{name:'GIF Maker',exact:true}).click();await p.getByLabel('Photos or one video').waitFor({state:'visible',timeout:10000});assert(await p.getByLabel('Photos or one video').isVisible());assert.equal(await p.getByRole('link',{name:'GIPHY Studio',exact:true}).first().getAttribute('href'),'https://giphy.com/');assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));console.log('PASS GIF Maker nav, GIPHY URL, mobile overflow check');
await context.close();
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await browser?.close();server?.close()});
