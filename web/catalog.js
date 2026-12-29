// Catalog metadata only. No stream, preview, artwork URLs or credentials are loaded.
// Live search: https://performance-partners.apple.com/search-api (iTunes Search API).
// Starter title/artist/album facts: MusicBrainz core data CC0, https://musicbrainz.org/doc/About/Data_License
const groups=[
 ['Fleetwood Mac','Rumours','8608c0dc-99dd-491e-b8f8-28f2ad0b4d82',['Dreams','Don’t Stop','Go Your Own Way','Songbird']],
 ['The Dave Brubeck Quartet','Time Out','eb8a3ae0-9e49-47ba-9c78-6986b2665a2d',['Take Five','Blue Rondo à la Turk','Strange Meadow Lark','Three to Get Ready']],
 ['Daft Punk','Random Access Memories','f6758afb-ecff-410e-8979-b131cfa3c6d3',['Get Lucky','Give Life Back to Music','The Game of Love','Giorgio by Moroder']]
];
const str=(v,n=250)=>typeof v==='string'?v.trim().slice(0,n):'';
export const STARTER_CATALOG=Object.freeze(groups.flatMap(([artist,album,id,titles])=>titles.map(title=>Object.freeze({title,artist,album,source:'MusicBrainz · CC0',reference:'https://musicbrainz.org/release/'+id}))));
const normalized=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function filterCatalog(rows,query){const words=normalized(query).split(' ').filter(Boolean);return rows.filter(r=>words.every(w=>normalized([r.title,r.artist,r.album].join(' ')).includes(w)));}
export function matchLocal(row,tracks){
 const name=normalized(row.title),artist=normalized(row.artist),album=normalized(row.album);
 if(!name||!artist)return null;
 const matches=(Array.isArray(tracks)?tracks:[]).filter(t=>t?.id&&normalized(t.title)===name&&normalized(t.artist)===artist);
 if(matches.length===1)return matches[0];
 const full=matches.filter(t=>album&&normalized(t.album)===album);
 return full.length===1?full[0]:null;
}
export function providerURL(value){
 try{const u=new URL(String(value));if(u.protocol!=='https:'||u.port||u.username||u.password||!['music.apple.com','itunes.apple.com'].includes(u.hostname))return null;
 if(!/^\/[a-z]{2}\/(album|song|artist|search)(\/|$)/i.test(u.pathname))return null;
 const clean=new URL(u.origin+u.pathname);for(const key of ['i','term'])if(u.searchParams.has(key))clean.searchParams.set(key,u.searchParams.get(key).slice(0,250));return clean.href;
 }catch{return null;}
}
function searchLink(term,country='US'){const c=/^[A-Z]{2}$/.test(country)?country:'US';return 'https://music.apple.com/'+c.toLowerCase()+'/search?term='+encodeURIComponent(String(term).slice(0,200));}
export function parseCatalog(payload){
 const seen=new Set(),out=[];
 for(const raw of Array.isArray(payload?.results)?payload.results.slice(0,30):[]){
  if(raw?.kind!=='song'||raw.wrapperType!=='track')continue;
  const title=str(raw.trackName),artist=str(raw.artistName),album=str(raw.collectionName),url=providerURL(raw.trackViewUrl);
  if(!title||!artist||!url)continue;
  const key=[title,artist,album].map(normalized).join('|');if(seen.has(key))continue;seen.add(key);
  out.push({title,artist,album,providerUrl:url,source:'Apple iTunes Search'});
 }
 return out;
}
let lastStart=-Infinity;
const cache=new Map();
export async function searchCatalog(query,{country='US',fetcher=globalThis.fetch,signal,now=()=>performance.now()}={}){
 query=str(query,100);if(query.length<2)throw Error('Enter at least two characters.');
 if(!/^[A-Z]{2}$/.test(country))throw Error('Choose a supported storefront.');
 const key=country+'|'+normalized(query);
 if(cache.has(key))return cache.get(key).map(r=>({...r}));
 if(now()-lastStart<3500)throw Error('Please wait a few seconds before another live search.');
 lastStart=now();
 const url=new URL('https://itunes.apple.com/search');
 url.search=new URLSearchParams({term:query,country,media:'music',entity:'song',explicit:'No',limit:'30'});
 const ctrl=new AbortController(),cancel=()=>ctrl.abort();signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)ctrl.abort();
 const timer=setTimeout(cancel,16000);
 try{
  let res;
  try{res=await fetcher(url.href,{signal:ctrl.signal,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',headers:{Accept:'application/json'}});}
  catch{throw Error('Catalog search is unavailable. Try again when online, or search Apple Music directly.');}
  if(!res.ok)throw Error('Catalog search is temporarily unavailable (HTTP '+res.status+').');
  const reader=res.body?.getReader();if(!reader)throw Error('No catalog response.');
  const chunks=[];let total=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>2*1024*1024){await reader.cancel();throw Error('Catalog response too large.');}chunks.push(value);}}finally{reader.releaseLock();}
  let payload;try{payload=JSON.parse(await new Blob(chunks).text());}catch{throw Error('Catalog returned an invalid response.');}
  const out=parseCatalog(payload);if(cache.size>=20)cache.delete(cache.keys().next().value);cache.set(key,out);return out.map(r=>({...r}));
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
}
function applyStyle(){if(!document.querySelector('#ellify-catalog-style')){const link=document.createElement('link');link.rel='stylesheet';link.id='ellify-catalog-style';link.href=new URL('./catalog.css',import.meta.url).href;document.head.append(link);}}
export function renderCatalog(container,{platform='web',onStatus,tracks,playTrack,onImport,onServer,openProvider,fetcher=globalThis.fetch}={}){
 applyStyle();
 const isAndroid=platform==='android',native=['windows','desktop','android'].includes(platform)||!!globalThis.__TAURI__, root=document.createElement('section');
 root.className='elf-catalog';root.setAttribute('aria-label','Music catalog');
 root.innerHTML=`<div class="catalog-head"><div><small>DISCOVER · CATALOG METADATA</small><h2>Explore music</h2><p>Browse real song titles, artists and albums. Catalog entries are not audio files. Play matching songs from your own library or open the official music service.</p></div><div class="catalog-buttons" data-role="library"></div></div>
 <form data-role="search"><label>Search title, artist or album<input type="search" name="query" placeholder="Try Fleetwood Mac or jazz…" maxlength="100"></label><label>Storefront<select name="country"><option value="US">United States</option><option value="NL">Netherlands</option><option value="GB">United Kingdom</option><option value="DE">Germany</option><option value="PK">Pakistan</option><option value="IN">India</option></select></label><button type="submit">Search online catalog</button></form>
 <p class="catalog-notice">Starter titles: MusicBrainz core data (CC0). Live results: Apple iTunes Search. No audio or artwork retrieved. External services may require a subscription or purchase.</p><div data-role="status" role="status" aria-live="polite"></div><div data-role="list" class="catalog-list"></div>`;
 container.replaceChildren(root);const q=s=>root.querySelector(s), form=q('form'),list=q('[data-role=list]'),button=form.querySelector('button');
 let active=null,disposed=false,online=null,sequence=0;
 function report(t){q('[data-role=status]').textContent=t;onStatus?.(t);}
 function btn(label,action){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=action;return b;}
 if(onImport)q('[data-role=library]').append(btn('Add my music',onImport));
 if(onServer)q('[data-role=library]').append(btn(isAndroid?'Open music servers in browser':'Connect my server',onServer));
 if(isAndroid){button.textContent='Search offline titles';form.country.disabled=true;}
 function link(url,label='Open in Apple Music ↗'){
  if(native){
   return btn(label.replace(' ↗',''),async()=>{if(openProvider){try{await openProvider(url);return;}catch{}}
    try{await navigator.clipboard.writeText(url);report('Apple Music website address copied. Open it in your browser.');}
    catch{report('Open in your browser: '+url);}
   });
  }
  const a=document.createElement('a');a.textContent=label;a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.referrerPolicy='no-referrer';return a;
 }
 function draw(){
  const rows=online??filterCatalog(STARTER_CATALOG,form.query.value), local=typeof tracks==='function'?tracks():tracks;
  list.replaceChildren();if(!rows.length){const p=document.createElement('p');p.textContent='No matching catalog titles.';list.append(p);return;}
  for(const [i,row] of rows.entries()){
   const article=document.createElement('article'),art=document.createElement('div'),detail=document.createElement('div'),title=document.createElement('strong'),meta=document.createElement('small'),source=document.createElement('small'),actions=document.createElement('div');
   article.className='catalog-card';art.className='catalog-art';art.dataset.color=String(i%4);art.setAttribute('aria-hidden','true');art.textContent='♪';detail.className='catalog-info';title.textContent=row.title;meta.textContent=[row.artist,row.album].filter(Boolean).join(' · ');source.textContent=row.source+' · metadata only';detail.append(title,meta,source);actions.className='catalog-buttons';
   const match=matchLocal(row,local);if(match&&playTrack)actions.append(btn('Play from my library',()=>playTrack(match.id)));
   actions.append(link(row.providerUrl||searchLink(row.title+' '+row.artist,form.country.value)));
   if(native&&!openProvider)actions.lastElementChild.textContent='Copy Apple Music link';
   article.append(art,detail,actions);list.append(article);
  }
 }
 form.query.oninput=()=>{sequence++;active?.abort();online=null;button.disabled=false;report('Showing offline starter titles. Submit to search the online catalog.');draw();};
 form.country.onchange=()=>{sequence++;active?.abort();online=null;button.disabled=false;draw();};
 form.onsubmit=async e=>{e.preventDefault();if(isAndroid){online=null;draw();report('Offline starter matches. Search the official Apple Music website for more titles.');return;}
  const ticket=++sequence,ctrl=new AbortController();active?.abort();active=ctrl;button.disabled=true;report('Searching Apple catalog metadata…');
  try{const rows=await searchCatalog(form.query.value,{country:form.country.value,fetcher,signal:ctrl.signal});if(disposed||ticket!==sequence)return;online=rows;draw();report(rows.length+' catalog '+(rows.length===1?'match':'matches')+'.');}
  catch(err){if(!disposed&&ticket===sequence){online=null;draw();report(err.message);}}
  finally{if(!disposed&&ticket===sequence)button.disabled=false;}
 };
 if(isAndroid){const bar=q('[data-role=library]');const action=link(searchLink(form.query.value||'music'),openProvider?'Search Apple Music in browser':'Copy Apple Music search');action.onclick=async()=>{const url=searchLink(form.query.value||'music');if(openProvider){try{await openProvider(url);return;}catch{}}try{await navigator.clipboard.writeText(url);report('Search address copied. Open it in your browser.');}catch{report('Open in browser: '+url);}};bar.append(action);}
 draw();return {dispose(){disposed=true;active?.abort();root.remove();},refresh:draw};
}
export function openCatalog(options){
 document.querySelector('dialog.elf-catalog-modal')?.close();const d=document.createElement('dialog'),close=document.createElement('button'),host=document.createElement('div');d.className='elf-catalog-modal';d.setAttribute('aria-label','Music catalog');close.type='button';close.textContent='Close';close.className='catalog-close';close.onclick=()=>d.close();d.append(close,host);document.body.append(d);
 const panel=renderCatalog(host,options);const previous=document.activeElement;d.addEventListener('close',()=>{panel.dispose();d.remove();previous?.focus?.();},{once:true});d.showModal();return {close:()=>d.close()};
}
