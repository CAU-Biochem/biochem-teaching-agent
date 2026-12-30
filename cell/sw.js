const version='twin-1.8.0';
const prefix='bio-cell:'+self.registration.scope+':';
const resources=['index.html','style.css','model.js','proteins.js','layers.js','scene.js','app.js','qr.js','cell.svg','cell.webp','molecules.webp','toolkit.webp','motor.webp'];
const asset=name=>new URL(name,self.registration.scope).href;
const urls=resources.map(asset);
async function populate(c){
  await c.addAll(urls.map(url=>new Request(url,{cache:'reload'})));
}
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(prefix+version);
  await populate(c);
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys())if(k.startsWith(prefix)&&k!==prefix+version)await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message',e=>{
  if(e.data!=='check-offline')return;
  e.waitUntil((async()=>{
    let complete=false;
    try{
      const c=await caches.open(prefix+version);
      const saved=new Set((await c.keys()).map(r=>r.url));
      if(!urls.every(url=>saved.has(url)))await populate(c);
      complete=true;
    }catch{}
    e.source.postMessage({type:'offline-status',version,complete});
  })());
});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const url=new URL(e.request.url);url.search='';url.hash='';
  const key=url.href===self.registration.scope?asset('index.html'):url.href;
  if(!urls.includes(key))return;
  e.respondWith((async()=>{
    const c=await caches.open(prefix+version);
    return (await c.match(key)) || fetch(e.request);
  })());
});
