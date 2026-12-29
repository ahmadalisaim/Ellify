// Local, synthetic signal checks only. Run: node tests/studio-browser.mjs
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium,webkit} from 'playwright';
import {normalizeStudio,FLAT} from '../web/studio.js';
assert.deepEqual(normalizeStudio(null),normalizeStudio(FLAT));
const clipped=normalizeStudio({eq:[99,NaN],preamp:Infinity,crossfade:15,room:-1,parametric:[{q:0,hz:90000,gain:40}]});
assert.equal(clipped.eq[0],12);assert.equal(clipped.eq[1],0);assert.equal(clipped.preamp,0);assert.equal(clipped.crossfade,12);assert.equal(clipped.room,0);assert.deepEqual(clipped.parametric[0],{hz:20000,q:.1,gain:18});
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/'){res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/style.css"><button id="open">Sound Studio</button><script type=module src="/fixture.js"></script>');return;}
  if(path==='/fixture.js'){res.writeHead(200,{'Content-Type':'application/javascript'}).end("import {createStudio} from './studio.js';const a=new Audio(),b=new Audio();window.decks=[a,b];window.events=[];window.studio=createStudio({audio:a,onModeChange:s=>events.push(s)});studio.attachDeck(b);document.querySelector('#open').onclick=()=>studio.open();studio.apply();");return;}
  if(['/studio.js','/studio.css','/style.css'].includes(path)){res.writeHead(200,{'Content-Type':path.endsWith('.js')?'application/javascript':'text/css'}).end(await readFile(new URL('../web'+path,import.meta.url)));return;}
  res.writeHead(404).end();
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
  for(const [browser,width] of [[chromium,1280],[webkit,390],[chromium,320]]){
    const b=await browser.launch({headless:true}),page=await b.newPage({viewport:{width,height:700}});
    try{
      const errors=[];page.on('pageerror',e=>errors.push(String(e)));
      await page.goto('http://127.0.0.1:'+server.address().port+'/');await page.getByRole('button',{name:'Sound Studio'}).click();await page.getByRole('dialog',{name:'Sound studio'}).waitFor();
      assert(await page.getByRole('button',{name:'Compare original'}).isDisabled());
      if(!await page.evaluate(()=>Boolean(globalThis.AudioContext||globalThis.webkitAudioContext))){
        assert(await page.getByLabel('Sound preset').isDisabled());assert.match(await page.locator('.es-note[role=status]').first().textContent(),/unavailable/);
        await page.locator('summary').filter({hasText:'Tone & space'}).click();await page.getByRole('slider',{name:'Playback speed'}).fill('1.5');assert.deepEqual(await page.evaluate(()=>decks.map(a=>a.playbackRate)),[1.5,1.5]);
        await page.getByRole('button',{name:'Close',exact:true}).click();assert.deepEqual(errors,[]);console.log(browser.name(),width,'unavailable Web Audio engine: DSP controls disabled, speed remains available');continue;
      }
      await page.getByLabel('Sound preset').selectOption('Warm');const eq=page.getByRole('slider',{name:'31 Hz',exact:true});assert.equal(await eq.inputValue(),'1.5');await eq.focus();await page.keyboard.press('ArrowRight');assert.equal(await eq.inputValue(),'2');
      await page.getByRole('button',{name:'Compare original'}).click();assert.equal(await page.evaluate(()=>events.at(-1).direct),true);assert(await eq.isDisabled());
      await page.getByRole('button',{name:'Return to Studio'}).click();assert.equal(await page.evaluate(()=>events.at(-1).direct),false);await page.locator('summary').filter({hasText:'Tone & space'}).click();
      await page.getByRole('slider',{name:'Playback speed'}).fill('1.5');assert.deepEqual(await page.evaluate(()=>decks.map(a=>a.playbackRate)),[1.5,1.5]);await page.getByLabel('Night leveling').check();
      assert(await page.evaluate(()=>{const d=document.querySelector('.es-dialog');return d.scrollWidth<=d.clientWidth+1&&d.getBoundingClientRect().right<=innerWidth;}));
      await page.keyboard.press('Escape');await page.getByRole('button',{name:'Sound Studio'}).click();assert.equal(await eq.inputValue(),'2');
      await page.reload();await page.getByRole('button',{name:'Sound Studio'}).click();assert.equal(await eq.inputValue(),'2');assert(await page.evaluate(()=>studio.getSettings().normalize));
      if(browser===chromium&&width===1280){
        const result=await page.evaluate(async()=>{
          const {createStudioGraph,normalizeStudio}=await import('/studio.js');
          async function render(settings,mode='left'){
            const sr=48000,len=9600;
            const c=new OfflineAudioContext(2,len,sr),src=c.createBufferSource(),buf=c.createBuffer(2,len,sr);
            if(mode==='noise'||mode==='quiet'){let seed=777;for(let i=0;i<len;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;buf.getChannelData(0)[i]=buf.getChannelData(1)[i]=(seed/4294967296-.5)*(mode==='quiet'?.04:.8);}}
            else{buf.getChannelData(0)[0]=.01;if(mode==='both')buf.getChannelData(1)[0]=.01;}
            src.buffer=buf;createStudioGraph(c,src).apply(normalizeStudio({direct:false,...settings}));src.start();const out=await c.startRendering();return [out.getChannelData(0),out.getChannelData(1)];
          }
          function response(samples,hz){let a=0,b=0;for(let i=0;i<samples.length;i++){a+=samples[i]*Math.cos(i*hz*2*Math.PI/48000);b+=samples[i]*Math.sin(i*hz*2*Math.PI/48000);}return Math.hypot(a,b)/.01;}
          function energy(s){return s.slice(4800).reduce((a,v)=>a+v*v,0);}
          const extra=await render({parametric:Array.from({length:10},(_,i)=>({hz:900,gain:i===9?-6:0,q:2}))});const bypass=await render({direct:true,bass:1,room:1,eq:Array(10).fill(12)}),flat=await render({}),eq=await render({eq:[0,0,0,0,0,6]}),param=await render({parametric:[{hz:900,gain:-6,q:2}]}),wide=await render({width:2}),mono=await render({mono:true}),sing=await render({sing:true},'both'),room=await render({room:1}),bass=await render({bass:1}),clarity=await render({clarity:1}),panned=await render({balance:1}),night=await render({normalize:true},'noise'),normal=await render({},'noise'),nightQuiet=await render({normalize:true},'quiet'),normalQuiet=await render({},'quiet');
          return {extra:response(extra[0],900),bypass:bypass[0][0],bypassTail:bypass[0].slice(1).some(x=>Math.abs(x)>1e-8),flat:flat[0][0],eq:response(eq[0],1000),param:response(param[0],900),width:[wide[0][0],wide[1][0]],mono:[mono[0][0],mono[1][0]],sing:sing[0][0],roomTail:Math.max(...room[0].slice(3300,3600)),bass:response(bass[0],35),clarity:response(clarity[0],15000),panned:[panned[0][0],panned[1][0]],nightDynamicRatio:(energy(night[0])/energy(nightQuiet[0]))/(energy(normal[0])/energy(normalQuiet[0]))};
        });
        assert(result.extra>.46&&result.extra<.56);assert(Math.abs(result.bypass-.01)<1e-5&&!result.bypassTail);assert(Math.abs(result.flat-.01)<1e-5);
        assert(result.eq>1.8&&result.eq<2.1);assert(result.param>.46&&result.param<.56);assert(result.width[0]>.014&&result.width[1]<-.004);
        assert(result.mono.every(x=>Math.abs(x-.005)<1e-5));assert(result.sing<.0021);assert(result.roomTail>.0004);assert(result.bass>2);assert(result.clarity>2);
        assert(Math.abs(result.panned[0])<1e-6&&result.panned[1]>.009);assert(result.nightDynamicRatio<.8);
        console.log('Offline impulse, stereo phase, shelf, direct, delay, leveling DSP passed:',JSON.stringify(result));
      }
      await page.locator('summary').filter({hasText:'Parametric equalizer'}).click();const profile='Preamp: -5.3 dB\n'+Array.from({length:10},(_,i)=>'Filter '+(i+1)+': ON PK Fc '+(80+i*730.25)+' Hz Gain -3.25 dB Q 1.235').join('\n');await page.getByLabel('Import AutoEQ profile').setInputFiles({name:'numeric-test.txt',mimeType:'text/plain',buffer:Buffer.from(profile)});await page.waitForFunction(()=>studio.getSettings().parametric.length===10);assert.equal(await page.getByLabel('Additional active filters').locator('li').count(),7);assert.equal(await page.evaluate(()=>studio.getSettings().preamp),-5.3);const before=await page.evaluate(()=>studio.getSettings());await page.getByLabel('Import AutoEQ profile').setInputFiles({name:'unsupported.txt',mimeType:'text/plain',buffer:Buffer.from('Filter 1: ON HS Fc 100 Hz Gain 2 dB Q 1')});await page.getByText('Line 1: Active HS filters are unsupported;', {exact:false}).waitFor();assert.deepEqual(await page.evaluate(()=>studio.getSettings()),before);await page.getByRole('button',{name:'Reset parametric filters'}).click();assert.equal(await page.evaluate(()=>studio.getSettings().parametric.length),3);assert.deepEqual(errors,[]);console.log(browser.name(),width,'Studio keyboard, preset, bypass/compare, two-deck speed, persistence and responsive dialog passed');
    }finally{await b.close();}
  }
}finally{server.close();}
