// Cache application assets only. Never intercept audio, credentials or remote servers.
const CACHE='ellify-shell-0.3.0-r1',FILES=['./index.html','./style.css','./icon.svg','./app-icon-192.png','./app-icon-512.png','./manifest.webmanifest','./app.js','./store.js','./tags.js','./decks.js','./android-transport.js','./studio.js','./studio.css','./library-tools.js','./library-tools.css','./experience.js','./experience.css','./sources.js','./sources.css','./discovery.js','./discovery.css','./catalog.js','./catalog.css'];
const urls=new Set(FILES.map(f=>new URL(f,self.registration.scope).href));
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('ellify-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||e.request.headers.has('authorization'))return;const u=new URL(e.request.url),scope=new URL(self.registration.scope);
if(u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
const nav=e.request.mode==='navigate'&&(u.pathname===scope.pathname||u.pathname===scope.pathname+'index.html');const key=nav?new URL('index.html',scope).href:u.href;if(!urls.has(key))return;
e.respondWith(caches.open(CACHE).then(c=>c.match(key)).then(hit=>hit||fetch(e.request)))});
