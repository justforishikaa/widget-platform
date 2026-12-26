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
let {p,context}=await account('owner');assert(await p.getByText(sentinel.name,{exact:true}).isVisible());assert(!(await p.getByText(otherSentinel.name,{exact:true}).count()));
const waitRow=async(name,type,user='owner')=>{let start=Date.now();while(Date.now()-start<6000){let r=[...rows.values()].find(r=>r.name===name&&r.user_id===user&&r.widget_type===type);if(r)return r;await new Promise(r=>setTimeout(r,20));}throw Error('Missing fixture row '+name+' ('+type+')')};
const waitNoRow=async(id)=>{let start=Date.now();while(Date.now()-start<5000){if(!rows.has(id))return;await new Promise(r=>setTimeout(r,20));}throw Error('Fixture not deleted '+id)};
const status=()=>p.locator('#status');
const results=[];
for(const type of TYPES){
 const name='QA '+type,renamed=name+' renamed';
 try{
  await p.goto(base+'#widget/'+type);await p.locator('#saveWidget').waitFor({state:'visible'});await p.locator('#inlineWidgetName').fill(name);await p.locator('#inlineWidgetName').press('Tab');
  const originalUrl=new URL(await p.locator('#url').inputValue());assert.equal(originalUrl.searchParams.get('type'),type);
  await p.locator('#saveWidget').click();await p.waitForFunction(()=>document.querySelector('#status').textContent==='Saved to cloud and verified.',{},{timeout:8000});
  let saved=await waitRow(name,type);const rowId=saved.id,clientId=saved.settings.clientId;
  await p.locator('#publicEmbed').uncheck();await p.locator('#copy').click();await p.waitForFunction(()=>document.querySelector('#status').textContent==='Private widget link copied.',{},{timeout:8000});assert.equal(await p.evaluate(()=>window.lastClipboard),'https://widget-studio.justforishikaa.workers.dev/#widget/'+clientId);
  await p.locator('#publicEmbed').check();await p.locator('#copy').click();await p.waitForFunction(()=>document.querySelector('#status').textContent==='Public Notion embed link copied.',{},{timeout:8000});const pub=new URL(await p.evaluate(()=>window.lastClipboard));assert.equal(pub.origin,'https://justforishikaa.github.io');assert.equal(pub.searchParams.get('type'),type);
  await p.locator('#publicEmbed').uncheck();
  await p.goto(base+'#saved');const row=p.locator('.saved-row').filter({hasText:name});await row.getByRole('button',{name:'Edit',exact:true}).click();await p.locator('#inlineWidgetName').waitFor({state:'visible'});assert.equal(await p.locator('#inlineWidgetName').inputValue(),name);assert.equal(new URL(await p.locator('#url').inputValue()).searchParams.get('type'),type);
  await p.locator('#surface').selectOption('dark');await p.locator('#saveWidget').click();await p.waitForFunction(()=>document.querySelector('#status').textContent==='Saved to cloud and verified.',{},{timeout:8000});assert.equal(new URL(rows.get(rowId).settings.url).searchParams.get('surface'),'dark');
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'mobile overflow in '+type);
  await p.goto(base+'#saved');const row2=p.locator('.saved-row').filter({hasText:name});p.once('dialog',d=>d.accept(renamed));await row2.getByRole('button',{name:'Rename',exact:true}).click();await waitRow(renamed,type);assert.equal(rows.get(rowId).name,renamed);
  await p.reload();await p.waitForFunction(()=>window.widgetAccountReady&&/cloud widget|No widgets/.test(window.widgetCloudStatus||''));assert(await p.getByText(renamed,{exact:true}).isVisible());p.once('dialog',d=>d.accept());await p.locator('.saved-row').filter({hasText:renamed}).getByRole('button',{name:'Delete',exact:true}).click();await waitNoRow(rowId);assert(!(await p.getByText(renamed,{exact:true}).count()));
  results.push({type,result:'PASS'});console.log('PASS',type,'Save/Edit/Rename/Delete/Private copy/Public copy/reload/mobile');
 }catch(e){results.push({type,result:'FAIL',error:String(e)});console.error('FAIL',type,String(e));await p.goto(base+'#saved');let matches=[...rows.values()].filter(r=>[name,renamed].includes(r.name)&&r.user_id==='owner');for(const r of matches){await p.reload();await p.waitForFunction(()=>window.widgetAccountReady&&/cloud widget|No widgets/.test(window.widgetCloudStatus||''));let row=p.locator('.saved-row').filter({hasText:r.name});if(await row.count()){p.once('dialog',d=>d.accept());await row.first().getByRole('button',{name:'Delete',exact:true}).click();await waitNoRow(r.id)}}}
}
assert.deepEqual(rows.get(sentinel.id),sentinel);assert.deepEqual(rows.get(otherSentinel.id),otherSentinel);
await p.locator('#theme').click();assert(await p.evaluate(()=>document.body.classList.contains('dark')));for(const route of ['widgets','saved','account','widget/countdown','icons','gif']){await p.goto(base+'#'+route);assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),route+' mobile overflow');assert(await p.evaluate(()=>document.body.classList.contains('dark')),route+' did not retain dark mode');}await p.locator('#theme').click();assert(!(await p.evaluate(()=>document.body.classList.contains('dark'))));
await p.goto(base+'#widget/quote');await p.locator('#publicEmbed').check();await p.goto(base+'#widget/countdown');console.log('PRIVACY cross-widget public opt-in remains enabled:',await p.locator('#publicEmbed').isChecked());
await p.goto(base+'#widget/'+sentinel.settings.clientId);await p.locator('#publicEmbed').uncheck();
await p.evaluate(()=>{window.widgetCloudFlush=()=>new Promise(r=>{window.finishFlush=r})});await p.locator('#copy').click();await p.waitForFunction(()=>!!window.finishFlush);await p.locator('#publicEmbed').check();await p.evaluate(()=>window.finishFlush(true));await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('copied'));console.log('PRIVACY checkbox race copied:',await p.evaluate(()=>window.lastClipboard));
await context.close();({p,context}=await account('other'));assert(await p.getByText(otherSentinel.name,{exact:true}).isVisible());assert(!(await p.getByText(sentinel.name,{exact:true}).count()));await context.close();
({p,context}=await account('owner'));assert(await p.getByText(sentinel.name,{exact:true}).isVisible());assert(!(await p.getByText(otherSentinel.name,{exact:true}).count()));await context.close();
console.log('PASS mock account fresh-context isolation and original fixture preserved');
console.log(JSON.stringify(results));if(process.env.QA_RESULTS)fs.writeFileSync(process.env.QA_RESULTS,JSON.stringify(results,null,2));if(results.some(x=>x.result!=='PASS'))process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await browser?.close();server?.close()});
