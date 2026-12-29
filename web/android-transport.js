// Android exposes this bridge only on the packaged offline origin. No arbitrary path operations.
export function createAndroidTransport(){
 const b=globalThis.EllifyNative;
 if(location.origin!=='https://appassets.androidplatform.net'||!b||typeof b.request!=='function'||!b.ready())return null;
 const inflight=new Map();let seq=0;
 globalThis.__ellifyAndroidResult=(id,data)=>{const p=inflight.get(id);if(!p)return;inflight.delete(id);clearTimeout(p.timer);if(data.error)p.reject(new Error(data.error));else p.resolve(data.value)};
 function invoke(command,args={}){return new Promise((resolve,reject)=>{const id='call_'+(++seq);const timer=setTimeout(()=>{inflight.delete(id);reject(Error('Android operation timed out.'))},command==='import_music'?900000:120000);inflight.set(id,{resolve,reject,timer});try{b.request(id,command,JSON.stringify(args))}catch(e){inflight.delete(id);clearTimeout(timer);reject(e)}})}
 async function importLegacy(track,blob){if(!blob||!track||typeof track.id!=='string')throw Error('Missing local audio');let started=await invoke('legacy_begin',{id:track.id,size:blob.size});if(!started)return (await invoke('library')).find(t=>t.id===track.id);
  try{for(let i=0;i<blob.size;i+=192*1024){const bytes=new Uint8Array(await blob.slice(i,i+192*1024).arrayBuffer());let raw='';for(let j=0;j<bytes.length;j+=8192)raw+=String.fromCharCode(...bytes.subarray(j,j+8192));await invoke('legacy_chunk',{id:track.id,data:btoa(raw)})}return await invoke('legacy_finish',{track,size:blob.size})}
  catch(e){await invoke('legacy_cancel',{id:track.id}).catch(()=>{});throw e}}
async function openStudio(){
  const initial=await invoke('studio_status');
  let dialog=document.querySelector('#android-studio');
  if(!dialog){dialog=document.createElement('dialog');dialog.id='android-studio';dialog.className='es-dialog';document.body.append(dialog)}
  if(!document.querySelector('link[data-android-studio]')){const sheet=document.createElement('link');sheet.rel='stylesheet';sheet.href=new URL('./studio.css',import.meta.url).href;sheet.dataset.androidStudio='1';document.head.append(sheet)}
  const make=(tag,txt,cls)=>{let e=document.createElement(tag);if(txt!=null)e.textContent=txt;if(cls)e.className=cls;return e};
  const h=make('div',null,'es-head');h.append(make('h2','Android sound studio'));let close=make('button','Close','outline');close.type='button';close.onclick=()=>dialog.close();h.append(close);
  const msg=make('p',initial.available?'Device-supported audio effects. System output processing may still apply.':'Start a local track first to discover audio effects supported by your device.','es-note');
  dialog.replaceChildren(h,msg);if(!initial.available){dialog.showModal();return}
  let settings={direct:initial.direct,eq:(initial.bands||[]).map(b=>b.gain),bass:initial.bass||0,loudness:initial.loudness||0,rate:initial.rate||1};
  const bypass=make('button',settings.direct?'Studio off':'Studio on','outline');bypass.type='button';bypass.setAttribute('aria-pressed',String(!settings.direct));dialog.append(bypass);
  let changed=false,applying=false;async function apply(){changed=true;if(applying)return;applying=true;try{while(changed){changed=false;const result=await invoke('studio_set',{settings});if(!result.available){msg.textContent='Audio session ended. Reopen Studio after starting a track.';return}msg.textContent=settings.direct?'Effects bypassed. Android system processing may still apply.':'Android session effects enabled where supported.';for(const item of controls){if(item.kind==='eq'&&(!result.bands||!result.bands[item.i])){item.input.disabled=true;msg.textContent='One or more audio effects are unavailable on this device.'}else if(item.kind==='bass'&&!result.bassSupported||item.kind==='loudness'&&!result.loudnessSupported||item.kind==='rate'&&!result.rateSupported){item.input.disabled=true;msg.textContent='One or more audio effects are unavailable on this device.'}}}}catch(e){msg.textContent=e.message||'Audio effect unavailable.'}finally{applying=false}}
  const controls=[];const grid=make('div',null,'es-grid');dialog.append(grid);
  const toggle=()=>{bypass.textContent=settings.direct?'Studio off':'Studio on';bypass.setAttribute('aria-pressed',String(!settings.direct))};
  bypass.onclick=()=>{settings.direct=!settings.direct;toggle();void apply()};
  function range(name,kind,i,min,max,step,v,write,format){const label=make('label',null,'es-range'),out=make('output',format(v)),input=make('input');input.type='range';input.min=min;input.max=max;input.step=step;input.value=v;input.setAttribute('aria-label',name);input.oninput=()=>{const n=Number(input.value);write(n);out.textContent=format(n);settings.direct=false;toggle();void apply()};label.append(make('span',name),out,input);grid.append(label);controls.push({kind,i,input})}
  (initial.bands||[]).forEach((band,i)=>range(band.hz>=1000?(band.hz/1000).toFixed(1)+' kHz':Math.round(band.hz)+' Hz','eq',i,band.min,band.max,.5,band.gain,n=>settings.eq[i]=n,n=>n.toFixed(1)+' dB'));
  if(initial.bassSupported)range('Bass boost','bass',0,0,1,.05,settings.bass,n=>settings.bass=n,n=>Math.round(n*100)+'%');
  if(initial.loudnessSupported)range('Loudness gain','loudness',0,0,12,.5,settings.loudness,n=>settings.loudness=n,n=>n.toFixed(1)+' dB');
  if(initial.rateSupported)range('Playback speed','rate',0,.5,2,.05,settings.rate,n=>settings.rate=n,n=>n.toFixed(2)+'x');
  if(!controls.length)msg.textContent='No supported audio effects were detected for this session.';
  dialog.append(make('p','Band count and frequency depend on Android audio hardware. Lower volume before boosting. This is not exclusive or bit-perfect output.','es-note'));dialog.showModal();
 }

 return {invoke,importLegacy,openStudio,syncQueue:(ids,repeat,shuffle)=>invoke('queue',{ids,repeat,shuffle}),capabilities:{background:true,mediaSession:true,folder:false}};
}
