import { useEffect, useRef, useState } from 'react';
import { discoverServers, type LanServer } from './serverDiscovery';
import { nativeApp } from './serverAddress';

export function LanServerPicker({value,onChange,onConnect,busy,message,connected}:{value:string;onChange:(value:string)=>void;onConnect:(origin?:string)=>void;busy:boolean;message:string;connected:boolean}) {
  const [servers,setServers]=useState<LanServer[]>([]),[searching,setSearching]=useState(false),[status,setStatus]=useState('');
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  async function search(){
    setSearching(true);setStatus('');setServers([]);
    try{const found=await discoverServers();if(mounted.current){setServers(found);setStatus(found.length?'':'Nenhum servidor encontrado. Abra o Caroba no PC e conecte os dois à mesma rede Wi-Fi.');}}
    catch{if(mounted.current)setStatus('Busca indisponível. Você ainda pode usar o endereço ou o link da sala.');}
    finally{if(mounted.current)setSearching(false);}
  }
  return <section className="lan-server-picker">
    <div className="lan-picker-head"><strong>Servidores</strong><button disabled={searching||busy} onClick={()=>void search()}>{searching?'Buscando…':'Buscar servidores'}</button></div>
    {servers.map(server=><button className="lan-server-result" key={server.id} disabled={busy} onClick={()=>onConnect(server.origin)}><span><strong>{server.name}</strong><small>{server.origin.replace('http://','')}</small></span><span>{server.origin===(nativeApp?value:location.origin)&&connected?'Conectado':'Conectar'}</span></button>)}
    {status&&<small role="status">{status}</small>}
    {nativeApp&&<details open={!connected&&!!value}><summary>Usar endereço manual</summary><label>Servidor do PC<input aria-label="Endereço do servidor na rede local" value={value} onChange={event=>onChange(event.target.value)} placeholder="192.168.1.100:4174" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false}/></label><button disabled={busy||!value.trim()} onClick={()=>onConnect()}>{busy?'Conectando…':'Salvar servidor'}</button></details>}
    {message&&<small role="status">{message}</small>}
  </section>;
}
