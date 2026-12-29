// Isolated browser UI test. All requests intercepted; synthetic digital silence only.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const js=await readFile(new URL('../web/sources.js',import.meta.url));
const css=await readFile(new URL('../web/sources.css',import.meta.url));
const browser=await chromium.launch();
try{for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:800}}), calls=[];
  await page.route('**/*',async r=>{
    const u=new URL(r.request().url()),opts={headers:{'Access-Control-Allow-Origin':'https://ellify.test'}};
    if(u.host==='ellify.test'){
      if(u.pathname.endsWith('.js'))return r.fulfill({contentType:'text/javascript',body:js});
      if(u.pathname.endsWith('.css'))return r.fulfill({contentType:'text/css',body:css});
      return r.fulfill({contentType:'text/html',body:'<button id="s">Sources</button><script type="module">import {openSources} from "./sources.js";document.querySelector("#s").onclick=()=>openSources()</script>'});
    }
    assert.equal(u.host,'own.example.test');assert.equal(u.search,'');const body=new URLSearchParams(r.request().postData());assert.equal(body.get('apiKey'),'test-key');calls.push(u.pathname);
    if(u.pathname.endsWith('/stream.view')){
      const n=16000,b=Buffer.alloc(44+n);b.write('RIFF');b.writeUInt32LE(36+n,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n,40);
      return r.fulfill({...opts,contentType:'audio/wav',body:b});
    }
    const song=[{id:'s',title:'Silent fixture',artist:'Synthetic data',duration:1}];return r.fulfill({...opts,contentType:'application/json',body:JSON.stringify({'subsonic-response':{status:'ok',randomSongs:{song},searchResult3:{song}}})});
  });
  await page.goto('https://ellify.test/');await page.getByText('Sources',{exact:true}).click();
  await page.getByLabel('Server address').fill('https://own.example.test/sonic');await page.getByLabel('API key',{exact:true}).fill('test-key');
  await page.getByRole('button',{name:'Connect',exact:true}).click();await page.getByRole('button',{name:/Silent fixture/}).waitFor();assert(!calls.some(v=>v.includes('stream')));
  await page.getByLabel('Find songs').fill('quiet');await page.getByRole('button',{name:'Search',exact:true}).click();await page.waitForFunction(()=>document.querySelector('[role=status]').textContent.includes('1 result'));await page.getByRole('button',{name:/Silent fixture/}).click();
  await page.waitForFunction(()=>document.querySelector('audio').currentTime>0);await page.getByRole('button',{name:'Disconnect'}).click();assert.equal(await page.getByLabel('API key',{exact:true}).inputValue(),'');
  assert.equal(await page.evaluate(()=>localStorage.length),0);assert(await page.evaluate(()=>document.querySelector('dialog').getBoundingClientRect().right<=innerWidth));await page.getByRole('button',{name:'Close music server'}).click();await page.locator('dialog').waitFor({state:'detached'});
  assert.equal(calls.filter(s=>s.includes('stream')).length,1);console.log(width+'px: connected, searched, explicitly played silence, disconnected, zero stored credentials');await page.close();
}}finally{await browser.close()}
