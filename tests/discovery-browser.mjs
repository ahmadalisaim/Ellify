import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';
const js=await readFile(new URL('../web/discovery.js',import.meta.url)),css=await readFile(new URL('../web/discovery.css',import.meta.url));
const browser=await chromium.launch();
try{for(const [width,native] of [[390,false],[1280,true]]){
 const page=await browser.newPage({viewport:{width,height:800}}),external=[];
 await page.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!=='https://ellify.test'){external.push(u.origin);return r.abort();}
 if(u.pathname.endsWith('.js'))return r.fulfill({contentType:'text/javascript',body:js});
 if(u.pathname.endsWith('.css'))return r.fulfill({contentType:'text/css',body:css});
 return r.fulfill({contentType:'text/html',body:'<button>Discover</button><script type="module">import {openDiscovery} from "./discovery.js";document.querySelector("button").onclick=()=>openDiscovery({platform:"'+(native?'windows':'web')+'"})</script>'});});
 await page.goto('https://ellify.test');await page.getByText('Discover',{exact:true}).click();
 await page.getByRole('searchbox',{name:'Search references'}).fill('NPO');await page.getByRole('button',{name:'Save website',exact:true}).click();
 await page.getByRole('button',{name:'Saved websites'}).click();await page.getByText('NPO Luister',{exact:true}).waitFor();
 if(native)assert.equal(await page.getByRole('button',{name:'Copy website address'}).count(),1);else{const a=page.getByRole('link',{name:/Open website/});assert.equal(await a.getAttribute('href'),'https://npo.nl/luister');assert.equal(await a.getAttribute('rel'),'noopener noreferrer');}
 await page.getByRole('button',{name:'Edit',exact:true}).click();await page.getByLabel('Name',{exact:true}).fill('My public radio');await page.getByRole('button',{name:'Save website',exact:true}).click();await page.getByRole('searchbox',{name:'Search references'}).fill('');await page.getByText('My public radio',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Close',exact:true}).click();await page.locator('dialog').waitFor({state:'detached'});await page.reload();
 await page.getByText('Discover',{exact:true}).click();await page.getByRole('button',{name:'Saved websites'}).click();await page.getByText('My public radio',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Add website'}).click();await page.getByLabel('Name',{exact:true}).fill('Unsafe');await page.getByLabel('Official HTTPS webpage').fill('https://example.test/music.mp3');await page.getByRole('button',{name:'Save website',exact:true}).click();assert.match(await page.getByRole('status').innerText(),/not a stream/i);
 await page.getByRole('button',{name:'Cancel'}).click();await page.getByRole('button',{name:'Remove',exact:true}).click();await page.getByText('No matching websites.',{exact:false}).waitFor();
 assert(await page.evaluate(()=>document.querySelector('dialog').getBoundingClientRect().right<=innerWidth));assert.deepEqual(external,[]);console.log(width+'px: filter/save/edit/reload/reject stream/remove; no external requests');await page.close();
}}finally{await browser.close()}