const CACHE='caroba-dice-v1';
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  const html=await fetch('./index.html');
  const source=await html.clone().text();
  const assets=[...source.matchAll(/(?:src|href)="(\.\/assets\/[^\"]+)"/g)].map(match=>match[1]);
  await cache.addAll(['./','./index.html','./manifest.webmanifest','./icon.svg',...assets]);
  self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key!==CACHE&&key.startsWith('caroba-dice-'))await caches.delete(key);await self.clients.claim();})()));
self.addEventListener('fetch',event=>{
  const request=event.request;if(request.method!=='GET'||new URL(request.url).origin!==self.location.origin)return;
  if(request.mode==='navigate')event.respondWith(fetch(request).then(response=>{const clone=response.clone();caches.open(CACHE).then(cache=>cache.put(request,clone));return response;}).catch(async()=>await caches.match(request)||await caches.match('./index.html')));
  else event.respondWith(caches.match(request).then(cached=>cached||fetch(request).then(response=>{if(response.ok){const clone=response.clone();caches.open(CACHE).then(cache=>cache.put(request,clone));}return response;})));
});
