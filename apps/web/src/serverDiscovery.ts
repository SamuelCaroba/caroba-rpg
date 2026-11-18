import { registerPlugin } from '@capacitor/core';
import { nativeApp, normalizeLanAddress, savedLanAddress } from './serverAddress';

export type LanServer={id:string;name:string;origin:string};
type DiscoveryPlugin={discover():Promise<{servers:LanServer[]}>};
function candidate(input:LanServer):LanServer|null {
  try{return {id:String(input.id).slice(0,100),name:String(input.name||'Caroba RPG').slice(0,100),origin:normalizeLanAddress(input.origin)};}catch{return null;}
}
export async function discoverServers():Promise<LanServer[]> {
  if(!nativeApp){
    const response=await fetch('/api/servers',{signal:AbortSignal.timeout(3000)});
    if(!response.ok)throw Error('Não foi possível buscar servidores.');
    const data=await response.json() as {servers:LanServer[]};
    return data.servers.map((server,index)=>index===0?{...server,origin:location.origin}:candidate(server)).filter((server):server is LanServer=>server!==null).slice(0,32);
  }
  const plugin=registerPlugin<DiscoveryPlugin>('CarobaDiscovery');
  const result=await plugin.discover();
  const candidates=result.servers.map(candidate).filter((server):server is LanServer=>!!server);
  const saved=savedLanAddress();
  if(saved)try{candidates.push({id:saved,name:'Servidor salvo',origin:normalizeLanAddress(saved)});}catch{}
  const unique=[...new Map(candidates.map(server=>[server.origin,server])).values()].slice(0,32);
  const checked=await Promise.all(unique.map(async server=>{
    try {
      const response=await fetch(`${server.origin}/api/info`,{signal:AbortSignal.timeout(2000)});
      const info=await response.json() as {app?:string;name?:string;id?:string};
      if(response.ok&&info.app==='caroba-rpg')return {...server,name:info.name||server.name,id:info.id||server.id};
    }catch{}
    return null;
  }));
  return checked.filter((server):server is LanServer=>server!==null);
}
