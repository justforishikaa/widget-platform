const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
(async()=>{
  const source=fs.readFileSync(path.resolve(__dirname,'../legacy/index.html'),'utf8');
  const server=http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/html'});res.end(source)});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port+'/';
  const url=(type,params={})=>base+'?'+new URLSearchParams({embed:'1',type,...params});
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:375,height:700}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const intercept=async r=>{const u=r.request().url();
      if(u.startsWith(base))return r.continue();
      if(u.includes('open-meteo.com'))return r.fulfill({json:u.includes('geocoding')?{results:[{name:'Test City',country:'India',latitude:23,longitude:77}]}:{current:{temperature_2m:25,weather_code:0,relative_humidity_2m:50},daily:{time:['2026-12-26'],weather_code:[0],temperature_2m_min:[20],temperature_2m_max:[30]}}});
      if(u==='https://example.com/public.png')return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>'});
      return r.abort();
    };
    await page.route('**/*',intercept);
    for(const route of ['', '#widgets','#account','#saved','#icons']){await page.goto(base+route);assert(await page.getByText('The editor is now private.').isVisible());assert(await page.locator('#renderer').isHidden());}
    for(const type of ['analog','digital','flip','world','photo','outline','bold','serif','dot']){
      await page.goto(url(type));await page.locator('.preview').waitFor({state:'visible'});await page.locator(type==='analog'?'#clock':'#readout').waitFor({state:'visible'});console.log('Clock render:',type);
    }
    for(const type of ['quote','progress','counter','countdown','gallery','button','timer','habit','calculator','reading','moon','ambient','weather','music','weekly','study','todo','stopwatch','calendar','links','flashcards']){
      let params={frameCorners:'Rounded',frameSpacing:'Comfortable',frameFont:'Serif'};
      if(type==='flashcards')params.items='Question A | Answer A; Question B | Answer B';
      if(type==='gallery')params.photos='https://example.com/public.png';
      if(type==='music')params.url='https://open.spotify.com/track/123abc';
      await page.goto(url(type,params));await page.locator('#extra .tool-value').waitFor({state:'visible',timeout:8000});
      assert.equal(await page.locator('.preview').evaluate(e=>e.style.borderRadius),'24px',type);
      assert.equal(await page.locator('#extra').evaluate(e=>e.style.padding),'12px',type);
      console.log('Tool render:',type);
    }
    await page.goto(url('flashcards',{items:'Q | A'}));await page.getByRole('button',{name:'Flip',exact:true}).click();assert.match(await page.locator('#extra').innerText(),/A/);
    await page.goto(url('todo',{items:'Test task'}));await page.locator('#extra input[type=checkbox]').check();await page.reload();assert(await page.locator('#extra input[type=checkbox]').isChecked());
    await page.goto(url('gallery',{photos:'private-image:11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.png'}));assert(await page.getByText('This widget contains private content. Open it in your private Widget Studio.').isVisible());assert.equal(await page.locator('#extra img').count(),0);
    await page.goto(url('photo',{photo:'https://example.com/image.png?token=secret'}));assert(await page.getByText('This widget contains private content. Open it in your private Widget Studio.').isVisible());
    for(const [type,params] of [['links',{items:'Media | https://example.com/storage/v1/object/sign/private-icons/file'}],['button',{url:'https://widget-studio.justforishikaa.workers.dev/#saved'}],['quote',{access_token:'synthetic-token'}]]){
      await page.goto(url(type,params));assert(await page.getByText('This widget contains private content. Open it in your private Widget Studio.').isVisible());assert.equal(await page.getByRole('link',{name:'Open privately'}).getAttribute('href'),'https://widget-studio.justforishikaa.workers.dev/#saved');
    }
    const host=await browser.newPage();await host.route('**/*',intercept);await host.goto(base);
    await host.evaluate(u=>{document.body.replaceChildren();const f=document.createElement('iframe');f.src=u;f.id='test';document.body.append(f)},url('digital'));
    await host.frameLocator('#test').locator('#readout').waitFor({state:'visible'});
    assert.deepEqual(errors,[]);console.log('PASS: 30 widget types, route isolation, iframe, interactivity, local persistence, private reference rejection, no JS errors.');
  }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
