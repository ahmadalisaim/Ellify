/* Ellify Sound Studio: local signal processing. No network or audio storage. */
export const BANDS = [31,62,125,250,500,1000,2000,4000,8000,16000];
export const MAX_PROFILE_BANDS=16;
const KEY='ellify-studio-v1';
export const FLAT={direct:true, eq:BANDS.map(()=>0),parametric:[250,1200,6000].map(hz=>({hz,q:1,gain:0})),balance:0,mono:false,sing:false,orbit:false,crossfade:0,bass:0,clarity:0,width:1,room:0,rate:1,normalize:false,preamp:0};
const presets={
  'Neutral':{},
  'Warm':{eq:[1.5,2,1.5,1,0,0,-0.5,-1,-1,0],preamp:-2},
  'Voice':{eq:[-4,-3,-2,-1,0,1.5,2.5,1,0,-1],preamp:-3},
  'Open':{eq:[0,0,-.5,-1,0,1,1.5,2,1,.5],width:1.15,preamp:-2},
  'Late night':{normalize:true,bass:0,preamp:-2}
};
const clamp=(v,min,max,d)=> Number.isFinite(v)?Math.max(min,Math.min(max,v)):d;
export function normalizeStudio(s={}) {
  if(!s||typeof s!=='object')s={};
  return {direct:s.direct!==false,eq:BANDS.map((_,i)=>clamp(s.eq?.[i],-12,12,0)),
    parametric:Array.from({length:Math.max(3,Math.min(MAX_PROFILE_BANDS,Array.isArray(s.parametric)?s.parametric.length:0))},(_,i)=>({hz:clamp(s.parametric?.[i]?.hz,15,20000,FLAT.parametric[i]?.hz??1000),q:clamp(s.parametric?.[i]?.q,.1,18,1),gain:clamp(s.parametric?.[i]?.gain,-18,18,0)})),balance:clamp(s.balance,-1,1,0),mono:s.mono===true,sing:s.sing===true,orbit:s.orbit===true,crossfade:clamp(s.crossfade,0,12,0),
    bass:clamp(s.bass,0,1,0),clarity:clamp(s.clarity,0,1,0),width:clamp(s.width,0,2,1),
    room:clamp(s.room,0,1,0),rate:clamp(s.rate,.5,2,1),normalize:s.normalize===true,preamp:clamp(s.preamp,-18,12,0)};
}
// Strictly parse Equalizer APO/AutoEQ parametric text; never skip an active filter.
export function parseAutoEQ(text){
  if(typeof text!=='string'||text.length>65536)throw Error('Choose a text profile smaller than 64 KB.');
  const num='([+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+))',pre=new RegExp('^Preamp:\\s*'+num+'\\s*dB$','i');
  const band=new RegExp('^Filter\\s+(\\d+):\\s*(ON|OFF)\\s+([A-Za-z0-9]+)\\s+Fc\\s+'+num+'\\s*Hz\\s+Gain\\s+'+num+'\\s*dB\\s+Q\\s+'+num+'$','i');
  let preamp=0,hasPreamp=false,disabled=0;const ids=new Set(),parametric=[];
  for(const [index,line] of text.replace(/^\uFEFF/,'').split(/\r?\n/).entries()){
    const raw=line.replace(/#.*$/,'').trim();if(!raw)continue;
    const err=msg=>{throw Error('Line '+(index+1)+': '+msg);};
    let m=pre.exec(raw);if(m){if(hasPreamp)err('Duplicate preamp.');preamp=Number(m[1]);if(preamp< -18||preamp>12)err('Preamp must be −18 to +12 dB.');hasPreamp=true;continue;}
    m=band.exec(raw);
    if(!m){
      const off=/^Filter\s+(\d+):\s*OFF(?:\s+.*)?$/i.exec(raw);
      if(off){if(ids.has(Number(off[1])))err('Duplicate filter number.');ids.add(Number(off[1]));disabled++;continue;}
      if(/^Filter\s+\d+:\s*ON\s+(?:LS|HS|LSC|HSC)\b/i.test(raw))err('Shelf filters are not yet supported; choose a peak-only profile. Nothing was changed.');
      err('Unsupported instruction. Only Preamp and Filter n: ON PK Fc … Hz Gain … dB Q … are supported.');
    }
    const id=Number(m[1]);if(ids.has(id))err('Duplicate filter number.');ids.add(id);
    if(m[2].toUpperCase()==='OFF'){disabled++;continue;}
    if(m[3].toUpperCase()!=='PK')err('Active '+m[3]+' filters are unsupported; only PK is applied exactly. Nothing was changed.');
    const [hz,gain,q]=m.slice(4).map(Number);
    if(![hz,gain,q].every(Number.isFinite)||hz<15||hz>20000||gain< -18||gain>18||q<.1||q>18)err('Peak limits: 15–20,000 Hz, ±18 dB, Q 0.1–18.');
    if(parametric.length>=MAX_PROFILE_BANDS)err('At most '+MAX_PROFILE_BANDS+' active peak filters are supported.');
    parametric.push({hz,gain,q});
  }
  if(!parametric.length)throw Error('No active peak filters found.');
  return {preamp,parametric,disabled,hasPreamp};
}
const gain=d=>Math.pow(10,d/20);
function paramSet(p,v,ctx){p.cancelScheduledValues(ctx.currentTime);if(ctx.state==='running')p.setTargetAtTime(v,ctx.currentTime,.012);else p.value=v;}
export function createStudioGraph(ctx,source,destination=ctx.destination){
  const g=()=>ctx.createGain(),filter=(type,hz,q=1)=>{const f=ctx.createBiquadFilter();f.type=type;f.frequency.value=Math.min(hz,ctx.sampleRate*.475);f.Q.value=q;return f;};
  const direct=g(),effect=g(),trim=g(),bands=BANDS.map(h=>filter('peaking',h,1.35)),peaks=Array.from({length:MAX_PROFILE_BANDS},()=>filter('peaking',1000)),low=filter('lowshelf',130),high=filter('highshelf',3200);
  direct.gain.value=1;effect.gain.value=0;
  [source,trim,...bands,...peaks,low,high].reduce((a,b)=>(a.connect(b),b));
  source.connect(direct).connect(destination);
  // Upmix mono as speakers before applying the mid/side width matrix.
  const stereo=g(),split=ctx.createChannelSplitter(2),merge=ctx.createChannelMerger(2);
  stereo.channelCount=2;stereo.channelCountMode='explicit';high.connect(stereo).connect(split);
  const matrix=[g(),g(),g(),g()];
  for(let ch=0;ch<2;ch++)for(let out=0;out<2;out++){const n=matrix[ch*2+out];split.connect(n,ch);n.connect(merge,0,out);}
  const room=g(),delay=ctx.createDelay(.3),decay=g(),damp=filter('lowpass',3500),compress=ctx.createDynamicsCompressor();
  delay.delayTime.value=.071;decay.gain.value=.29;
  merge.connect(compress);merge.connect(room).connect(delay).connect(damp).connect(compress);
  damp.connect(decay).connect(delay);
  compress.attack.value=.007;compress.release.value=.18;
  // Bypass the compressor's lookahead delay unless night mode is active.
  const night=g(),day=g();merge.connect(day);damp.connect(day);day.connect(effect);
  compress.connect(night).connect(effect).connect(destination);
  const pan=ctx.createStereoPanner(),orbitDepth=g(),lfo=ctx.createOscillator();lfo.frequency.value=.088;lfo.connect(orbitDepth).connect(pan.pan);lfo.start();effect.disconnect();effect.connect(pan).connect(destination);
  const set=(p,v)=>paramSet(p,v,ctx);
  function apply(input){const s=normalizeStudio(input);set(direct.gain,s.direct?1:0);set(effect.gain,s.direct?0:1);
    set(trim.gain,gain(s.preamp));bands.forEach((f,i)=>set(f.gain,s.eq[i]));peaks.forEach((f,i)=>{const b=s.parametric[i];set(f.frequency,Math.min(b?.hz??1000,ctx.sampleRate*.475));set(f.Q,b?.q??1);set(f.gain,b&&b.hz<ctx.sampleRate*.49?b.gain:0);});
    set(low.gain,9*s.bass);set(high.gain,9*s.clarity);set(pan.pan,s.balance);set(orbitDepth.gain,s.orbit ? .75 : 0);
    const mid=s.sing ? .2 : 1,side=s.mono?0:s.width;matrix.forEach((n,i)=>set(n.gain,(i===0||i===3)?(mid+side)/2:(mid-side)/2));
    set(room.gain,s.room*.35);set(compress.threshold,-25);set(compress.ratio,4);set(compress.knee,7);
    set(night.gain,s.normalize?1:0);set(day.gain,s.normalize?0:1);
  }
  apply(FLAT);return {apply};
}
const graphs=new WeakMap();
function mediaGraph(audio){let x=graphs.get(audio);if(x)return x;const AC=globalThis.AudioContext||globalThis.webkitAudioContext;if(!AC)throw Error('Web Audio is unavailable in this browser.');
  const ctx=new AC();let source;try{source=ctx.createMediaElementSource(audio);x={ctx,...createStudioGraph(ctx,source)};}catch(e){if(!source){ctx.close().catch(()=>{});throw e;}source.disconnect();source.connect(ctx.destination);x={ctx,unavailable:true,apply(){}};}
  graphs.set(audio,x);return x;
}
function el(tag,props={},...kids){const n=document.createElement(tag);for(const [k,v] of Object.entries(props)){if(k.startsWith('on'))n.addEventListener(k.slice(2),v);else if(k==='class')n.className=v;else n.setAttribute(k,v);}
  n.append(...kids);return n;}
const fmt=(n,d=3)=>Number(n.toFixed(d)).toString(),db=n=>(n>0?'+':'')+fmt(n)+' dB';
const button=(txt,fn,cls='outline')=>el('button',{type:'button',class:cls,onclick:fn},txt);
const fxHz=n=>n>=1000?fmt(n/1000,2)+' kHz':fmt(n,0)+' Hz';
export function createStudio({audio,getNative=()=>null,onModeChange=()=>{}}={}){
  let s;try{s=normalizeStudio(JSON.parse(localStorage.getItem(KEY)));}catch{s=normalizeStudio();}
  let dialog,status,enabledBtn,compareBtn,controls,presetSelect,comparing=false,disposed=false,syncers=[],savedPreset='Custom';
  const capable=()=>typeof getNative()==='function'||Boolean(globalThis.AudioContext||globalThis.webkitAudioContext);
  const unsupported='Sound processing is unavailable in this browser. Speed and crossfade remain available.';
  let seq=0,applying=false,pending=false;const decks=new Map();let profileNote,profileRows;
  function textStatus(msg){if(status)status.textContent=msg;}
  function save(){try{localStorage.setItem(KEY,JSON.stringify(s));}catch{}}
  function sync(){if(!dialog)return;
    enabledBtn.textContent=!s.direct?'Studio on':'Studio off';enabledBtn.setAttribute('aria-pressed',String(!s.direct));
    compareBtn.textContent=comparing?'Return to Studio':'Compare original';compareBtn.disabled=s.direct;compareBtn.setAttribute('aria-pressed',String(comparing));
    controls.disabled=comparing;presetSelect.value=savedPreset;presetSelect.disabled=!capable();
    syncers.forEach(f=>f());if(profileRows){profileRows.replaceChildren(...s.parametric.slice(3).map((b,i)=>el('li',{},'Band '+(i+4)+': '+b.hz+' Hz · '+b.gain+' dB · Q '+b.q)));profileRows.hidden=s.parametric.length<=3;}
  }
  // Serialize native messages so a slow previous update cannot override a newer setting.
  async function apply(input){
    if(disposed)return false;
    if(input!==undefined){s=normalizeStudio(input);save();sync();}
    const revision=++seq,payload=normalizeStudio({...s,direct:s.direct||comparing});
    try{
      onModeChange(payload);const native=getNative();if(typeof native==='function'){
        pending=true;if(applying)return true;applying=true;
        try{while(pending&&!disposed){pending=false;await native(normalizeStudio({...s,direct:s.direct||comparing}));}}finally{applying=false;}
      }else for(const a of decks.keys()){
        a.playbackRate=payload.direct?1:payload.rate;
        if(capable()&&(!payload.direct||graphs.has(a))){const graph=mediaGraph(a);graph.apply(payload);if(graph.ctx.state==='suspended'&&!a.paused)void graph.ctx.resume().catch(()=>{});if(graph.unavailable){textStatus(unsupported);return false;}}
      }
      if(revision===seq)textStatus(!capable()?unsupported:comparing?'Comparing the unprocessed signal.':!s.direct?'Processing enabled.':'Original signal. Studio is bypassed.');return true;
    }catch{if(revision===seq)textStatus('Audio processing unavailable for this source or device.');return false;}
  }
  function change(fn,custom=true){fn();if(custom)savedPreset='Custom';s.direct=false;comparing=false;save();sync();void apply();}
  function range(parent,label,min,max,step,read,write,format){
    const out=el('output'),input=el('input',{type:'range',min,max,step,'aria-label':label});
    const l=el('label',{class:'es-range'},el('span',{},label),out,input);parent.append(l);
    input.addEventListener('input',()=>change(()=>write(Number(input.value))));
    syncers.push(()=>{input.disabled=!capable()&&!['Playback speed','Crossfade'].includes(label);input.value=String(read());const str=format(read());out.textContent=str;input.setAttribute('aria-valuetext',str);});
  }
  function build(){
    if(!document.querySelector('link[data-ellify-studio]')){const sheet=el('link',{rel:'stylesheet',href:new URL('./studio.css',import.meta.url).href,'data-ellify-studio':''});document.head.append(sheet);}
    dialog=el('dialog',{class:'es-dialog','aria-labelledby':'es-title'});const close=button('Close',()=>dialog.close());
    const hd=el('div',{class:'es-head'},el('div',{},el('small',{class:'eyebrow'},'PLAYBACK / AUDIO'),el('h2',{id:'es-title'},'Sound studio')),close);
    enabledBtn=button('Studio off',()=>{s.direct=!s.direct;comparing=false;save();sync();void apply();});compareBtn=button('Compare original',()=>{comparing=!comparing;sync();void apply();});
    presetSelect=el('select',{'aria-label':'Sound preset'});for(const p of ['Custom',...Object.keys(presets)])presetSelect.append(el('option',{value:p},p));
    presetSelect.onchange=()=>{const p=presetSelect.value;if(p==='Custom'){savedPreset=p;return;}change(()=>{s=normalizeStudio({...FLAT,...presets[p]});savedPreset=p;},false);};
    controls=el('fieldset',{class:'es-controls'});const bands=el('div',{class:'es-grid'});
    BANDS.forEach((hz,i)=>range(bands,fxHz(hz),-12,12,.5,()=>s.eq[i],v=>s.eq[i]=v,db));
    const param=el('div',{class:'es-grid'});for(let i=0;i<3;i++){range(param,'Band '+(i+1)+' center',15,20000,'any',()=>s.parametric[i].hz,v=>s.parametric[i].hz=v,fxHz);
    range(param,'Band '+(i+1)+' Q',.1,18,'any',()=>s.parametric[i].q,v=>s.parametric[i].q=v,n=>fmt(n));range(param,'Band '+(i+1)+' gain',-18,18,'any',()=>s.parametric[i].gain,v=>s.parametric[i].gain=v,db);}
    const fx=el('div',{class:'es-grid'});
    for(const [label,key,min,max,step,formatter] of [['Preamp','preamp',-18,12,.5,db],['Bass','bass',0,1,.05,n=>Math.round(n*100)+'%'],['Clarity','clarity',0,1,.05,n=>Math.round(n*100)+'%'],['Balance','balance',-1,1,.05,n=>n===0?'Center':Math.round(Math.abs(n)*100)+'% '+(n>0?'right':'left')],['Crossfade','crossfade',0,12,.5,n=>fmt(n)+' s'],['Stereo width','width',0,2,.05,n=>Math.round(n*100)+'%'],['Room','room',0,1,.05,n=>Math.round(n*100)+'%'],['Playback speed','rate',.5,2,.05,n=>fmt(n,2)+'x']])range(fx,label,min,max,step,()=>s[key],v=>s[key]=v,formatter);
    const switches=el('div',{class:'es-switches'});for(const [key,name] of [['normalize','Night leveling'],['mono','Mono output'],['sing','Reduce center vocals'],['orbit','Orbit pan']]){const check=el('input',{type:'checkbox'});check.onchange=()=>change(()=>s[key]=check.checked);syncers.push(()=>{check.checked=s[key];check.disabled=!capable();});switches.append(el('label',{},check,' '+name));}
    const profileFile=el('input',{type:'file',accept:'.txt,text/plain','aria-label':'Import AutoEQ profile'});
    profileNote=el('p',{class:'es-note',role:'status'},'Choose your own AutoEQ/Equalizer APO peak-only text profile. Up to 16 filters. Shelf filters are not supported. No measured headphone profiles are bundled.');
    profileRows=el('ol',{'aria-label':'Additional active filters'});
    profileFile.onchange=async()=>{const file=profileFile.files?.[0];if(!file)return;try{
      if(file.size>65536)throw Error('Choose a text profile smaller than 64 KB.');
      const parsed=parseAutoEQ(await file.text());
      change(()=>{s=normalizeStudio({...FLAT,direct:false,preamp:parsed.preamp,parametric:parsed.parametric,rate:s.rate,crossfade:s.crossfade});});
      profileNote.textContent='Imported '+parsed.parametric.length+' active filters, preamp '+parsed.preamp+' dB. '+parsed.disabled+' disabled filters skipped. '+(!parsed.hasPreamp?'No preamp supplied; 0 dB used. ': '')+'Higher frequencies outside the audio sample rate are inactive. Other effects reset. Extra bands are listed below.';
    }catch(e){profileNote.textContent=e.message;}finally{profileFile.value='';}};
    const clearProfile=button('Reset parametric filters',()=>{change(()=>{s.parametric=normalizeStudio().parametric;s.preamp=0;});profileNote.textContent='Parametric filters and preamp reset.';});
    syncers.push(()=>{profileFile.disabled=!capable();clearProfile.disabled=!capable();});
    controls.append(el('label',{class:'es-preset'},'Preset ',presetSelect),el('h3',{},'Graphic equalizer'),bands,
      el('details',{},el('summary',{},'Parametric equalizer'),el('label',{},'Import AutoEQ profile ',profileFile),profileNote,clearProfile,param,profileRows),el('details',{},el('summary',{},'Tone & space'),fx,switches));
    status=el('p',{class:'es-note',role:'status'});dialog.append(hd,el('div',{class:'es-actions'},enabledBtn,compareBtn),status,controls,
      el('p',{class:'es-note'},'Adjusting a control enables Studio. Lower the preamp when boosting bands. Bypass skips these effects; device and system processing may still apply.'));
    dialog.addEventListener('close',()=>{if(comparing){comparing=false;void apply();}});document.body.append(dialog);
  }
  function attachDeck(a){if(!a||decks.has(a)||disposed)return;const fn=()=>{if(!s.direct||graphs.has(a))void apply();};decks.set(a,fn);a.addEventListener('play',fn);}
  attachDeck(audio);
  return {open(){if(disposed)return;if(!dialog)build();sync();textStatus(!capable()?unsupported:!s.direct?'Processing enabled.':'Original signal. Studio is bypassed.');if(!dialog.open)dialog.showModal();},
    apply,attachDeck,getSettings:()=>normalizeStudio(s),dispose(){if(dialog?.open)dialog.close();disposed=true;for(const [a,fn] of decks){a.removeEventListener('play',fn);graphs.get(a)?.apply(FLAT);a.playbackRate=1;}decks.clear();dialog?.remove();}
  };
}
