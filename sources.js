// Ellify: opt-in, read-only client for the listener's own music server.
// OpenSubsonic: https://opensubsonic.github.io/docs/extensions/formpost/
// https://opensubsonic.github.io/docs/extensions/apikeyauth/
// Credentials never enter a URL, storage, link, or host callback.
const LIMIT = 80 * 1024 * 1024, META = 2 * 1024 * 1024, PAGE = 30;
const allowed = new Set(['ping','search3','getRandomSongs','stream']);
const txt = (v, n=300) => typeof v === 'string' ? v.slice(0,n) : '';
export function normalizeSource(s) {
  let u;
  try { u = new URL(String(s).trim()); } catch { throw Error('Enter your server’s full HTTPS address.'); }
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash)
    throw Error('Use an HTTPS server address without login details, a query, or a fragment.');
  u.pathname = u.pathname.replace(/\/+$/, '').replace(/\/rest$/i,'') + '/';
  return u.href;
}
async function bounded(r, max, signal) {
  if (Number(r.headers.get('content-length')) > max) { await r.body?.cancel(); throw Error('This response exceeds the memory limit.'); }
  const reader = r.body?.getReader();
  if (!reader) throw Error('The server returned an empty response.');
  const chunks=[]; let bytes=0;
  try {
    for (;;) {
      if (signal.aborted) throw Error('Request stopped.');
      const {done,value}=await reader.read();
      if(done) break;
      bytes += value.byteLength;
      if (bytes>max) { await reader.cancel(); throw Error('This response exceeds the memory limit.'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return new Blob(chunks,{type:r.headers.get('content-type')?.split(';')[0] || 'application/octet-stream'});
}
export function createSourceClient({server, apiKey='', username='', password='', fetcher=globalThis.fetch}) {
  const base=normalizeSource(server);
  if (!(apiKey && !username && !password || !apiKey && username && password)) throw Error('Choose an API key or enter a username and password.');
  if ([apiKey,username,password].some(k=>typeof k!=='string'||k.length>2048)) throw Error('Invalid credentials.');
  let credentials=apiKey ? {apiKey} : {u:username,p:password};
  apiKey=username=password='';
  const active=new Set(), listed=new Map();
  async function req(method, params={}, binary=false) {
    if (!credentials || !allowed.has(method)) throw Error('Session disconnected.');
    const ac=new AbortController();active.add(ac);
    const timer=setTimeout(()=>ac.abort(),binary?120000:20000);
    try {
      const url=new URL('rest/'+method+'.view',base);
      const body=new URLSearchParams({...params,...credentials,c:'Ellify',v:'1.16.1',f:'json'});
      let r;
      try { r=await fetcher(url.href,{method:'POST',body,signal:ac.signal,mode:'cors',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'}); }
      catch {throw Error(ac.signal.aborted?'Request stopped or timed out.':'Could not reach this server. Check HTTPS, the server address and its CORS settings.');}
      if(!r.ok) throw Error(r.status===401||r.status===403?'Server denied access. Check this account’s credentials.':'Server request failed (HTTP '+r.status+').');
      const type=(r.headers.get('content-type')||'').toLowerCase();
      if(binary && !type.includes('json')) {
        if(!type.startsWith('audio/') && !type.startsWith('application/octet-stream') && !type.startsWith('application/ogg')) throw Error('Server did not return an audio file.');
        const bytes=await bounded(r,LIMIT,ac.signal);
        if(!bytes.size) throw Error('Server returned no audio.');
        return bytes;
      }
      let data;
      const blob=await bounded(r,META,ac.signal);
      try { data=JSON.parse(await blob.text())['subsonic-response']; } catch {throw Error('Not a compatible music API. Check the server address.');}
      if(data?.status!=='ok') {
        const c=Number(data?.error?.code);
        throw Error([40,41,42,43,44].includes(c)?'Authentication was refused. Check credentials and your server’s selected authentication method.':'Server rejected this request. A compatible OpenSubsonic server with form POST is required.');
      }
      if(binary) throw Error('Server did not return audio.');
      return data;
    }finally{clearTimeout(timer);active.delete(ac);}
  }
  return {
    ping: async()=>{await req('ping');},
    search: async(query='',offset=0)=>{
      query=String(query).trim().slice(0,200);
      const d=query ? (await req('search3',{query,songCount:String(PAGE),songOffset:String(Math.max(0,Math.floor(offset)||0)),artistCount:'0',albumCount:'0'})).searchResult3
        : (await req('getRandomSongs',{size:String(PAGE)})).randomSongs;
      const songs=Array.isArray(d?.song)?d.song:[];
      return songs.slice(0,PAGE).filter(x=>typeof x.id==='string' && x.id.length && x.id.length<=512 && !x.isVideo).map(x=>{
        const track={id:x.id,title:txt(x.title)||'Untitled track',artist:txt(x.artist)||'Unknown artist',album:txt(x.album),duration:Math.min(86400,Math.max(0,Number(x.duration)||0)),format:txt(x.suffix,10).toUpperCase()};
        listed.set(track.id,track);return {...track};
      });
    },
    audio:async(id)=>{if(!listed.has(id)) throw Error('Select a track from this connected library.');return req('stream',{id},true);},
    cancelRequests:()=>{for(const a of active)a.abort();},
    disconnect:()=>{credentials=null;listed.clear();for(const a of active)a.abort();active.clear();}
  };
}
export function openSources({onTracks,onPlay,onStatus,platform='',fetcher=globalThis.fetch}={}) {
  document.querySelector('dialog.elf-src')?.close();
  const old=document.activeElement, d=document.createElement('dialog');d.className='elf-src';d.setAttribute('aria-label','Connect a music library');
  if(!document.getElementById('ellify-sources-style')){const st=document.createElement('link');st.id='ellify-sources-style';st.rel='stylesheet';st.href=new URL('./sources.css',import.meta.url).href;document.head.append(st);}
  d.innerHTML=`<header><div><small>YOUR SOURCES</small><h2>Music server</h2></div><button type="button" data-do="close" aria-label="Close music server">Close</button></header>
<p>Browse your own Navidrome or compatible OpenSubsonic library. Connect only to a server you trust and are authorized to use. It must support HTTPS, form POST and access from this app's origin (CORS).</p>
<form data-form="connect"><label>Server address<input name="server" type="url" required placeholder="https://music.example.com" autocomplete="off"></label>
<label>Sign in with<select name="auth"><option value="key">Server-issued API key</option><option value="password">Username and password</option></select></label>
<label data-auth="user" hidden>Username<input name="username" autocomplete="off" disabled></label>
<label><span data-role="secretlabel">API key</span><input name="secret" type="password" required autocomplete="off" maxlength="2048"></label>
<small>Credentials go only to this server and are forgotten when you close this panel.</small><button type="submit">Connect</button></form>
<section data-role="browse" hidden><form data-form="search" class="src-toolbar"><label>Find songs<input name="query" type="search" placeholder="Title, album or artist"></label><button type="submit">Search</button></form>
<p data-role="server"></p><div class="src-list"></div><div class="src-toolbar"><button type="button" data-do="more" hidden>More results</button><button type="button" data-do="disconnect">Disconnect</button></div>
<audio controls hidden preload="none"></audio></section><p role="status" aria-live="polite"></p>`;
  const q=s=>d.querySelector(s), form=q('[data-form=connect]'), find=q('[data-form=search]'), list=q('.src-list'), media=q('audio'), browse=q('[data-role=browse]'), more=q('[data-do=more]');
  let conn, url, busy=false, offset=0, seq=0, last='', closed=false;
  const report=t=>{q('[role=status]').textContent=t;onStatus?.(t);};
  function release(){media.pause();media.removeAttribute('src');media.load();media.hidden=true;if(url){URL.revokeObjectURL(url);url=null;}}
  function reset(){seq++;conn?.disconnect();conn=null;release();list.replaceChildren();more.hidden=true;form.reset();q('[data-auth=user]').hidden=true;form.username.disabled=true;form.username.required=false;q('[data-role=secretlabel]').textContent='API key';form.hidden=false;browse.hidden=true;busy=false;form.querySelector('[type=submit]').disabled=false;}
  q('[data-do=close]').onclick=()=>d.close();
  q('[data-do=disconnect]').onclick=()=>{reset();report('Disconnected.');form.server.focus();};
  d.addEventListener('close',()=>{closed=true;reset();d.remove();old?.focus?.();},{once:true});
  form.auth.onchange=()=>{const p=form.auth.value==='password';q('[data-auth=user]').hidden=!p;form.username.disabled=!p;form.username.required=p;q('[data-role=secretlabel]').textContent=p?'Password':'API key';form.secret.value='';};
  async function load(append=false){
    const c=conn, ticket=++seq; if(!c) return;c.cancelRequests();
    const query=find.query.value.trim();if(!append || last!==query){offset=0;list.replaceChildren();}
    last=query;more.hidden=true;report('Loading songs…');
    try{const rows=await c.search(query,offset);if(closed||ticket!==seq)return;
      offset+=rows.length;onTracks?.(rows.map(t=>({...t})));
      for(const row of rows){const btn=document.createElement('button');btn.className='src-row';btn.type='button';const span=document.createElement('span'),sm=document.createElement('small');span.textContent=row.title;sm.textContent=[row.artist,row.album].filter(Boolean).join(' · ');span.append(sm);btn.append(span,document.createTextNode('Play'));btn.onclick=async()=>{
        const t=++seq;c.cancelRequests();report('Preparing selected track…');btn.disabled=true;
        try{const blob=await c.audio(row.id);if(closed||t!==seq)return;
          if(onPlay)await onPlay({...row},blob);else{release();url=URL.createObjectURL(blob);media.src=url;media.hidden=false;await media.play();}
          if(!closed&&t===seq)report('Playing '+row.title+'.');
        }catch(e){if(!closed&&t===seq)report(e.name==='NotSupportedError'?'This device cannot play that audio format.':(e.message||'Playback failed.'));}
        finally{btn.disabled=false;}
      };list.append(btn);}
      more.hidden=!(query && rows.length===PAGE);
      report(offset ? (query?offset+(offset===1?' result':' results'):'A selection from your library') : 'No songs found.');
    }catch(e){if(!closed&&ticket===seq)report(e.message);}
  }
  form.onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const submit=form.querySelector('[type=submit]');submit.disabled=true;
    let c;try{const base=normalizeSource(form.server.value);const key=form.auth.value==='key';c=createSourceClient({server:base,apiKey:key?form.secret.value:'',username:key?'':form.username.value,password:key?'':form.secret.value,fetcher});conn=c;
      form.secret.value='';report('Connecting…');await c.ping();if(closed||c!==conn)return;
      form.hidden=true;browse.hidden=false;q('[data-role=server]').textContent='Connected to '+new URL(base).host;find.query.focus();await load();
    }catch(e){if(!closed){c?.disconnect();conn=null;report(e.message);}}finally{busy=false;submit.disabled=false;}
  };
  find.onsubmit=e=>{e.preventDefault();load();};more.onclick=()=>load(true);
  document.body.append(d);d.showModal();form.server.focus();return {close:()=>d.close()};
}
