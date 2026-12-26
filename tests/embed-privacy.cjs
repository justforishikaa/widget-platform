const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
const from=html.indexOf('function hasPrivateEmbedReference'),to=html.indexOf("$('copy').onclick",from);
assert(from>=0&&to>from);const fn=new Function('URL','loadWidgets','$','editing',html.slice(from,to)+'\nreturn {buildPublicEmbedLink,privateWidgetLink};');
const {buildPublicEmbedLink,privateWidgetLink}=fn(URL,()=>[{id:'w-private-1',url:'https://example.test/?text=private-information'}],()=>({click(){}}),0);
assert.match(html,/id="publicEmbed"[^>]*>/);assert(!/id="publicEmbed"[^>]*checked/.test(html));
const u=new URL(buildPublicEmbedLink('https://widget-studio.justforishikaa.workers.dev/?embed=1&type=digital&color=%23333333'));
assert.equal(u.origin,'https://justforishikaa.github.io');assert.equal(u.pathname,'/widget-platform/');assert.equal(u.searchParams.get('color'),'#333333');
for(const params of [{type:'gallery',photos:'private-image:111/222.png'},{type:'photo',photo:'https://example.test/image.png?token=private'},{type:'links',items:'Media | https://example.test/storage/v1/object/sign/private-icons/file'},{type:'button',url:'https://widget-studio.justforishikaa.workers.dev/#saved'},{type:'quote',access_token:'synthetic-token'}]){const u=new URL('https://widget-studio.justforishikaa.workers.dev/');for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);assert.throws(()=>buildPublicEmbedLink(u.href),/Private media/);}
assert.equal(privateWidgetLink(),'https://widget-studio.justforishikaa.workers.dev/#widget/w-private-1');assert(!privateWidgetLink().includes('private-information'));assert(!privateWidgetLink().includes('?'));
console.log('PASS: public opt-in, private media and credential rejection, opaque private link.');