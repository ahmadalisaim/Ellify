// Ellify: local collection browsing, queue curation, and playback surfaces.
const clean = value => String(value ?? '').trim();
const fold = value => clean(value).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase();
const clock = seconds => Number.isFinite(seconds) && seconds >= 0 ? Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0') : '0:00';
const byTitle = (a,b) => clean(a).localeCompare(clean(b),undefined,{numeric:true,sensitivity:'base'});
const read = (ctx,key,fallback) => typeof ctx[key] === 'function' ? ctx[key]() : (ctx[key] ?? fallback);
export function collection(tracks, by='artist', query='') {
  const groups = new Map(), terms = fold(query).split(/\s+/).filter(Boolean);
  for (const t of tracks) {
    if (!t || !t.id) continue;
    const artist = clean(t.artist), album = clean(t.album), albumArtist = clean(t.albumArtist)||artist;
    const label = by === 'album' ? album||'Unknown album' : artist||'Unknown artist';
    const sub = by === 'album' ? albumArtist||'Unknown artist' : '';
    const key = JSON.stringify([fold(label),fold(sub)]);
    const hay = fold([label,sub,t.title,artist,album].join(' '));
    if (!terms.every(s=>hay.includes(s))) continue;
    if (!groups.has(key)) groups.set(key,{key,label,sub,tracks:[]});
    groups.get(key).tracks.push(t);
  }
  return [...groups.values()].sort((a,b)=>byTitle(a.label,b.label)||byTitle(a.sub,b.sub));
}
// A finite, intentional queue: seed first, then related/favorite tracks mixed with variety.
// Only IDs in the supplied, locally authorized collection can appear.
export function localMix(tracks, seedId, favorites=[], limit=30, random=Math.random) {
  const unique = new Map(tracks.filter(t=>t?.id).map(t=>[t.id,t]));
  if (!unique.size || !(limit>0)) return [];
  const favorite = new Set(favorites), seed = unique.get(seedId) ?? [...unique.values()][Math.min(unique.size-1,Math.floor(random()*unique.size))];
  unique.delete(seed.id);
  const related=[],fresh=[];
  for(const t of unique.values()) {
    const similar=(fold(t.artist)&&fold(t.artist)===fold(seed.artist)) || (fold(t.genre)&&fold(t.genre)===fold(seed.genre)) || (fold(t.album)&&fold(t.album)===fold(seed.album)) || favorite.has(t.id);
    (similar?related:fresh).push(t.id);
  }
  for(const arr of [related,fresh]) for(let i=arr.length-1;i>0;i--){const j=Math.min(i,Math.floor(random()*(i+1)));[arr[i],arr[j]]=[arr[j],arr[i]]}
  const out=[seed.id];
  while(out.length<limit && (related.length||fresh.length)) {
    const a=related.length && (!fresh.length || out.length%3!==0)?related:fresh;
    out.push(a.pop());
  }
  return out;
}
const styleURL = new URL('./experience.css',import.meta.url).href;
function ensureStyle(doc){if(!doc.head.querySelector('link[data-ellify-experience]')){const link=doc.createElement('link');link.rel='stylesheet';link.href=styleURL;link.dataset.ellifyExperience='';doc.head.append(link)}}
const active = new WeakMap();
export function openExperience(opts){let instance=active.get(opts);if(!instance){instance=createExperience(opts);active.set(opts,instance)}instance.open();return instance}
export function createExperience(ctx={}) {
  const doc=ctx.document??document,win=doc.defaultView;
  const n=(tag,text,cls)=>{const a=doc.createElement(tag);if(text!=null)a.textContent=text;if(cls)a.className=cls;return a};
  const guard=fn=>async(...args)=>{try{return await fn?.(...args)}catch(e){ctx.onStatus?.('Playback action failed: '+(e?.message||e))}};
  const button=(label,fn,cls)=>{const b=n('button',label,cls);b.type='button';b.addEventListener('click',guard(fn));return b};
  const lib=()=>read(ctx,'tracks',[])||[],id=()=>read(ctx,'current',null);
  const media=ctx.mediaSession===false?null:(ctx.mediaSession??win?.navigator?.mediaSession);
  const handlers=[],views=new Set();let speech=null,dlg=null,results,search,mode='artist',detail='',shown=48,mini=null,compact=false;
  let lastId,lastTrack=null,lastMeta='',lastSecond=-1,lastDuration=-1,lastPlaying=null;
  function track(){const key=id();if(key!==lastId||!lastTrack||lastTrack.id!==key){lastId=key;lastTrack=key?lib().find(t=>t.id===key):null}return lastTrack}
  function sync() {
    const t=track(),p=Number(read(ctx,'position',0))||0,d=Number(read(ctx,'duration',0))||Number(t?.duration)||0,play=Boolean(read(ctx,'playing',false));
    for(const v of views){if(!v.root.isConnected){views.delete(v);continue}v.title.textContent=t?.title||'Nothing playing';v.author.textContent=[t?.artist,t?.album].filter(Boolean).join(' · ')||'Local collection';
      v.toggle.textContent=play?'Pause':'Play';v.range.disabled=!t||d<=0||!ctx.seek;v.range.max=String(Math.max(1,d));if(!v.sliding)v.range.value=String(Math.min(d,p));v.timer.textContent=clock(v.sliding?Number(v.range.value):p)+' / '+clock(d)}
    if(media)try {
      const key=t?JSON.stringify([t.id,t.title,t.artist,t.album]):'';
      if(key!==lastMeta){lastMeta=key;media.metadata=t && typeof win.MediaMetadata==='function'?new win.MediaMetadata({title:t.title||'Untitled',artist:t.artist||'',album:t.album||''}):null}
      if(lastPlaying!==play || !t)media.playbackState=t?(play?'playing':'paused'):'none';
      if(d>0&&(Math.floor(p)!==lastSecond||d!==lastDuration||lastPlaying!==play)){media.setPositionState?.({duration:d,position:Math.max(0,Math.min(p,d)),playbackRate:Number(read(ctx,'rate',1))||1})}else if(!t&&lastDuration>0){media.setPositionState?.()}
    }catch{}
    lastDuration=d;lastSecond=Math.floor(p);lastPlaying=play;
  }
  const jump=seconds=>ctx.seek?.(Math.max(0,Math.min(Number(read(ctx,'duration',track()?.duration))||0,seconds)));
  const action=(key,fn)=>{if(!media?.setActionHandler)return;try{media.setActionHandler(key,guard(fn));handlers.push(key)}catch{}};
  if(ctx.toggle){action('play',()=>!read(ctx,'playing',false)&&ctx.toggle());action('pause',()=>read(ctx,'playing',false)&&ctx.toggle())}
  if(ctx.seek){action('seekto',e=>Number.isFinite(e.seekTime)&&jump(e.seekTime));for(const [act,sign] of [['seekbackward',-1],['seekforward',1]])action(act,e=>jump(Number(read(ctx,'position',0))+sign*(e.seekOffset||10)))}
  if(ctx.previous)action('previoustrack',ctx.previous);if(ctx.next)action('nexttrack',ctx.next);
  function deck(){const root=n('div',null,'deck'),title=n('strong'),author=n('small'),range=n('input'),timer=n('small'),line=n('div',null,'range'),controls=n('div',null,'controls');
    range.type='range';range.min='0';range.step='.1';range.setAttribute('aria-label','Listening position');
    const toggle=button('Play',ctx.toggle,'accent'),v={root,title,author,range,timer,toggle,sliding:false};views.add(v);
    range.oninput=()=>{v.sliding=true;timer.textContent=clock(Number(range.value))+' / '+clock(Number(range.max))};range.onchange=guard(async()=>{v.sliding=false;await jump(Number(range.value));sync()});range.onblur=()=>{v.sliding=false};
    if(ctx.previous)controls.append(button('Previous',ctx.previous));if(ctx.toggle)controls.append(toggle);if(ctx.next)controls.append(button('Next',ctx.next));line.append(range,timer);root.append(title,author,line,controls);return root}
  function fill(){
    if(!results||!search)return;const groups=collection(lib(),mode,search.value),group=detail&&groups.find(g=>g.key===detail);results.replaceChildren();
    const items=group?group.tracks:groups;
    if(group){const back=button('← All '+(mode==='album'?'albums':'artists'),()=>{detail='';shown=48;fill();results.querySelector('button')?.focus()});results.append(back)}
    for(const item of items.slice(0,shown)){
      const b=group?button(item.title||'Untitled',()=>ctx.playTrack?.(item.id)):button(item.label,()=>{detail=item.key;shown=48;fill();results.querySelector('button')?.focus()});
      b.append(n('small',group?(item.album||item.artist||item.format||'Local audio'):[item.sub,item.tracks.length+' track'+(item.tracks.length===1?'':'s')].filter(Boolean).join(' · ')));results.append(b)
    }
    if(!items.length)results.append(n('p',lib().length?'No matching tracks.':'Import some music to explore your collection.','hint'));
    if(items.length>shown)results.append(button('Show more',()=>{shown+=48;fill()}))
  }
  async function pop(){if(!win?.documentPictureInPicture?.requestWindow)return;
    const w=await win.documentPictureInPicture.requestWindow({width:370,height:215});if(mini&&mini!==w&&!mini.closed)mini.close();mini=w;
    ensureStyle(w.document);w.document.body.classList.add('ellify-exp-mini');
    w.document.title='Ellify · Mini player';const wrapper=w.document.createElement('div');wrapper.className='ellify-exp';wrapper.append(deck());w.document.body.replaceChildren(wrapper);
    w.addEventListener('pagehide',()=>{if(mini===w)mini=null},{once:true});dlg?.close();sync()}
  function stopVoice(){if(speech){try{speech.abort()}catch{}speech=null}}
  async function addOnDeviceVoice(bar,input){
    const R=win?.SpeechRecognition??win?.webkitSpeechRecognition,lang=String(win?.navigator?.language||'en-US');if(!R||!('processLocally' in R.prototype)||typeof R.available!=='function')return;
    
    const mic=button('Voice search',async()=>{if(await R.available({langs:[lang],processLocally:true})!=='available'){ctx.onStatus?.('No installed on-device speech model. Type your search instead.');return}if(!dlg?.open||!bar.isConnected)return;if(speech){stopVoice();mic.textContent='Voice search';return}const r=new R();r.processLocally=true;if(r.processLocally!==true)return;r.lang=lang;r.continuous=false;r.interimResults=false;r.onresult=e=>{if(!dlg?.open||!input.isConnected)return;const txt=e.results?.[0]?.[0]?.transcript;if(!txt)return;input.value=String(txt).slice(0,200);input.dispatchEvent(new Event('input'))};r.onend=()=>{if(speech===r)speech=null;mic.textContent='Voice search'};r.onerror=()=>ctx.onStatus?.('On-device voice search is unavailable. You can type instead.');speech=r;try{r.start();mic.textContent='Stop listening'}catch(e){speech=null;throw e}});mic.title='Use installed on-device speech recognition only';bar.append(mic)
  }
  function paint(){stopVoice();dlg.replaceChildren();ensureStyle(doc);const title=n('h2',compact?'Now playing':'Explore library'),top=n('div',null,'top');top.append(title,button('Close',()=>dlg.close()));dlg.append(top);
    if(!compact)dlg.append(n('p','Artists, albums and mixes from your own collection.','hint'));
    dlg.append(deck());const bar=n('div',null,'bar');bar.append(button(compact?'Browse library':'Compact view',()=>{compact=!compact;paint();dlg.querySelector('button')?.focus()}));
    if(win?.documentPictureInPicture?.requestWindow)bar.append(button('Pop out player',pop));dlg.append(bar);
    if(!compact){if(ctx.startMix){const mix=button('Start local mix',async()=>{const ids=localMix(lib(),id(),read(ctx,'favorites',[]));if(ids.length){await ctx.startMix(ids);ctx.onStatus?.('Local mix: '+ids.length+' tracks in Up next.');sync()}},'accent');mix.disabled=!lib().length;mix.title='Replace Up next with a mix from your library';bar.prepend(mix);dlg.append(n('p','Starting a local mix replaces Up next.','hint'))}
      const nav=n('div',null,'bar');for(const [key,label] of [['artist','Artists'],['album','Albums']]){const b=button(label,()=>{mode=key;detail='';shown=48;paint();search.focus()});b.setAttribute('aria-pressed',String(mode===key));nav.append(b)}
      search=n('input',null,'query');search.type='search';search.placeholder='Search artists, albums or tracks';search.setAttribute('aria-label',search.placeholder);search.oninput=()=>{detail='';shown=48;fill()};results=n('div',null,'results');dlg.append(nav,search,results);void addOnDeviceVoice(nav,search);fill()}
    sync()}
  function open(){if(dlg?.open){dlg.focus();return}if(!dlg){dlg=n('dialog',null,'ellify-exp');dlg.setAttribute('aria-label','Explore library and player');doc.body.append(dlg);dlg.addEventListener('click',e=>{if(e.target===dlg){const r=dlg.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dlg.close()}});dlg.addEventListener('close',()=>{stopVoice();dlg.replaceChildren();results=search=null;sync()})}
    mode='artist';detail='';shown=48;compact=false;lastTrack=null;dlg.showModal();paint()}
  function dispose(){stopVoice();dlg?.remove();if(mini&&!mini.closed)mini.close();views.clear();for(const key of handlers){try{media.setActionHandler(key,null)}catch{}}if(media)try{media.metadata=null;media.playbackState='none';media.setPositionState?.()}catch{}active.delete(ctx)}
  return {open,update:sync,dispose};
}