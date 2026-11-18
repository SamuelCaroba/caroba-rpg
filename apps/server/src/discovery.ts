import Bonjour, { type Browser } from 'bonjour-service';
import { hostname } from 'node:os';

export function privateAddress(ip:string):boolean {
  const p=ip.split('.').map(Number);
  return p.length===4&&p.every(n=>Number.isInteger(n)&&n>=0&&n<=255)&&(p[0]===10||p[0]===192&&p[1]===168||p[0]===172&&p[1]>=16&&p[1]<=31);
}

// Announcements contain only connection details, never campaigns, rooms or credentials.
export function startDiscovery(port:number,ips:()=>string[]) {
  const name=`Caroba · ${hostname()}`,id=`${hostname()}:${port}`;
  let bonjour:Bonjour|undefined,browser:Browser|undefined;
  if(process.env.CAROBA_DISCOVERY!=='0')try {
    bonjour=new Bonjour({},()=>console.warn('Busca na rede indisponível; use o link/QR da sala.'));
    const service=bonjour.publish({name:`${name} (${port})`,type:'caroba-rpg',port,disableIPv6:true,txt:{app:'caroba-rpg',version:'1',name,id}});
    service.on('error',()=>console.warn('Não foi possível anunciar o Caroba na rede.'));
    browser=bonjour.find({type:'caroba-rpg'});
  }catch {bonjour?.destroy();bonjour=undefined;}
  return {
    info:()=>({app:'caroba-rpg',discoveryVersion:1,id,name,ips:ips(),port}),
    list:async()=>{
      const ownIp=ips().find(privateAddress);
      const servers=new Map<string,{id:string;name:string;origin:string}>();
      servers.set(id,{id,name,origin:`http://${ownIp||'localhost'}:${port}`});
      browser?.expire();browser?.update();
      for(const service of browser?.services??[]) {
        if(service.txt?.app!=='caroba-rpg'||service.txt?.version!=='1'||service.port<1||service.port>65535)continue;
        const ip=service.addresses?.find(privateAddress);
        if(!ip)continue;
        const remoteId=String(service.txt.id||`${ip}:${service.port}`);
        if(remoteId===id)continue;
        servers.set(remoteId,{id:remoteId,name:String(service.txt.name||service.name).slice(0,100),origin:`http://${ip}:${service.port}`});
      }
      const candidates=[...servers.values()].slice(0,32);
      const checked=await Promise.all(candidates.map(async server=>{
        if(server.id===id)return server;
        try {
          const response=await fetch(`${server.origin}/api/info`,{signal:AbortSignal.timeout(1000)});
          if(!response.ok)return null;
          const info=await response.json() as {app?:string};
          return info.app==='caroba-rpg'?server:null;
        }catch{return null;}
      }));
      return checked.filter((server):server is NonNullable<typeof server>=>server!==null);
    },
    close:()=>{browser?.stop();bonjour?.unpublishAll(()=>bonjour?.destroy());}
  };
}
