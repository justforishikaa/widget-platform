const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
 const page=await browser.newPage({viewport:{width:375,height:700}});
 await page.route('https://aypsguvpxjdclgoyogph.supabase.co/**',r=>r.abort()); await page.route('https://cdn.jsdelivr.net/npm/@supabase/**',r=>r.abort());
 const base=process.env.WIDGET_URL||pathToFileURL(path.resolve(__dirname,'../index.html')).href;
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const open=async(type,params={})=>{await page.goto(base+'?'+new URLSearchParams({embed:'1',type,...params}));await page.locator('#extra .tool-value').waitFor({state:'visible'});};
 const click=async(name)=>page.locator('#extra').getByRole('button',{name,exact:true}).click();
 const value=()=>page.locator('#extra').innerText();
 await open('timer');await click('Start');await click('Pause');await click('Reset');assert.match(await value(),/25:00/);
 await open('flashcards',{items:'Question A | Answer A; Question B | Answer B'});await click('Flip');assert.match(await value(),/Answer A/);await click('Next');assert.match(await value(),/Question B/);await click('Previous');assert.match(await value(),/Question A/);
 await open('calculator');await page.getByLabel('First number').fill('7');await page.getByLabel('Second number').fill('3');assert.equal(await page.locator('#extra output').innerText(),'10');
 await open('calendar');const before=await value();await click('Next');assert.notEqual(await value(),before);await click('Today');assert.equal(await value(),before);
 await open('stopwatch');await click('Start');await page.waitForTimeout(1100);await click('Pause');assert.match(await value(),/00:00:01/);await click('Reset');assert.match(await value(),/00:00:00/);
 await open('habit');const habit=page.locator('#extra button').last();const initial=await habit.innerText();await habit.click();assert.notEqual(await habit.innerText(),initial);await habit.click();
 await open('todo',{items:'Test task'});const check=page.locator('#extra input[type=checkbox]');await check.check();assert.equal(await check.isChecked(),true);
 await page.reload();assert.equal(await page.locator('#extra input[type=checkbox]').isChecked(),true);await page.locator('#extra input[type=checkbox]').uncheck();
 await open('reading',{goal:'100',text:'Regression book'});await page.getByLabel('Pages read').fill('20');await page.getByLabel('Pages read').press('Tab');assert.match(await value(),/20 \/ 100/);await click('+10 pages');assert.match(await value(),/30 \/ 100/);await page.reload();assert.match(await value(),/30 \/ 100/);
 await open('study',{goal:'120',text:'Regression subject'});await click('+25 min');assert.match(await value(),/25 \/ 120/);await page.reload();assert.match(await value(),/25 \/ 120/);
 await open('weekly',{items:'Monday task|Tuesday task'});await page.locator('#extra input[type=checkbox]').first().check();assert.match(await value(),/1\/7 days completed/);await page.reload();assert.equal(await page.locator('#extra input[type=checkbox]').first().isChecked(),true);
 await open('links',{items:'Example | https://example.com; Broken | invalid'});assert.equal(await page.locator('#extra a').getAttribute('href'),'https://example.com/');assert.match(await value(),/Invalid link/);
 await open('moon');assert.match(await value(),/moon|quarter|crescent|gibbous/i);
 await open('ambient');assert.equal(await page.locator('#extra input[type=range]').count(),1);
 await open('music',{url:'https://open.spotify.com/track/123abc'});assert.match(await page.locator('#extra iframe').getAttribute('src'),/open.spotify.com\/embed\/track\/123abc/);
 await open('weather');
 for(const type of ['timer','habit','calculator','reading','moon','ambient','weather','music','weekly','study','todo','stopwatch','calendar','links','flashcards']){
 await page.goto(base+'#widget/'+type);
 const preview=page.locator('.preview'), extra=page.locator('#extra');
 await extra.waitFor({state:'visible'});
 for(const [label,key,options] of [['Frame corners','frameCorners',['Square','Soft','Rounded','Default']],['Inner spacing','frameSpacing',['Compact','Comfortable','Spacious','Default']],['Base font','frameFont',['Sans','Serif','Monospace','Default']]]){
 for(const option of options){
 await page.getByLabel(label,{exact:true}).selectOption(option);
 assert.equal(new URL(await page.locator('#url').inputValue()).searchParams.get(key),option);
 if(key==='frameCorners'&&option!=='Default')assert.equal(await preview.evaluate(e=>e.style.borderRadius),({Square:'0px',Soft:'12px',Rounded:'24px'})[option]);
 if(key==='frameSpacing'&&option!=='Default')assert.equal(await extra.evaluate(e=>e.style.padding),({Compact:'4px',Comfortable:'12px',Spacious:'24px'})[option]);
 if(key==='frameFont'&&option!=='Default')assert.match(await extra.locator('.tool-value').evaluate(e=>e.style.fontFamily),({Sans:/Geist/,Serif:/Georgia/,Monospace:/monospace/})[option]);
 }}
 }
 // Deterministic service integration checks; live service availability is separate.
 await page.route('https://geocoding-api.open-meteo.com/**',r=>r.fulfill({json:{results:[{name:'Test City',country:'India',latitude:23,longitude:77}]}}));
 await page.route('https://api.open-meteo.com/**',r=>{const unit=new URL(r.request().url()).searchParams.get('temperature_unit');return r.fulfill({json:{current:{temperature_2m:unit==='fahrenheit'?77:25,weather_code:0,relative_humidity_2m:50},daily:{time:['2026-12-25'],weather_code:[0],temperature_2m_min:[20],temperature_2m_max:[30]}}})});
 for(const units of ['Celsius','Fahrenheit']){await open('weather',{units});await page.getByText('Weather by Open-Meteo').waitFor();assert.match(await value(),units==='Celsius'?/25°C/:/77°F/);}
 await page.addInitScript(()=>{Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition:resolve=>resolve({coords:{latitude:28.61,longitude:77.21}})}})});
 const locationRequest=page.waitForRequest(r=>r.url().startsWith('https://api.open-meteo.com/')&&new URL(r.url()).searchParams.get('latitude')==='28.61');
 await open('weather',{locationMode:'Automatic'});await locationRequest;await page.getByText('Weather by Open-Meteo').waitFor();assert.match(await value(),/Current location/);
 await open('weather',{locationMode:'Manual',text:'Test City'});await page.getByText('Weather by Open-Meteo').waitFor();assert.match(await value(),/Test City/);
 await page.unroute('https://api.open-meteo.com/**');await page.route('https://api.open-meteo.com/**',r=>r.fulfill({status:503,body:'Unavailable'}));await open('weather');await page.getByRole('button',{name:'Retry weather'}).waitFor();assert.match(await value(),/Weather unavailable/);
 await page.unroute('https://api.open-meteo.com/**');await page.unroute('https://geocoding-api.open-meteo.com/**');
 for(const sound of ['White noise','Pink noise','Brown noise']){await open('ambient',{sound});await click('Play '+sound);await page.getByRole('button',{name:'Stop sound'}).waitFor();await page.getByLabel('Volume').fill('0.12');await click('Stop sound');await page.getByRole('button',{name:'Play '+sound}).waitFor();}
 for(const kind of ['playlist','album','track']){await open('music',{url:'https://open.spotify.com/'+kind+'/123abc'});assert.equal(await page.locator('#extra iframe').getAttribute('src'),'https://open.spotify.com/embed/'+kind+'/123abc');}
 await open('music',{url:'https://example.com/track/123abc'});assert.equal(await page.locator('#extra iframe').count(),0);
 // Gallery entry and inline naming regression.
 await page.goto(base+'#widgets');
 await page.locator('#cards .clock-tile').click();
 await page.locator('#inlineWidgetName').waitFor({state:'visible'});
 assert.equal(await page.locator('#createDialog').evaluate(e=>e.open),false);
 await page.goto(base+'#widgets');
 await page.locator('#cards a').filter({hasText:'Flashcards'}).click();
 await page.locator('#inlineWidgetName').waitFor({state:'visible'});
 assert.equal(await page.locator('#createDialog').evaluate(e=>e.open),false);
 await page.locator('#inlineWidgetName').fill('Regression named cards');
 await page.locator('#inlineWidgetName').press('Tab');
 await page.locator('#saveWidget').click();
 await page.reload();
 assert.equal(await page.locator('#inlineWidgetName').inputValue(),'Regression named cards');
 await page.locator('#inlineWidgetName').fill('Renamed regression cards');
 await page.locator('#inlineWidgetName').press('Tab');
 await page.reload();
 assert.equal(await page.locator('#inlineWidgetName').inputValue(),'Renamed regression cards');
 // Exercise every widget-specific configuration field and every select option.
 for(const type of ['timer','habit','calculator','reading','moon','ambient','weather','music','weekly','study','todo','stopwatch','calendar','links','flashcards']){
 await page.goto(base+'#widget/'+type);
 const fields=await page.locator('[data-config-key]').evaluateAll(nodes=>nodes.filter(n=>!n.dataset.configKey.startsWith('frame')).map(n=>({key:n.dataset.configKey,value:n.value,kind:n.tagName,options:n.tagName==='SELECT'?[...n.options].map(o=>o.value):[]})));
 assert.ok(fields.length,type);
 for(const field of fields){
 if(type==='flashcards'&&field.key==='items'){await page.getByLabel('Question 1',{exact:true}).fill('Updated question');await page.getByLabel('Question 1',{exact:true}).press('Tab');await page.getByLabel('Answer 1',{exact:true}).fill('Updated answer');await page.getByLabel('Answer 1',{exact:true}).press('Tab');const pairs=JSON.parse(new URL(await page.locator('#url').inputValue()).searchParams.get('items'));assert.deepEqual(pairs[0],['Updated question','Updated answer']);continue;}
 const control=page.locator('[data-config-key="'+field.key+'"]');
 const values=field.options.length?field.options:[field.key==='url'?'https://open.spotify.com/track/123abc':field.key==='items'?'Test | https://example.com':/minutes|goal/i.test(field.key)?'15':/color/i.test(field.key)?'#123456':'Regression test'];
 for(const v of values){
 console.log('Configuration:',type,field.key,v);
 if(field.kind==='SELECT')await control.selectOption(v);else{await control.fill(v);await control.press('Tab');}
 assert.equal(new URL(await page.locator('#url').inputValue()).searchParams.get(field.key),v);
 await page.locator('#extra .tool-value').waitFor({state:'visible'});
 }
 }
 }
 await open('habit',{items:'Water|Exercise',habitView:'Both'});await page.getByRole('checkbox',{name:'Water',exact:true}).check();await page.reload();assert.equal(await page.getByRole('checkbox',{name:'Water',exact:true}).isChecked(),true);assert.equal(await page.getByRole('checkbox',{name:'Exercise',exact:true}).isChecked(),false);
 // Private gallery integration using a simulated authenticated storage adapter.
 const photoUser='11111111-1111-4111-8111-111111111111',photoName='22222222-2222-4222-8222-222222222222.png',photoPath=photoUser+'/'+photoName;
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
 await page.goto(base+'#widget/gallery');
 await page.evaluate(({photoPath,png})=>{window.iconCloud={upload:async file=>{if(file.type!=='image/png')throw Error('Invalid image');return photoPath},download:async()=>new Blob([Uint8Array.from(png)],{type:'image/png'}),signedUrl:async()=> 'https://example.com/signed-photo?expires=86400'};Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copiedPhoto=text}}})},{photoPath,png:[...png]});
 await page.getByLabel('Upload images privately').setInputFiles({name:'test.png',mimeType:'image/png',buffer:png});
 await page.getByRole('button',{name:'Copy private image URL'}).waitFor();
 const galleryUrl=await page.locator('#url').inputValue();
 assert.equal(new URL(galleryUrl).searchParams.get('photos'),'private-image:'+photoPath);
 await page.getByRole('button',{name:'Copy private image URL'}).click();
 await page.waitForFunction(()=>window.copiedPhoto==='https://example.com/signed-photo?expires=86400');
 await page.locator('#extra img').waitFor({state:'visible'});
 assert.match(await page.locator('#extra img').getAttribute('src'),/^blob:/);
 await page.addInitScript(({png})=>{Object.defineProperty(window,'iconCloud',{configurable:true,get:()=>({download:async()=>new Blob([Uint8Array.from(png)],{type:'image/png'})}),set:()=>{}})},{png:[...png]});
 await page.goto(galleryUrl);await page.waitForFunction(()=>document.querySelector('#extra img')?.src.startsWith('blob:'));
 await page.reload();await page.waitForFunction(()=>document.querySelector('#extra img')?.src.startsWith('blob:'));
 // GIF conversion smoke test using two tiny local PNG frames.
 await page.goto(base+'#gif');
 await page.getByLabel('Photos or one video').setInputFiles([{name:'first.png',mimeType:'image/png',buffer:png},{name:'second.png',mimeType:'image/png',buffer:png}]);
 await page.getByLabel('Width (px)').fill('64');
 await page.getByRole('button',{name:'Create GIF',exact:true}).click();
 await page.getByRole('link',{name:'Download GIF',exact:true}).waitFor({state:'visible'});
 const gifBytes=await page.getByRole('link',{name:'Download GIF',exact:true}).evaluate(async a=>Array.from(new Uint8Array(await (await fetch(a.href)).arrayBuffer())));
 assert.equal(String.fromCharCode(...gifBytes.slice(0,6)),'GIF89a');assert.equal(gifBytes.at(-1),59);
 await page.getByAltText('Generated GIF preview').waitFor({state:'visible'});
 await page.waitForFunction(()=>document.querySelector('img[alt="Generated GIF preview"]')?.naturalWidth>0);
 // Icon catalog smoke test with deterministic collection and SVG responses.
 await page.route('https://api.iconify.design/**',r=>{const u=new URL(r.request().url());if(u.pathname==='/collection')return r.fulfill({json:{uncategorized:['heart','star']}});if(u.pathname==='/search')return r.fulfill({json:{icons:['lucide:heart']}});return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="8"/></svg>'})});
 await page.goto(base+'#icons');await page.getByLabel('Icon collection').selectOption('lucide');await page.getByLabel('Search icons').fill('heart');await page.waitForFunction(()=>document.querySelector('.icon-studio-grid img')?.naturalWidth>0);
 await page.locator('.icon-studio-grid img').first().click();await page.getByLabel('Icon color').fill('#123456');
 await page.unroute('https://api.iconify.design/**');
 // Mobile studio controls remain within the viewport.
 for(const route of ['icons','gif','widget/habit','widget/gallery']){await page.goto(base+'#'+route);await page.waitForTimeout(150);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Mobile overflow: '+route);}
 // Exercise exported widgets in a nested browsing context at desktop and mobile widths.
 const host=await browser.newPage();host.on('pageerror',e=>errors.push(e.message));
 await host.route('https://aypsguvpxjdclgoyogph.supabase.co/**',r=>r.abort()); await host.route('https://cdn.jsdelivr.net/npm/@supabase/**',r=>r.abort());
 for(const width of [375,1280]){
 await host.setViewportSize({width,height:800});
 for(const type of ['timer','habit','calculator','reading','moon','ambient','weather','music','weekly','study','todo','stopwatch','calendar','links','flashcards']){
 const url=base+'?'+new URLSearchParams({embed:'1',type,frameCorners:'Rounded',frameSpacing:'Comfortable',frameFont:'Serif',surface:'dark',color:'#ffffff',...(type==='flashcards'?{items:'Question A | Answer A; Question B | Answer B'}:{})});
 console.log('Embed check:',width,type);await host.goto(pathToFileURL(path.resolve(__dirname,'local-iframe-host.html')).href);
 await host.evaluate(url=>{document.body.replaceChildren();const frame=document.createElement('iframe');frame.id='embed-test';frame.style.cssText='width:95%;height:360px;border:0';frame.src=url;document.body.append(frame)},url);
 const frame=host.frameLocator('#embed-test');
 await frame.locator('#extra .tool-value').waitFor({state:'visible'});
 assert.equal(await frame.locator('.preview').evaluate(e=>e.style.borderRadius),'24px');
 assert.equal(await frame.locator('#extra').evaluate(e=>e.style.padding),'12px');
 if(type==='flashcards'){await frame.getByRole('button',{name:'Flip',exact:true}).click();assert.match(await frame.locator('#extra').innerText(),/Answer A/);}
 }
 }
 await host.close();
 assert.deepEqual(errors,[]);console.log('Widget browser smoke checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
