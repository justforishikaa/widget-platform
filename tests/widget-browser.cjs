const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
 const page=await browser.newPage({viewport:{width:375,height:700}});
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
 for(const type of ['reading','moon','ambient','weather','music','weekly','study','links'])await open(type);
 assert.deepEqual(errors,[]);console.log('Widget browser smoke checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
