/* Garde l'appli sur l'appareil : elle s'ouvre sans réseau, et se met à jour en arrière-plan. */
const N='guidage-appli',F=['./','manifest.webmanifest','icone-192.png','icone-512.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(N).then(c=>c.addAll(F.map(u=>new Request(u,{cache:'reload'})))))});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url),base=new URL('./',self.registration.scope);
 if(r.method!=='GET'||u.origin!==location.origin)return;
 if(r.mode==='navigate'&&u.pathname!==base.pathname&&u.pathname!==base.pathname+'index.html')return; // les autres applis du dossier gèrent leurs pages
 const key=r.mode==='navigate'?base.href:u.origin+u.pathname;
 if(!F.some(x=>new URL(x,base).href===key))return;
 e.respondWith(caches.open(N).then(async c=>{const old=await c.match(key),net=fetch(key,{cache:'no-cache'}).then(async n=>{if(n.ok&&!n.redirected)await c.put(key,n.clone());return n});
  if(old){e.waitUntil(net.catch(()=>{}));return old}return net}))});
