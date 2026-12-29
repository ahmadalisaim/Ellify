// Run against the assets directory extracted from the candidate Android APK.
// Desktop Chromium with phone viewport is not a physical Android WebView test.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { chromium } from 'playwright';
const assets=process.argv[2]; if(!assets)throw Error('Usage: node android/tests/packaged-web.mjs <extracted-assets-dir>');
const home='https://appassets.androidplatform.net/assets/';
const audio=(title)=>{const bytes=8000*2*6, b=Buffer.alloc(44+bytes); b.write('RIFF');b.writeUInt32LE(36+bytes,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(bytes,40);return{name:title+'.wav',mimeType:'audio/wav',buffer:b}};
const browser=await chromium.launch({channel:process.env.ELLIFY_TEST_BROWSER||'msedge',headless:true});
try {
 const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,serviceWorkers:'block'});
 const external=[],errors=[];const page=await ctx.newPage();page.on('pageerror',e=>errors.push(String(e)));
 await ctx.route('**/*',async r=>{const u=r.request().url();if(!u.startsWith(home)){external.push(u.split(':')[0]);return r.abort()}const name=new URL(u).pathname.slice('/assets/'.length); if(!/^[a-z0-9_./-]+$/i.test(name)||name.includes('..'))return r.abort(); const body=await readFile(resolve(assets,name));const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.png':'image/png','.webmanifest':'application/manifest+json'};return r.fulfill({status:200,contentType:mime[extname(name)]||'application/octet-stream',body})});
 await page.goto(home+'index.html');const choose=page.waitForEvent('filechooser');await page.locator('#import').click();await(await choose).setFiles([audio('Sample Alpha'),audio('Sample Beta')]);await page.waitForFunction(()=>document.querySelectorAll('#list .trackmain').length===2);await page.locator('#list .trackmain').first().click();await page.waitForFunction(()=>document.querySelector('#play').getAttribute('aria-label')==='Pause'&&document.querySelector('#elapsed').textContent!=='0:00');await page.locator('#play').click();assert.equal(await page.locator('#play').getAttribute('aria-label'),'Play');await page.locator('#list .track button[aria-label^="Favorite "]').first().click();await page.reload();await page.waitForFunction(()=>document.querySelectorAll('#list .trackmain').length===2);await page.locator('[data-view="favorites"]').click();assert.equal(await page.locator('#list .trackmain').count(),1);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('PASS: packaged Android web assets, mobile layout, multiple WAV import, playback timer, pause, offline reload, persisted favorite, no external traffic');
} finally {await browser.close()}
