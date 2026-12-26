const fs=require('node:fs'), http=require('node:http'), assert=require('node:assert/strict');
const {chromium}=require('playwright');
let chromiumPackage;try{chromiumPackage=require('@sparticuz/chromium').default}catch{};
const source=fs.readFileSync(process.env.QA_SOURCE||process.argv[2]||require('node:path').join(__dirname,'../index.html'),'utf8');
const TYPES=['analog','digital','flip','world','photo','outline','bold','serif','dot','quote','progress','counter','countdown','gallery','button','timer','habit','calculator','reading','moon','ambient','weather','music','weekly','study','todo','stopwatch','calendar','links','flashcards'];
const rows=new Map();
let browser, base, server;
const sent=[];
function sessionMock(user){
 const getUser=()=>({id:user,email:user+'@example.test',user_metadata:{full_name:user}});
 const api=async(op,values={})=>fetch('/mock',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({op,user,...values})}).then(r=>r.json());
 const db={auth:{onAuthStateChange(cb){setTimeout(()=>cb('INITIAL_SESSION',{user:getUser()}),0)},getUser:async()=>({data:{user:getUser()}})},from(table){
   if(table==='widget_studio_display_names')return{select:()=>({maybeSingle:async()=>({data:{display_name:user},error:null})})};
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
     if(d.op==='select'&&d.u===d.user)result.data=[...rows.values()].filter(r=>r.user_id===d.user);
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

const {p,context}=await account('owner');const checks=[];
for(const width of [320,375,390,768,1280]){await p.setViewportSize({width,height:812});for(const route of ['widgets','saved','account','widget/analog','widget/countdown','widget/gallery','icons','gif']){await p.goto(base+'#'+route);await p.waitForTimeout(40);const bounds=await p.evaluate(()=>({doc:document.documentElement.scrollWidth,screen:innerWidth,nav:document.querySelector('header').scrollWidth}));checks.push({width,route,...bounds,pass:bounds.doc<=width+2});}}
const failures=checks.filter(x=>!x.pass);console.log('responsive checks:',checks.length,'failures:',JSON.stringify(failures));await p.locator('#theme').click();await p.setViewportSize({width:320,height:812});for(const route of ['widgets','account','icons','gif','widget/gallery']){await p.goto(base+'#'+route);assert(await p.evaluate(()=>document.body.classList.contains('dark')));assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2))}
await context.close();if(failures.length)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await browser?.close();server?.close()});
