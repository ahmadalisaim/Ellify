// Integrated app entry point with generated silent fixtures and an isolated browser profile.
import assert from 'node:assert/strict';import {createServer} from 'node:http';import {readFile} from 'node:fs/promises';import {chromium} from 'playwright';import {silentMp3} from './fixtures.mjs';
const web=new URL('../web/',import.meta.url),types={js:'application/javascript',html:'text/html',css:'text/css',svg:'image/svg+xml'};
const srv=createServer(async(req,res)=>{const n=new URL(req.url,'http://local').pathname.slice(1)||'index.html';if(!/^[a-z0-9.-]+$/.test(n)){res.writeHead(404).end();return}try{res.writeHead(200,{'Content-Type':types[n.split('.').at(-1)]||'application/octet-stream'}).end(await readFile(new URL(n,web)))}catch{res.end()}});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));const browser=await chromium.launch();
try{const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];page.on('pageerror',e=>errors.push(String(e)));
await page.addInitScript(()=>{const Base=window.Audio;window.createdDecks=[];window.Audio=class extends Base{constructor(...a){super(...a);window.createdDecks.push(this)}};});
await page.goto('http://127.0.0.1:'+srv.address().port+'/');await page.locator('#picker').setInputFiles([{name:'Signal A.mp3',mimeType:'audio/mpeg',buffer:silentMp3(300)},{name:'Signal B.mp3',mimeType:'audio/mpeg',buffer:silentMp3(300)}]);await page.waitForFunction(()=>document.querySelectorAll('.track').length===2);
await page.locator('#tools').click();await page.getByRole('dialog').getByRole('button',{name:'Sound studio',exact:true}).click();await page.getByLabel('Sound preset').selectOption('Warm');await page.locator('summary').filter({hasText:'Tone & space'}).click();await page.getByRole('slider',{name:'Crossfade',exact:true}).fill('2');await page.getByRole('slider',{name:'Playback speed'}).fill('1.5');await page.getByRole('button',{name:'Close',exact:true}).click();
await page.reload();await page.waitForFunction(()=>document.querySelectorAll('.track').length===2&&window.createdDecks.length>=2);
await page.getByRole('button',{name:'Play Signal A',exact:true}).click();await page.waitForFunction(()=>createdDecks.some(a=>!a.paused&&a.currentTime>.2&&a.playbackRate===1.5));
await page.waitForFunction(()=>createdDecks.filter(a=>!a.paused&&a.currentTime>0&&a.volume>0.005&&a.volume<.795).length===2,null,{timeout:15000});
await page.waitForFunction(()=>document.querySelector('#nowtitle').textContent==='Signal B'&&createdDecks.filter(a=>!a.paused).length===1,null,{timeout:15000});
assert.deepEqual(errors,[]);console.log('Real 390px Ellify app: import 2 silent MP3s, enable Studio and crossfade, reload with Studio closed, 1.5x playback, both decks audible-gain overlap and completed transition passed.');}finally{await browser.close();srv.close();}

