import {chromium,webkit} from 'playwright';
import {createServer} from 'node:http';import {readFile} from 'node:fs/promises';import assert from 'node:assert/strict';
const src=await readFile(new URL('../web/experience.js',import.meta.url));
const css=await readFile(new URL('../web/experience.css',import.meta.url));
const html=`<!doctype html><meta name=viewport content="width=device-width, initial-scale=1"><button id=open>Explore library</button><script type=module>
import {createExperience} from './experience.js';
const tracks=[{id:'a',title:'Signal A',artist:'Artist one',album:'Collection',duration:60},{id:'b',title:'Signal B',artist:'Artist one',album:'Collection',duration:30},{id:'c',title:'Signal C',artist:'Artist two',album:'Second',duration:15}];
const state=window.state={id:'a',time:4,playing:false,queue:[]}, actions=window.actions={}, media=window.fakeMedia={setActionHandler:(k,v)=>actions[k]=v,setPositionState:()=>{}};
const e=createExperience({tracks:()=>tracks,current:()=>state.id,position:()=>state.time,duration:()=>tracks.find(t=>t.id===state.id).duration,playing:()=>state.playing,
toggle:()=>{state.playing=!state.playing;e.update()},seek:v=>{state.time=v;e.update()},playTrack:id=>{state.id=id;state.playing=true;e.update()},startMix:ids=>{state.queue=ids},mediaSession:media});
window.exp=e;document.querySelector('#open').onclick=e.open;
</script>`;
const s=createServer((q,r)=>{if(q.url==='/experience.css'){r.writeHead(200,{'Content-Type':'text/css'});r.end(css)}else if(q.url==='/experience.js'){r.writeHead(200,{'Content-Type':'text/javascript'});r.end(src)}else{r.writeHead(200,{'Content-Type':'text/html'});r.end(html)}});await new Promise(r=>s.listen(0,'127.0.0.1',r));
try{for(const [engine,width] of [[chromium,1280],[chromium,320],[webkit,390]]){const b=await engine.launch();try{const p=await b.newPage({viewport:{width,height:720}});const errors=[];p.on('pageerror',e=>errors.push(String(e)));await p.goto('http://127.0.0.1:'+s.address().port);await p.locator('#open').click();
await p.getByRole('button',{name:'Albums',exact:true}).click();
await p.getByRole('button',{name:/Collection.*Artist one/}).click();
await p.getByRole('button',{name:/Signal B/}).click();assert.equal(await p.evaluate(()=>state.id),'b');
await p.getByRole('button',{name:'Start local mix'}).click();assert.equal(await p.evaluate(()=>state.queue[0]),'b');assert.equal(await p.evaluate(()=>state.queue.length),3);
await p.getByRole('button',{name:'Compact view'}).click();await p.getByRole('button',{name:'Pause',exact:true}).click();assert.equal(await p.evaluate(()=>state.playing),false);
const slider=p.getByRole('slider',{name:'Listening position'});await slider.fill('8.5');await slider.dispatchEvent('change');assert.equal(await p.evaluate(()=>state.time),8.5);
await p.evaluate(async()=>{await actions.play();await actions.seekto({seekTime:60})});assert.equal(await p.evaluate(()=>state.time),30);
await p.getByRole('button',{name:'Browse library'}).click();await p.getByRole('searchbox').fill('absent');await p.getByText('No matching tracks.').waitFor();
const geom=await p.locator('dialog').evaluate(e=>({width:e.clientWidth,scroll:e.scrollWidth,right:e.getBoundingClientRect().right,win:innerWidth}));assert(geom.scroll<=geom.width+1&&geom.right<=geom.win+1,JSON.stringify(geom));
await p.getByRole('button',{name:'Close',exact:true}).focus();await p.keyboard.press('Enter');await p.locator('dialog').waitFor({state:'hidden'});
await p.evaluate(()=>exp.dispose());assert.equal(await p.locator('dialog').count(),0);assert.deepEqual(errors,[]);console.log(engine.name(),width,'passed')}finally{await b.close()}}}finally{s.close()}