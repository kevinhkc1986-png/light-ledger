const prefix='light-ledger:'+self.registration.scope+':',cache=prefix+'1.3.0';
const assets=['./','./index.html','./design-tokens.css','./style.css','./app.mjs','./core.mjs','./db.mjs','./drive.mjs','./manifest.webmanifest','./icon192.png','./icon512.png','./CHANGELOG.md'];
self.addEventListener('install',e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(assets.map(a=>new Request(a,{cache:'reload'}))))));
self.addEventListener('message',e=>{if(e.data==='activate')self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith(prefix)&&k!==cache)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('fetch',e=>{if(e.request.method==='GET'&&e.request.url.startsWith(self.registration.scope))e.respondWith((async()=>{const c=await caches.open(cache);return await c.match(e.request)||await fetch(e.request)})())});
