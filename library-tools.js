/* Ellify local library tools. No network access, no remote URL resolution. */
const MiB=1048576, MAX_TEXT=2*MiB, MAX_TAG=8*MiB, MAX_ROWS=12000, MAX_LINES=16000;
const decoder=(b,codec='utf-8')=>new TextDecoder(codec).decode(b).replace(/^\uFEFF/,'');
const trim=v=>String(v??'').trim();
const short=(v,n=512)=>trim(v).slice(0,n);
const key=v=>trim(v).normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
function localText(b) {
 if(b[0]===255&&b[1]===254)return decoder(b,'utf-16le');
 if(b[0]===254&&b[1]===255)return decoder(b,'utf-16be');
 return decoder(b);
}
export function parseLyrics(text) {
 text=String(text).replace(/^\uFEFF/,''); if(text.length>MAX_TEXT)throw Error('Lyrics exceed the 2 MiB limit.');
 let lines=[],plain=[],offset=0;
 for(const raw of text.split(/\r\n?|\n/).slice(0,MAX_LINES)){
  const s=raw.trim(); if(!s)continue;
  const meta=s.match(/^\[(offset|ar|ti|al|au|by|length|re|ve):([^\]]*)\]$/i);
  if(meta){if(meta[1].toLowerCase()==='offset'&&/^[+-]?\d{1,7}$/.test(meta[2].trim()))offset=Number(meta[2].trim())/1000;continue}
  const stamps=[...s.matchAll(/\[(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?\]/g)];
  const value=short(s.replace(/\[(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?\]/g,'').replace(/<\d{1,3}:[0-5]\d(?:[.:]\d{1,3})?>/g,''),3000);
  if(!stamps.length){plain.push(s.slice(0,3000));continue}
  for(const [,m,sec,frac] of stamps){if(lines.length<MAX_LINES)lines.push({time:Number(m)*60+Number(sec)+Number('0.'+(frac||'0')),text:value})}
 }
 if(lines.length)return {synced:true,lines:lines.map(v=>({...v,time:Math.max(0,v.time-offset)})).sort((a,b)=>a.time-b.time)};
 if(plain.length)return {synced:false,lines:plain.map(text=>({time:null,text}))}; return null;
}
export function lyricIndex(lines,seconds){let lo=0,hi=lines.length;while(lo<hi){const m=(lo+hi)>>1;if(lines[m].time<=seconds)lo=m+1;else hi=m}return lo-1}
const ascii=b=>Array.from(b,v=>String.fromCharCode(v)).join('');
const synchsafe=b=>b.length===4&&!b.some(v=>v>127)?b.reduce((a,v)=>a*128+v,0):-1;
const be=b=>b.reduce((a,v)=>a*256+v,0);
function unsync(b){const a=new Uint8Array(b.length);let n=0;for(let i=0;i<b.length;i++){a[n++]=b[i];if(b[i]===255&&b[i+1]===0)i++}return a.subarray(0,n)}
function endAt(b,p,enc){const step=enc===1||enc===2?2:1;for(let i=p;i+step<=b.length;i+=step){if(b[i]===0&&(step===1||b[i+1]===0))return [i,i+step]}return [b.length,b.length]}
function decodeId(b,enc,hint){try{let codec=['windows-1252','utf-16le','utf-16be','utf-8'][enc];if(enc===1&&(b[0]===254&&b[1]===255||hint==='be'&&!(b[0]===255&&b[1]===254)))codec='utf-16be';return decoder(b,codec).replace(/\0+$/,'')}catch{return ''}}
function idLyrics(b,isSync){
 const enc=b[0],p=isSync?6:4;if(enc>3||b.length<=p||isSync&&b[4]!==2)return null; // Only milliseconds; not MPEG frames.
 const [e,start]=endAt(b,p,enc);if(e===b.length)return null;
 const hint=b[p]===254&&b[p+1]===255?'be':'le';if(!isSync)return parseLyrics(decodeId(b.subarray(start),enc,hint));
 let i=start,lines=[];while(i<b.length&&lines.length<MAX_LINES){const [z,k]=endAt(b,i,enc);if(k+4>b.length)break;const text=short(decodeId(b.subarray(i,z),enc,hint),3000);lines.push({text,time:be(b.subarray(k,k+4))/1000});i=k+4}
 return lines.length?{synced:true,lines:lines.sort((a,b)=>a.time-b.time)}:null;
}
function cover(bytes){if(bytes.length<12||bytes.length>2*MiB)return null;let mime;
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)mime='image/jpeg';
 if(bytes[0]===137&&ascii(bytes.subarray(1,4))==='PNG'&&bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10)mime='image/png';
 if(ascii(bytes.subarray(0,4))==='RIFF'&&ascii(bytes.subarray(8,12))==='WEBP')mime='image/webp';
 return mime?{mime,data:bytes.slice()}:null;
}
export function parseID3Extras(input){
 const b=input instanceof Uint8Array?input:new Uint8Array(input),r={};if(ascii(b.subarray(0,3))!=='ID3'||b.length<10)return r;
 const v=b[3],size=synchsafe(b.subarray(6,10));if(![2,3,4].includes(v)||size<0||size>MAX_TAG||size+10>b.length)return r;
 let data=b.subarray(10,10+size);if(v<=3&&b[5]&128)data=unsync(data);let i=0;
 if(b[5]&64){if(v===2||data.length<4)return r;const ext=v===4?synchsafe(data.subarray(0,4)):be(data.subarray(0,4))+4;if(ext<4||ext>data.length)return r;i=ext}
 for(let frame=0;i+(v===2?6:10)<=data.length&&frame<4096;frame++){
  const h=v===2?6:10,id=ascii(data.subarray(i,i+(v===2?3:4)));if(!/^[A-Z0-9]{3,4}$/.test(id))break;
  const rawsize=data.subarray(i+(v===2?3:4),i+(v===2?6:8)),n=v===4?synchsafe(rawsize):be(rawsize),flags=v===2?0:data[i+9];
  if(n<=0||i+h+n>data.length)break;let bytes=data.subarray(i+h,i+h+n);i+=h+n;if((v===3&&flags&224)||(v===4&&flags&76))continue;
  if(v===4&&flags&1)bytes=bytes.subarray(4);if(v===4&&(flags&2||b[5]&128))bytes=unsync(bytes);
  if(['USLT','ULT','SLT','SYLT'].includes(id)&&bytes.length<=MAX_TEXT){const lyr=idLyrics(bytes,id==='SLT'||id==='SYLT');if(lyr&&(!r.lyrics||lyr.synced))r.lyrics=lyr}
  if((id==='APIC'||id==='PIC')&&!r.picture&&bytes[0]<4){let p=id==='PIC'?4:endAt(bytes,1,0)[1];if(p>=bytes.length)continue;p=endAt(bytes,p+1,bytes[0])[1];const pic=cover(bytes.subarray(p));if(pic)r.picture=pic}
 }
 return r;
}
const le32=(bytes,p)=>new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(p,true);
async function flacExtras(file){
 const r={};let p=4;for(let i=0;i<128&&p+4<=file.size&&p<MAX_TAG;i++){const h=new Uint8Array(await file.slice(p,p+4).arrayBuffer()),n=be(h.subarray(1,4)),kind=h[0]&127;p+=4;if(p+n>file.size||p+n>MAX_TAG)break;
  if((kind===4||kind===6)&&n<=MAX_TEXT+4096){const b=new Uint8Array(await file.slice(p,p+n).arrayBuffer());if(kind===4&&b.length>=8){let k=4+le32(b,0);if(k+4<=n){const count=le32(b,k);k+=4;for(let j=0;j<count&&j<4096&&k+4<=n;j++){const size=le32(b,k);k+=4;if(k+size>n)break;const value=decoder(b.subarray(k,k+size));k+=size;const m=value.match(/^(LYRICS|UNSYNCEDLYRICS|SYNCEDLYRICS)=([\s\S]*)$/i);if(m){const l=parseLyrics(m[2]);if(l&&(!r.lyrics||l.synced))r.lyrics=l}}}}
   if(kind===6&&!r.picture&&n>=32){let k=8+be(b.subarray(4,8));if(k+4<=n){k+=4+be(b.subarray(k,k+4))+16;if(k+4<=n){const size=be(b.subarray(k,k+4));k+=4;if(k+size<=n){const pic=cover(b.subarray(k,k+size));if(pic)r.picture=pic}}}}}
  p+=n;if(h[0]&128)break;
 }return r;
}
async function mp4Extras(file){
 const r={};let seen=0;async function walk(p,end,context,depth){if(depth>6)return;while(p+8<=end&&++seen<=1000){const h=new Uint8Array(await file.slice(p,p+16).arrayBuffer());let n=be(h.subarray(0,4)),off=8;const type=ascii(h.subarray(4,8));
  if(n===0)n=end-p;else if(n===1){if(h.length<16||be(h.subarray(8,12))>0)return;n=be(h.subarray(12,16));off=16}if(n<off||n>end-p)return;
  if(type==='data'&&n>=off+8&&n<MAX_TEXT+100&&(context==='©lyr'||context==='covr')){const b=new Uint8Array(await file.slice(p+off+8,p+n).arrayBuffer());if(context==='covr'){const pic=cover(b);if(pic)r.picture=pic}else{const l=parseLyrics(localText(b));if(l)r.lyrics=l}}
  else if(['moov','udta','meta','ilst','©lyr','covr'].includes(type))await walk(p+off+(type==='meta'?4:0),p+n,type,depth+1);
  p+=n;
 }}await walk(0,file.size,'',0);return r;
}
export async function inspectSidecarOrTags(file){const ext=short(file?.name).split('.').pop().toLowerCase();
 if(['lrc','txt'].includes(ext)){if(file.size>MAX_TEXT)throw Error('Lyrics exceed the 2 MiB limit.');return {lyrics:parseLyrics(localText(new Uint8Array(await file.arrayBuffer())))}}
 if(!file?.slice)return {};const head=new Uint8Array(await file.slice(0,10).arrayBuffer());if(ascii(head.subarray(0,4))==='fLaC')return flacExtras(file);if(ascii(head.subarray(4,8))==='ftyp')return mp4Extras(file);if(head.length<10||ascii(head.subarray(0,3))!=='ID3')return {};
 const size=synchsafe(head.subarray(6));return size>0&&size<=MAX_TAG?parseID3Extras(await file.slice(0,10+size).arrayBuffer()):{};
}
let dbp;async function db(){if(!dbp)dbp=new Promise((res,rej)=>{const r=indexedDB.open('ellify-local-library-tools',1);r.onupgradeneeded=()=>r.result.createObjectStore('extra');r.onsuccess=()=>res(r.result);r.onerror=()=>{dbp=null;rej(r.error)}});return dbp}
export async function getTrackExtras(id){if(!id)return {};const d=await db();return new Promise((ok,no)=>{const q=d.transaction('extra').objectStore('extra').get(id);q.onsuccess=()=>ok(q.result||{});q.onerror=()=>no(q.error)})}
export async function saveTrackExtras(id,extra){if(!id||!extra||(!extra.lyrics&&!extra.picture))return;const d=await db();return new Promise((ok,no)=>{const tx=d.transaction('extra','readwrite'),s=tx.objectStore('extra'),q=s.get(id);q.onsuccess=()=>s.put({...q.result,...(extra.lyrics?{lyrics:extra.lyrics}:{}),...(extra.picture?{picture:extra.picture}:{})},id);tx.oncomplete=ok;tx.onabort=()=>no(tx.error||Error('Unable to save local track details.'))})}
export async function deleteTrackExtras(id){const d=await db();return new Promise((ok,no)=>{const t=d.transaction('extra','readwrite');t.objectStore('extra').delete(id);t.oncomplete=ok;t.onabort=()=>no(t.error)})}
function csv(text){const rows=[];let row=[],value='',quote=false;const delim=text.split(/\r?\n/)[0].includes('\t')?'\t':',';
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'&&(quote||!value)){if(quote&&text[i+1]==='"'){value+='"';i++}else quote=!quote}
 else if(c===delim&&!quote){row.push(value);value=''}else if((c==='\n'||c==='\r')&&!quote){if(c==='\r'&&text[i+1]==='\n')i++;row.push(value);rows.push(row);row=[];value='';if(rows.length>MAX_ROWS)throw Error('Playlist exceeds 12,000 entries.')}
 else value+=c}
 if(quote)throw Error('Malformed quoted CSV field.');row.push(value);rows.push(row);const head=rows.shift().map(x=>key(x).replace(/[^a-z0-9]/g,''));return rows.filter(r=>r.some(x=>x.trim())).map(r=>Object.fromEntries(head.map((k,i)=>[k,r[i]||''])));
}
const field=(v)=>typeof v==='string'?short(v):Array.isArray(v)?v.map(o=>field(o)).filter(Boolean).join(', '):v&&typeof v==='object'?short(v.name||v.title):'';
function record(o){if(typeof o==='string')return entry(o);if(!o||typeof o!=='object')return null;const t=o.track||o;
 const title=field(t.trackname||t.trackName||t.track_name||t['Track Name']||t.name||t.title||t.master_metadata_track_name||t.attributes?.name);
 const artist=field(t['Artist Name(s)']||t.artistnames||t.artistname||t.artistName||t.artist_name||t.artists||t.artist||t.artist_names||t.master_metadata_album_artist_name||t.attributes?.artistName);
 const ref=short(t.trackuri||t.trackurl||t.uri||t.url||t.path||t.location||t.spotify_track_uri);
 return title||ref?{title,artist,ref}:null}
function entry(ref,display=''){ref=short(ref,1500);const split=display.indexOf(' - ');return {ref,title:split>=0?display.slice(split+3):display,artist:split>=0?display.slice(0,split):''}}
export function parsePlaylist(name,text){
 text=String(text).replace(/^\uFEFF/,'');if(text.length>MAX_TEXT)throw Error('Playlist exceeds 2 MiB.');const ext=short(name).split('.').pop().toLowerCase();let rows=[],title=short(name.replace(/\.[^.]+$/,''),80);
 if(ext==='csv'||ext==='tsv'){rows=csv(text).map(record)}
 else if(ext==='json'){let x;try{x=JSON.parse(text)}catch{throw Error('Invalid playlist JSON.')}let items=Array.isArray(x)?x:(x.items||x.tracks?.items||x.tracks||x.data||x.songs||x.playlist?.tracks);if(!Array.isArray(items))throw Error('Expected a track list in this JSON export.');if(items.length>MAX_ROWS)throw Error('Playlist exceeds 12,000 entries.');rows=items.map(record);title=short(x.name||x.title||title,80)}
 else if(ext==='pls'||/^\s*\[playlist\]/i.test(text)){const items=new Map();for(const line of text.split(/\r?\n/)){const m=line.match(/^(File|Title)(\d+)=(.*)$/i);if(!m)continue;const i=Number(m[2]),o=items.get(i)||{};o[m[1].toLowerCase()]=m[3].trim();items.set(i,o)}rows=[...items.entries()].sort((a,b)=>a[0]-b[0]).map(([,o])=>entry(o.file||'',o.title||''))}
 else {let display='';for(const line of text.split(/\r?\n/)){const l=line.trim();if(!l)continue;if(/^#EXTINF:[^,]*,/i.test(l)){display=short(l.slice(l.indexOf(',')+1));continue}if(/^#PLAYLIST:/i.test(l)){title=short(l.slice(10),80);continue}if(l.startsWith('#'))continue;rows.push(entry(l,display));display=''}}
 rows=rows.filter(Boolean);if(rows.length>MAX_ROWS)throw Error('Playlist exceeds 12,000 entries.');if(!rows.length)throw Error('No track references found.');return {name:title||'Imported playlist',entries:rows};
}
function basename(path){let b=String(path||'').replace(/\\/g,'/').split('/').pop()||'';try{b=decodeURIComponent(b)}catch{}return b}
function filename(t){if(t.fileName||t.filename||t.path)return basename(t.fileName||t.filename||t.path);try{return basename(JSON.parse(t.key)[0])}catch{return ''}}
export function matchPlaylist(entries,tracks){
 const map=new Map();const add=(k,id)=>{if(!k)return;const x=map.get(k);if(x)x.add(id);else map.set(k,new Set([id]))};
 for(const t of tracks){if(!t?.id)continue;const ti=key(t.title),ar=key(t.artist),fn=key(filename(t));if(ti){add('t:'+ti,t.id);if(ar)add('a:'+ar+'\0'+ti,t.id)}if(fn)add('f:'+fn,t.id);if(t.sourceUri)add('u:'+t.sourceUri,t.id)}
 const ids=[],bad=[],seen=new Set();let repeats=0;for(const e of entries){let candidates=[];if(e.ref)candidates.push('u:'+e.ref);if(e.artist&&e.title)candidates.push('a:'+key(e.artist)+'\0'+key(e.title));
 const remote=/^[a-z][\w+.-]*:/i.test(e.ref)&&!/^([a-z]:[\\/]|file:)/i.test(e.ref);if(!remote&&e.ref)candidates.push('f:'+key(basename(e.ref)));if(!e.artist&&e.title)candidates.push('t:'+key(e.title));if(!remote&&!e.artist&&e.ref)candidates.push('t:'+key(basename(e.ref).replace(/\.[^.]+$/,'')));
 const set=candidates.map(k=>map.get(k)).find(s=>s?.size);if(set?.size===1){const id=set.values().next().value;if(!seen.has(id)){ids.push(id);seen.add(id)}else repeats++}else bad.push({label:short(e.title||basename(e.ref)||'Reference',80),reason:set?'ambiguous':'not in library'})}
 return {ids,unmatched:bad,repeats};
}

export const parseLrc = parseLyrics;

let activeDialog;
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const button=(txt,fn,cls='outline')=>{const b=node('button',txt,cls);b.type='button';b.onclick=fn;return b};
export function openLibraryTools(api={}){
 activeDialog?.close();const d=node('dialog'),head=node('div',null,'dialogtitle'),title=node('h3','Library tools'),body=node('div'),menu=node('div'),msg=node('p','', 'muted');
 const token=crypto.randomUUID();title.id='ellt-'+token;d.setAttribute('aria-labelledby',title.id);d.dataset.ellifyLibraryTools='';msg.setAttribute('role','status');
 head.append(title,button('Close',()=>d.close()));d.append(head,menu,body,msg);document.body.append(d);
 if(!document.querySelector('link[data-ellt-css]')){const link=node('link');link.rel='stylesheet';link.href=new URL('./library-tools.css',import.meta.url).href;link.dataset.elltCss='';document.head.append(link)}menu.className='lt-tabs';
 const all=()=>typeof api.tracks==='function'?api.tracks():api.tracks||[],cur=()=>{const v=api.current?.();return v?.id??v},pos=()=>Number(api.position?.())||0;
 let tick=0,url=null,generation=0;const clear=()=>{generation++;clearInterval(tick);if(url)URL.revokeObjectURL(url);url=null;body.replaceChildren();msg.textContent=''};
 const err=e=>{msg.textContent=e?.message||String(e)},run=fn=>async(...args)=>{try{await fn(...args)}catch(e){err(e)}};
 const labelFor=(labelText,element)=>{const l=node('label',labelText);l.append(element);return l};
 const picker=(accept,text,handle)=>{const i=node('input');i.type='file';i.accept=accept;i.setAttribute('aria-label',text);i.onchange=run(async()=>{const f=i.files[0];if(f)await handle(f);i.value=''});return labelFor(text,i)};
 function playlists(){
  body.append(node('h4','Import playlist'),node('p','Match an exported track list to music already in your library. Ellify never fetches a remote playlist or downloads audio.','muted'));
  let preview=node('div');const choice=picker('.m3u,.m3u8,.pls,.csv,.tsv,.json,.txt','Choose a playlist export',async f=>{
   preview.replaceChildren();msg.textContent='';if(f.size>MAX_TEXT)throw Error('Playlist exceeds 2 MiB.');const parsed=parsePlaylist(f.name,localText(new Uint8Array(await f.arrayBuffer()))),result=matchPlaylist(parsed.entries,all());
   const name=node('input');name.value=parsed.name;name.maxLength=80;
   preview.append(node('p',result.ids.length+' matched · '+result.unmatched.length+' unresolved · '+result.repeats+' duplicate'+(result.repeats===1?'':'s')),labelFor('Playlist name',name));
   if(result.unmatched.length){const more=node('details'),s=node('summary','Unresolved references'),ls=node('ul');for(const m of result.unmatched.slice(0,40))ls.append(node('li',m.label+' — '+m.reason));more.append(s,ls);if(result.unmatched.length>40)more.append(node('small','Showing the first 40 unresolved entries.'));preview.append(more)}
   const create=button('Create matched playlist',run(async()=>{const n=short(name.value,80);if(!n)throw Error('Enter a playlist name.');if(!api.createPlaylist)throw Error('Playlist creation is not connected.');const ids=result.ids.filter(x=>all().some(t=>t.id===x));if(!ids.length)throw Error('These tracks are no longer in the library.');create.disabled=true;try{await api.createPlaylist(n,ids);api.onStatus?.('Created '+n+' with '+ids.length+' tracks.');d.close()}catch(e){create.disabled=false;throw e}}),'primary');create.disabled=!result.ids.length;preview.append(create);
  });body.append(choice,preview,node('p','Supports M3U/M3U8, PLS, CSV, TSV and JSON track lists. A service link alone contains no local track list; export titles and artists for reliable matching.','muted'));
 }
 function search(){
  body.append(node('h4','Search metadata'));const inp=node('input');inp.type='search';inp.placeholder='Title, artist, album or file format';const out=node('div',null,'lt-results');function refresh(){const q=key(inp.value),hits=all().filter(t=>[t.title,t.artist,t.album,t.format].some(v=>key(v).includes(q)));out.replaceChildren();if(!hits.length)out.append(node('p','No matching tracks.','muted'));else for(const t of hits.slice(0,100)){const b=button(t.title+(t.artist?' · '+t.artist:''),run(async()=>{if(api.playTrack)await api.playTrack(t.id);d.close()}),'lt-line outline');b.disabled=!api.playTrack;out.append(b)}if(hits.length>100)out.append(node('small','Showing the first 100 matches.'))}body.append(labelFor('Search your library',inp),out);inp.oninput=refresh;refresh();
 }
 function lyrics(){
  body.append(node('h4','Lyrics & artwork'));const ts=all();if(!ts.length){body.append(node('p','Import a track first to attach lyrics.','muted'));return}
  const sel=node('select');sel.setAttribute('aria-label','Track for lyrics');for(const t of ts){const o=node('option',t.title+(t.artist?' · '+t.artist:''));o.value=t.id;sel.append(o)}if(cur()&&ts.some(t=>t.id===cur()))sel.value=cur();
  const view=node('div'),g=generation;let latest=0,follow=true,lastTrack=cur();
  const reload=run(async()=>{const serial=++latest,id=sel.value,extra=await getTrackExtras(id);if(g!==generation||serial!==latest||!d.open)return;if(url)URL.revokeObjectURL(url);url=null;clearInterval(tick);view.replaceChildren();const lrc=extra.lyrics;
   if(extra.picture?.data){const im=node('img',null,'lt-cover');im.alt='Embedded cover';url=URL.createObjectURL(new Blob([extra.picture.data],{type:extra.picture.mime}));im.src=url;view.append(im)}
   if(lrc?.lines?.length){const search=node('input');search.type='search';search.placeholder='Find a line';search.setAttribute('aria-label','Find a lyric line');const results=node('div',null,'lt-results'),info=node('p',lrc.synced?'Timed lyrics · select a line to seek in the playing track.':'Plain lyrics · no timestamps.','muted');
    let idx=-2,page=-1,filter='',offset=0;const stamp=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
    const pageInfo=node('small'),back=button('Previous lines',()=>{offset=Math.max(0,offset-100);paint(true,false)}),next=button('Next lines',()=>{offset+=100;paint(true,false)});
    const paint=(force=false,autofollow=true)=>{const query=key(search.value),a=lrc.synced&&cur()===id?lyricIndex(lrc.lines,pos()):-1;
     if(query!==filter){offset=0;filter=query}if(autofollow&&!query&&a>=0&&idx!==a)offset=Math.floor(a/100)*100;
     if(!force&&idx===a&&page===offset)return;idx=a;page=offset;const matches=lrc.lines.map((l,i)=>({l,i})).filter(({l})=>!query||key(l.text).includes(query));offset=Math.min(offset,Math.max(0,Math.floor((matches.length-1)/100)*100));const group=matches.slice(offset,offset+100);results.replaceChildren();back.disabled=offset===0;next.disabled=offset+100>=matches.length;
     pageInfo.textContent=matches.length?(offset+1)+'–'+(offset+group.length)+' of '+matches.length:'No matches';
     for(const {l,i} of group){const action=lrc.synced&&api.seek&&cur()===id;const b=action?button(stamp(l.time)+'  '+(l.text||'♪'),run(()=>api.seek(l.time)),'lt-line outline'):node('p',l.text||'♪','lt-line');if(i===a)b.setAttribute('aria-current','true');results.append(b)}
     if(autofollow&&!query&&a>=0){const active=results.querySelector('[aria-current=true]');if(active){const r=active.getBoundingClientRect(),p=results.getBoundingClientRect();if(r.bottom>p.bottom||r.top<p.top)results.scrollTop+=r.top-p.top-results.clientHeight*.35}}
    };search.oninput=()=>paint(true,false);view.append(info,search,results,back,pageInfo,next);paint(true);
    tick=setInterval(()=>{if(follow&&cur()&&cur()!==lastTrack&&ts.some(t=>t.id===cur())){lastTrack=cur();sel.value=lastTrack;reload()}else paint()},420);
   }else view.append(node('p','No local lyrics attached to this track.','muted'));
  });
  const choose=picker('.lrc,.txt,.mp3,.aac,.aiff,.aif,.flac,.m4a,.mp4','Attach lyrics or read tagged audio',async f=>{const id=sel.value,x=await inspectSidecarOrTags(f);if(!x.lyrics&&!x.picture)throw Error('No supported lyrics or artwork found. Choose an LRC or plain-text sidecar, or an audio file with supported ID3, FLAC or MP4 tags.');await saveTrackExtras(id,x);if(g===generation){msg.textContent='Saved locally for this track.';await reload()}});
  sel.onchange=()=>{follow=false;reload()};body.append(labelFor('Track',sel),choose,view);reload();
 }
 const sections={playlists:['Playlists',playlists],lyrics:['Lyrics',lyrics],search:['Search',search]};function show(k){clear();for(const b of menu.children)b.setAttribute('aria-pressed',String(b.dataset.section===k));sections[k][1]()}
 for(const [k,[text]] of Object.entries(sections)){const b=button(text,()=>show(k));b.dataset.section=k;menu.append(b)}
 d.onclose=()=>{clear();d.remove();if(activeDialog===d)activeDialog=null};activeDialog=d;d.showModal();show(api.tab in sections?api.tab:'playlists');return d;
}
