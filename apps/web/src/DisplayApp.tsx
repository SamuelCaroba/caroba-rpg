import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PublicDisplaySnapshot, Snapshot, Token } from '@caroba/shared';
import { Grid } from './Grid';
import { localSessionSocket } from './session';
import './display.css';

const ReferenceViewer=React.lazy(()=>import('./ReferenceViewer').then(module=>({default:module.ReferenceViewer})));
const keyName=(code:string)=>`caroba-display-${code}`;

export function DisplayApp({roomCode}:{roomCode:string}){
  const [token]=useState(()=>{
    const fromLink=new URLSearchParams(location.hash.slice(1)).get('key');
    if(fromLink){sessionStorage.setItem(keyName(roomCode),fromLink);history.replaceState(null,'',`${location.pathname}${location.search}`);return fromLink;}
    return sessionStorage.getItem(keyName(roomCode))||'';
  });
  const [snapshot,setSnapshot]=useState<PublicDisplaySnapshot|null>(null),[connected,setConnected]=useState(false),[error,setError]=useState(''),[visible,setVisible]=useState(document.visibilityState!=='hidden');
  const [mapUrl,setMapUrl]=useState<string|null>(null),[referenceBlob,setReferenceBlob]=useState<Blob|null>(null),[shownRoll,setShownRoll]=useState<PublicDisplaySnapshot['lastPublicRoll']>(null);
  const socket=useRef<WebSocket|null>(null),retry=useRef<number|undefined>(undefined),attempt=useRef(0),rollTimer=useRef<number|undefined>(undefined),stopReconnect=useRef(false);
  const loadTokenImage=useCallback(async(source:string)=>{
    const response=await fetch(source,{headers:{'X-Caroba-Room':roomCode,'X-Caroba-Display':token}});
    if(!response.ok)throw Error('Imagem do token indisponível.');
    return response.blob();
  },[roomCode,token]);
  useEffect(()=>{const update=()=>setVisible(document.visibilityState!=='hidden');document.addEventListener('visibilitychange',update);return()=>document.removeEventListener('visibilitychange',update);},[]);
  useEffect(()=>{
    if(!token){setError('Acesso não encontrado. Peça ao mestre um novo link ou QR Code.');return;}
    let mounted=true;
    stopReconnect.current=false;
    const connect=()=>{
      if(!mounted)return;
      const ws=localSessionSocket(location.origin);socket.current=ws;
      ws.onopen=()=>{attempt.current=0;setConnected(true);setError('');ws.send(JSON.stringify({type:'displayAuth',code:roomCode,displayToken:token}));};
      ws.onmessage=event=>{const message=JSON.parse(event.data) as {type:string;data?:PublicDisplaySnapshot;message?:string};
        if(message.type==='displaySnapshot'&&message.data){setSnapshot(message.data);return;}
        if(message.type==='roomClosed'){stopReconnect.current=true;setSnapshot(null);setError('A mesa foi encerrada pelo mestre.');setConnected(false);sessionStorage.removeItem(keyName(roomCode));return;}
        if(message.type==='error'){stopReconnect.current=true;setSnapshot(null);setError(message.message||'Não foi possível abrir a Tela da Mesa.');setConnected(false);sessionStorage.removeItem(keyName(roomCode));ws.close();}
      };
      ws.onclose=event=>{if(!mounted)return;setConnected(false);if(event.code===4001){stopReconnect.current=true;setSnapshot(null);setError('Este acesso foi substituído. Peça ao mestre o QR Code atual.');sessionStorage.removeItem(keyName(roomCode));return;}if(event.code===4000){stopReconnect.current=true;setSnapshot(null);setError('A mesa foi encerrada pelo mestre.');return;}if(stopReconnect.current)return;const delay=Math.min(30_000,1000*2**Math.min(attempt.current++,5));retry.current=window.setTimeout(connect,delay);};
      ws.onerror=()=>ws.close();
    };
    connect();
    return()=>{mounted=false;clearTimeout(retry.current);socket.current?.close();};
  },[roomCode,token]);
  useEffect(()=>{
    const content=snapshot?.content;
    if(content?.type!=='grid'||!content.grid.map.hasImage||!token){setMapUrl(null);return;}
    let cancelled=false,objectUrl:string|undefined;setMapUrl(null);
    void fetch(`/api/display/${encodeURIComponent(roomCode)}/map`,{headers:{'X-Caroba-Display':token}}).then(response=>{if(!response.ok)throw Error('Imagem do mapa indisponível.');return response.blob();}).then(blob=>{if(cancelled)return;objectUrl=URL.createObjectURL(blob);setMapUrl(objectUrl);}).catch(cause=>!cancelled&&setError(cause instanceof Error?cause.message:'Imagem do mapa indisponível.'));
    return()=>{cancelled=true;if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[roomCode,token,snapshot?.content?.type==='grid'?snapshot.content.grid.map.imageKey:'']);
  useEffect(()=>{
    const content=snapshot?.content;
    if(content?.type!=='reference'||!token){setReferenceBlob(null);return;}
    let cancelled=false;setReferenceBlob(null);
    void fetch(`/api/references/${content.file.id}/content`,{headers:{'X-Caroba-Room':roomCode,'X-Caroba-Display':token}}).then(response=>{if(!response.ok)throw Error('Este material não está disponível para a Tela da Mesa.');return response.blob();}).then(blob=>{if(!cancelled)setReferenceBlob(blob);}).catch(cause=>!cancelled&&setError(cause instanceof Error?cause.message:'Material indisponível.'));
    return()=>{cancelled=true;};
  },[roomCode,token,snapshot?.content?.type==='reference'?`${snapshot.content.file.id}:${snapshot.content.file.version}:${snapshot.content.file.hash}`:'']);
  const rollKey=snapshot?.showLastRoll&&snapshot.lastPublicRoll?`${snapshot.lastPublicRoll.createdAt}:${snapshot.lastPublicRoll.by}:${snapshot.lastPublicRoll.result.expression}`:'';
  useEffect(()=>{
    clearTimeout(rollTimer.current);const roll=snapshot?.showLastRoll?snapshot.lastPublicRoll:null;
    if(!roll||Date.now()-roll.createdAt>8000){setShownRoll(null);return;}
    setShownRoll(roll);rollTimer.current=window.setTimeout(()=>setShownRoll(null),Math.max(0,8000-(Date.now()-roll.createdAt)));
    return()=>clearTimeout(rollTimer.current);
  },[rollKey]);
  const gridSnapshot=useMemo<Snapshot|null>(()=>{
    const content=snapshot?.content;if(!snapshot||content?.type!=='grid')return null;
    const tokens:Token[]=content.grid.tokens.map(token=>({...token,roomId:'',hp:0,maxHp:1,mana:0,status:'',ownerId:null,hidden:false,version:0}));
    return {room:{id:'',campaignId:'',code:snapshot.room.code,name:snapshot.room.name,revision:0,mode:snapshot.room.mode,active:true},scene:{id:'display',roomId:'',name:'Tela da Mesa',position:0,size:content.grid.sceneSize,customWidth:content.grid.sceneCustomWidth,customHeight:content.grid.sceneCustomHeight,backgroundColor:content.grid.sceneBackgroundColor},me:{role:'player',playerId:null,name:'Tela da Mesa'},players:[],characters:[],tokens,walls:content.grid.walls.map((wall,index)=>({...wall,id:`display-wall-${index}`,roomId:''})),terrain:content.grid.terrain,effects:content.grid.effects,fog:content.grid.fog,texts:content.grid.texts.map((item,index)=>({...item,id:`display-text-${index}`,roomId:''})),map:{image:mapUrl,imageX:content.grid.map.imageX,imageY:content.grid.map.imageY,imageScale:content.grid.map.imageScale,pixelWidth:content.grid.map.pixelWidth,pixelHeight:content.grid.map.pixelHeight},sessionRolls:[],sheets:[]};
  },[snapshot,mapUrl]);
  async function toggleFullscreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{setError('Tela cheia não está disponível neste navegador.');}}
  return <main className="display-page">
    {snapshot?.content.type==='grid'&&gridSnapshot&&<div className="display-grid"><Grid snap={gridSnapshot} loadTokenImage={loadTokenImage} selected={null} onSelect={()=>{}} send={()=>{}} tool="select" color="#777777" fog="hidden" onText={()=>{}} onMapMove={()=>{}} ping={null} active={visible} readOnly showHealth={false}/></div>}
    {snapshot?.content.type==='reference'&&<div className="display-reference">{referenceBlob?<React.Suspense fallback={<div className="display-loading">Abrindo material…</div>}><ReferenceViewer key={`${snapshot.content.file.id}:${snapshot.content.file.version}`} name={snapshot.content.file.name} mimeType={snapshot.content.file.mimeType} blob={referenceBlob} initialPage={snapshot.content.page} onClose={()=>{}} immersive/></React.Suspense>:<div className="display-loading">Carregando material…</div>}</div>}
    {snapshot?.content.type==='neutral'&&<section className="display-neutral"><span>CAROBA RPG</span><h1>{snapshot.campaignName}</h1><p>{snapshot.room.name}</p></section>}
    {!snapshot&&<section className="display-neutral"><span>CAROBA RPG</span><h1>{connected?'Conectando à mesa…':'Tela da Mesa'}</h1><p>{error||`Sala ${roomCode}`}</p></section>}
    {shownRoll&&<aside className="display-roll" aria-live="polite"><span>🎲 {shownRoll.by}{shownRoll.label?` · ${shownRoll.label}`:''}</span><strong>{shownRoll.result.expression} = {shownRoll.result.total}</strong></aside>}
    {error&&snapshot&&<div className="display-error" role="status">{error}</div>}
    <button className="display-fullscreen" aria-label="Alternar tela cheia" title="Tela cheia" onClick={()=>void toggleFullscreen()}>⛶</button>
  </main>;
}
