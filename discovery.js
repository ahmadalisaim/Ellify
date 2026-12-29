// Local discovery bookmarks. No directory/network request, stream extraction or playback.
// The starter list points to official websites, not media files or unlicensed aggregators.
export const STARTERS=Object.freeze([
 {id:'npo',kind:'Radio',name:'NPO Luister',url:'https://npo.nl/luister',tags:'Netherlands · public radio'},
 {id:'bbc',kind:'Radio',name:'BBC Radio',url:'https://www.bbc.co.uk/radio',tags:'United Kingdom · public radio'},
 {id:'spotify',kind:'Music service',name:'Spotify',url:'https://open.spotify.com/',tags:'Official web player'},
 {id:'apple',kind:'Music service',name:'Apple Music',url:'https://music.apple.com/',tags:'Official music website'},
 {id:'youtube',kind:'Music service',name:'YouTube Music',url:'https://music.youtube.com/',tags:'Official music website'},
 {id:'tidal',kind:'Music service',name:'TIDAL',url:'https://tidal.com/',tags:'Official music website'},
 {id:'deezer',kind:'Music service',name:'Deezer',url:'https://www.deezer.com/',tags:'Official music website'},
 {id:'bandcamp',kind:'Music service',name:'Bandcamp',url:'https://bandcamp.com/',tags:'Artist and label catalogue'}
].map(x=>Object.freeze(x)));
const KEY='ellify.discovery.v1', MAX=200;
export function normalizePage(value){
 let u;try{u=new URL(String(value).trim())}catch{throw Error('Use a full HTTPS website URL.')}
 if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.port)throw Error('Use an HTTPS webpage address without login details, a query, a port or fragment.');
 const host=u.hostname.toLowerCase(),path=decodeURIComponent(u.pathname).toLowerCase();
 if(host==='localhost'||host.endsWith('.localhost')||host.endsWith('.local')||!host.includes('.')||/^[\d.]+$/.test(host)||host.startsWith('['))throw Error('Enter a public official website, not a local or IP address.');
 if(/\.(mp3|wav|flac|aac|ogg|opus|m4a|m4p|m3u8?|pls|mp4|webm|zip|exe|apk|dmg|msi)(\/|$)/i.test(path)||/\/(stream|streams|download|downloads|rest|api)(\/|$)/i.test(path))throw Error('Save a webpage, not a stream, download or API address.');
 if(u.href.length>1000)throw Error('Website address is too long.');
 return u.href;
}
const cleanText=(v,m)=>typeof v==='string'?v.trim().slice(0,m):'';
export function validateReference(row){
 if(!row||!['Radio','Music service','Other'].includes(row.kind))throw Error('Choose a reference category.');
 const name=cleanText(row.name,80);if(!name)throw Error('Enter a name.');
 return {name,kind:row.kind,url:normalizePage(row.url),tags:cleanText(row.tags,120)};
}
export function normalizeImport(text){
 if(typeof text!=='string'||text.length>256*1024)throw Error('Reference file is too large.');
 const parsed=JSON.parse(text);if(parsed?.format!=='ellify-discovery'||parsed.version!==1||!Array.isArray(parsed.references)||parsed.references.length>MAX)throw Error('Choose an Ellify references JSON export.');
 return parsed.references.map(validateReference);
}
function getRows(storage){
 try{const raw=storage.getItem(KEY);return raw?normalizeImport(raw):[];}catch{return [];}
}
function serial(rows){return JSON.stringify({format:'ellify-discovery',version:1,references:rows},null,2);}
function addRows(existing,rows){
 const next=[...existing],seen=new Set(existing.map(x=>x.url));
 for(const row of rows){if(!seen.has(row.url)){next.push(row);seen.add(row.url);}}
 if(next.length>MAX)throw Error('At most '+MAX+' saved websites.');return next;
}
export function filterReferences(rows,query='',kind='All'){
 const words=String(query).toLowerCase().trim().split(/\s+/).filter(Boolean);
 return rows.filter(x=>(kind==='All'||x.kind===kind)&&words.every(w=>[x.name,x.tags,x.url].join(' ').toLowerCase().includes(w)));
}
export function openDiscovery({platform='',storage=globalThis.localStorage,onStatus}={}){
 document.querySelector('dialog.elf-discovery')?.close();
 const prev=document.activeElement, d=document.createElement('dialog'), native=platform==='windows'||platform==='desktop'||platform==='android'||!!globalThis.__TAURI__||!!globalThis.EllifyAndroid;
 d.className='elf-discovery';d.setAttribute('aria-label','Discover music websites');
 if(!document.querySelector('#ellify-discovery-style')){const link=document.createElement('link');link.id='ellify-discovery-style';link.rel='stylesheet';link.href=new URL('./discovery.css',import.meta.url).href;document.head.append(link);}
 d.innerHTML=`<header><div><small>DISCOVERY · WEBSITE REFERENCES</small><h2>Find a listening source</h2></div><button type="button" data-do="close">Close</button></header>
 <p>Discover official music and radio websites and keep your own shortcuts. They open outside Ellify; availability, ads, accounts and subscriptions depend on each service. Nothing is streamed, downloaded or contacted by this panel.</p>
 <div class="discovery-filter"><label>Search references<input type="search" data-role="query" placeholder="Station, service, country…"></label><label>Category<select data-role="kind"><option>All</option><option>Radio</option><option>Music service</option><option>Other</option></select></label></div>
 <div class="discovery-tabs" role="group" aria-label="Reference view"><button data-view="starter" aria-pressed="true" type="button">Official starters</button><button data-view="saved" aria-pressed="false" type="button">Saved websites</button><button data-do="add" type="button">+ Add website</button></div>
 <form hidden data-role="editor"><h3 data-role="editor-title">Add a website</h3><div class="discovery-filter"><label>Name<input name="name" required maxlength="80"></label><label>Category<select name="kind"><option>Radio</option><option>Music service</option><option>Other</option></select></label></div><label>Official HTTPS webpage<input type="url" name="url" placeholder="https://example.com/radio" maxlength="1000" required></label><label>Tags / region (optional)<input name="tags" maxlength="120"></label><small>Only save websites you trust. Stream and download links are not supported.</small><div class="discovery-tabs"><button type="submit">Save website</button><button data-do="cancel" type="button">Cancel</button></div></form>
 <div data-role="list" class="discovery-list" aria-label="Websites"></div>
 <div class="discovery-tabs"><button data-do="export" type="button">Export references</button><button data-do="import" type="button">Import references</button><input data-role="file" type="file" accept=".json,application/json" hidden></div>
 <p role="status" aria-live="polite"></p>`;
 const q=x=>d.querySelector(x), editor=q('[data-role=editor]'), list=q('[data-role=list]'),query=q('[data-role=query]'),kind=q('[data-role=kind]');
 let rows=getRows(storage),view='starter',editing=null;
 function inform(s){q('[role=status]').textContent=s;onStatus?.(s);}
 function save(next){try{storage.setItem(KEY,serial(next));rows=next;render();return true;}catch{inform('Could not save your references to this device.');return false;}}
 function select(v){view=v;for(const b of d.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed',String(b.dataset.view===view));render();}
 function button(label,action){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=action;return b;}
 function edit(index=null){editing=index;editor.reset();q('[data-role=editor-title]').textContent=index===null?'Add a website':'Edit saved website';if(index!==null){for(const k of ['name','kind','url','tags'])editor.elements[k].value=rows[index][k];}editor.hidden=false;editor.elements.name.focus();}
 function render(){
  list.replaceChildren();const source=view==='starter'?STARTERS:rows;
  for(const item of filterReferences(source,query.value,kind.value)){
   const box=document.createElement('article'),title=document.createElement('strong'),meta=document.createElement('small'),host=document.createElement('small'),actions=document.createElement('div');box.className='discovery-card';actions.className='discovery-tabs';title.textContent=item.name;meta.textContent=item.kind+(item.tags?' · '+item.tags:'');host.textContent=item.url;host.className='discovery-host';box.append(title,meta,host,actions);
   if(native){actions.append(button('Copy website address',async()=>{try{await navigator.clipboard.writeText(item.url);inform('Copied website address. Open it in your browser.');}catch{inform('Copy the website address shown above into your browser.');}}));}
   else{const a=document.createElement('a');a.textContent='Open website ↗';a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';a.referrerPolicy='no-referrer';actions.append(a);}
   if(view==='starter'){const saved=rows.some(x=>x.url===item.url);const b=button(saved?'Saved':'Save website',()=>{try{if(save(addRows(rows,[validateReference(item)])))inform('Website saved.');}catch(e){inform(e.message);}});b.disabled=saved;actions.append(b);}
   else{const i=rows.indexOf(item);actions.append(button('Edit',()=>edit(i)),button('Remove',()=>{if(save(rows.filter((_,idx)=>idx!==i)))inform('Website removed.');}));}
   list.append(box);
  }
  if(!list.children.length){const p=document.createElement('p');p.textContent='No matching websites. Add your own trusted source or adjust the search.';list.append(p);}
 }
 editor.onsubmit=e=>{e.preventDefault();try{const item=validateReference(Object.fromEntries(new FormData(editor)));const next=[...rows];if(next.some((v,i)=>v.url===item.url&&i!==editing))throw Error('This website is already saved.');if(editing===null){if(next.length>=MAX)throw Error('At most '+MAX+' saved websites.');next.push(item);}else next[editing]=item;if(save(next)){editor.hidden=true;select('saved');inform('Website saved.');}}catch(e){inform(e.message);}};
 q('[data-do=add]').onclick=()=>edit();
 q('[data-do=cancel]').onclick=()=>{editor.hidden=true;editing=null;};
 q('[data-do=close]').onclick=()=>d.close();
 q('[data-do=export]').onclick=()=>{const url=URL.createObjectURL(new Blob([serial(rows)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='ellify-references.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);inform('Reference export prepared (no media).');};
 const file=q('[data-role=file]');q('[data-do=import]').onclick=()=>file.click();
 file.onchange=async()=>{try{const f=file.files[0];if(!f)return;if(f.size>256*1024)throw Error('Reference file is too large.');const imported=normalizeImport(await f.text());if(save(addRows(rows,imported))){select('saved');inform('References imported (duplicates skipped).');}}catch{inform('Could not import: select a valid Ellify references JSON with public HTTPS webpages.');}finally{file.value='';}};
 for(const b of d.querySelectorAll('[data-view]'))b.onclick=()=>select(b.dataset.view);
 query.oninput=kind.onchange=render;
 d.addEventListener('close',()=>{d.remove();prev?.focus?.();},{once:true});document.body.append(d);d.showModal();render();query.focus();return {close:()=>d.close()};
}
