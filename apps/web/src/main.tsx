import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { AreaEffect, Campaign, GridShape, ReferenceCatalog, Room, RoomDisplaySettings, ServerEvent, Snapshot, Token } from '@caroba/shared';
import { Grid, type Tool } from './Grid';
import { ModeControl } from './ModeControl';
import { DisplayApp } from './DisplayApp';
import { ScenePanel } from './ScenePanel';
import { LanServerPicker } from './LanServerPicker';
import { RoomInvite, RoomInviteDialog, type InviteAddress } from './RoomInvite';
import { forgetPlayerToken, playerToken, rememberPlayer, savedPlayerName, savedRoomPlayerName } from './playerIdentity';
import { localSessionSocket, sessionState } from './session';
import { watchSessionResume } from './sessionResume';
import { BACK_EVENT, useBackAction } from './useBackAction';
import { nativeApp, normalizeLanAddress, savedLanAddress, saveLanAddress, serverFetch, serverOrigin } from './serverAddress';
import { App as NativeApp } from '@capacitor/app';
import './style.css';
import './polish.css';
import './mobile.css';

const SheetApp=React.lazy(()=>import('./SheetApp').then(module=>({default:module.SheetApp})));
const ReferenceApp=React.lazy(()=>import('./ReferenceApp').then(module=>({default:module.ReferenceApp})));

type Area='sheet'|'reference'|'grid'|'gm'|'dice';
type DiceScreen='dice'|'history'|'favorites';
type OpenRoom=Pick<Room,'code'|'name'>;
if(nativeApp)document.documentElement.classList.add('capacitor-native');
const invitedRoom=!nativeApp?location.pathname.match(/^\/sala\/(\d{4})\/?$/)?.[1]:undefined;
const joinFromServerLink=!nativeApp&&location.pathname==='/'&&new URLSearchParams(location.search).get('conectar')==='1';
const roomCode=location.pathname.match(/^\/sala\/([A-Z0-9-]+)/i)?.[1]?.toUpperCase() || (location.pathname.startsWith('/mestre')?new URLSearchParams(location.search).get('room'):null) || (nativeApp?localStorage.getItem('caroba-last-room'):null);
const gmOrigin=()=>nativeApp?savedLanAddress():location.origin;
const gmStorageKey=()=>`caroba-gm-key:${gmOrigin()}`;
const gmResumeKey=()=>`caroba-gm-room:${gmOrigin()}`;
function savedGmCredential(){return localStorage.getItem(gmStorageKey())||(!nativeApp?localStorage.getItem('caroba-master-key'):'')||'';}
function rememberGmCredential(key:string){localStorage.setItem(gmStorageKey(),key);localStorage.setItem('caroba-master-key',key);}
function forgetGmCredential(){localStorage.removeItem(gmStorageKey());localStorage.removeItem('caroba-master-key');}
localStorage.setItem('caroba-master-key',savedGmCredential());
async function api<T>(path:string,opts:RequestInit={}):Promise<T>{
  const masterKey=invitedRoom?null:localStorage.getItem('caroba-master-key');
  const response=await serverFetch(path,{...opts,headers:{...(opts.body?{'Content-Type':'application/json'}:{}),...(masterKey?{Authorization:`Bearer ${masterKey}`}:{})}});
  const data=await response.json();if(!response.ok)throw Error(data.error||'Erro de rede');return data as T;
}
function App(){
  const [area,setArea]=useState<Area>(nativeApp?'dice':location.pathname.startsWith('/mestre')?'gm':roomCode||joinFromServerLink?'grid':'dice');
  const [masterKey,setMasterKey]=useState(()=>invitedRoom?'':savedGmCredential());
  const [gmVerified,setGmVerified]=useState(false);
  const [gmReady,setGmReady]=useState(false);
  const [gmPairCode,setGmPairCode]=useState(''),[gmPairInput,setGmPairInput]=useState(''),[gmPairBusy,setGmPairBusy]=useState(false),[gmMessage,setGmMessage]=useState(''),[gmServerOpen,setGmServerOpen]=useState(false);
  const [campaigns,setCampaigns]=useState<Campaign[]>([]),[rooms,setRooms]=useState<Room[]>([]),[code,setCode]=useState(roomCode||''),[name,setName]=useState(savedRoomPlayerName(roomCode??''));
  const [catalogLoaded,setCatalogLoaded]=useState(false);
  const [lastGmRoom,setLastGmRoom]=useState(()=>localStorage.getItem(gmResumeKey()));
  const [joining,setJoining]=useState(()=>!!invitedRoom&&!!playerToken(invitedRoom));
  const [openRooms,setOpenRooms]=useState<OpenRoom[]|null>(null);
  const [pickedRoom,setPickedRoom]=useState<OpenRoom|null>(null);
  const [roomListMessage,setRoomListMessage]=useState('');
  const [offerManualEntry,setOfferManualEntry]=useState(false);
  const attemptedResume=useRef(false);
  const [lanInput,setLanInput]=useState(savedLanAddress()),[lanReady,setLanReady]=useState(!!savedLanAddress()),[lanBusy,setLanBusy]=useState(false),[lanMessage,setLanMessage]=useState('');
  const [snap,setSnap]=useState<Snapshot|null>(null),[error,setError]=useState(''),[connected,setConnected]=useState(false);
  const [qr,setQr]=useState<{key:string;invite:{url:string;qr:string}}|null>(null);
  const [qrProblem,setQrProblem]=useState('');
  const [addresses,setAddresses]=useState<InviteAddress[]>([]),[ip,setIp]=useState('');
  const [networkProblem,setNetworkProblem]=useState('');
  const [networkRevision,refreshNetwork]=useState(0);
  const [inviteOpen,setInviteOpen]=useState(false);
  const [connectedPlayers,setConnectedPlayers]=useState<Snapshot['players']>([]),[showRoomPanel,setShowRoomPanel]=useState(false),[openingRoom,setOpeningRoom]=useState(false),[confirmEnd,setConfirmEnd]=useState(false);
  const [tool,setTool]=useState<Tool>('pan'),[color,setColor]=useState('#497b67'),[fog,setFog]=useState<'visible'|'partial'|'hidden'>('hidden'),[selected,setSelected]=useState<string|null>(null),[selectedIds,setSelectedIds]=useState<string[]>([]),[log,setLog]=useState<string[]>([]),[ping,setPing]=useState<{x:number;y:number;at:number}|null>(null);
  const [areaEffect,setAreaEffect]=useState<AreaEffect>('fire'),[areaShape,setAreaShape]=useState<GridShape['shape']>('circle'),[eraseLayer,setEraseLayer]=useState<'terrain'|'fog'>('terrain');
  const [gridToolMenuOpen,setGridToolMenuOpen]=useState(false),[scenesOpen,setScenesOpen]=useState(false),[gmPanelOpen,setGmPanelOpen]=useState(false),[quickTokenOpen,setQuickTokenOpen]=useState(false),[tokenEditOpen,setTokenEditOpen]=useState(false),[formPickerOpen,setFormPickerOpen]=useState(false);
  const [quickQuantity,setQuickQuantity]=useState(1),[quickSize,setQuickSize]=useState(1),[quickHidden,setQuickHidden]=useState(false),[quickImage,setQuickImage]=useState<File|null>(null);
  const [visualsOpen,setVisualsOpen]=useState(false),[conditionsOpen,setConditionsOpen]=useState(false),[conditionName,setConditionName]=useState(''),[conditionNote,setConditionNote]=useState(''),[visualFile,setVisualFile]=useState<File|null>(null),[visualName,setVisualName]=useState(''),[visualBusy,setVisualBusy]=useState(false),[diceLoaded,setDiceLoaded]=useState(true),[sheetLoaded,setSheetLoaded]=useState(false),[referenceLoaded,setReferenceLoaded]=useState(false),[referenceSource,setReferenceSource]=useState<'campaign'|'personal'>('campaign'),[referenceVersion,setReferenceVersion]=useState(0);
  const [quickName,setQuickName]=useState(''),[quickOwner,setQuickOwner]=useState('');
  const [focusSheetId,setFocusSheetId]=useState<string|null>(null);
  const [moduleMenuOpen,setModuleMenuOpen]=useState(false),[quickRollResult,setQuickRollResult]=useState<{expression:string;rolls:number[];total:number}|null>(null);
  const [diceScreen,setDiceScreen]=useState<DiceScreen>('dice');
  const [showGridLines,setShowGridLines]=useState(()=>localStorage.getItem('caroba-grid-lines')!=='off');
  const diceScreenRef=useRef<DiceScreen>('dice');
  const [displayMode,setDisplayMode]=useState<RoomDisplaySettings['mode']>('grid'),[displayFileId,setDisplayFileId]=useState(''),[displayPage,setDisplayPage]=useState(''),[displayLastRoll,setDisplayLastRoll]=useState(true),[displayFiles,setDisplayFiles]=useState<ReferenceCatalog['files']>([]),[displayAccess,setDisplayAccess]=useState<{url:string;qr:string}|null>(null),[displaySaving,setDisplaySaving]=useState(false);
  const ws=useRef<WebSocket|null>(null),reconnect=useRef<number|undefined>(undefined),reconnectAttempts=useRef(0),desiredCode=useRef<string|null>(null),connectRef=useRef<(nextCode:string,token?:string)=>void>(()=>{}),diceFrame=useRef<HTMLIFrameElement|null>(null),diceReady=useRef(false),lastTableArea=useRef<'grid'|'gm'|'sheet'|'reference'>('grid'),pendingSheetRoll=useRef<{expression:string;label:string;scope:'local'|'table'|'gm'}|null>(null),pendingGridRolls=useRef<number[]>([]);
  const quickRollTimer=useRef<number|undefined>(undefined);
  const resumeCheck=useRef<ReturnType<typeof watchSessionResume>|null>(null);
  const gridViewportCenter=useRef<{x:number;y:number}|null>(null);
  const isMaster=!!masterKey&&gmVerified;
  const session=sessionState(snap,connected);
  const selectedToken=(isMaster?snap?.tokens.find(t=>t.id===selected):snap?.tokens.find(t=>t.id===selected&&t.ownerId===snap.me.playerId)??snap?.tokens.find(t=>t.ownerId===snap.me.playerId))||null;
  const ownForms=selectedToken&&(isMaster||selectedToken.ownerId===snap?.me.playerId)?selectedToken.forms??[]:[];
  const gridVisible=area==='grid';
  useEffect(()=>{localStorage.setItem('caroba-grid-lines',showGridLines?'on':'off');},[showGridLines]);
  useBackAction(inviteOpen||moduleMenuOpen||gridVisible&&(scenesOpen||quickTokenOpen||tokenEditOpen||visualsOpen||conditionsOpen||formPickerOpen||showRoomPanel||gmPanelOpen||gridToolMenuOpen),()=>{
    if(inviteOpen)setInviteOpen(false);
    else if(moduleMenuOpen)setModuleMenuOpen(false);
    else if(scenesOpen)setScenesOpen(false);
    else if(quickTokenOpen)setQuickTokenOpen(false);
    else if(tokenEditOpen)setTokenEditOpen(false);
    else if(visualsOpen)setVisualsOpen(false);
    else if(conditionsOpen)setConditionsOpen(false);
    else if(formPickerOpen)setFormPickerOpen(false);
    else if(showRoomPanel)setShowRoomPanel(false);
    else if(gmPanelOpen)setGmPanelOpen(false);
    else setGridToolMenuOpen(false);
  },true);
  useEffect(()=>{if(!selectedToken)setTokenEditOpen(false);},[selectedToken?.id]);
  useEffect(()=>{setSelected(null);setSelectedIds([]);setTokenEditOpen(false);},[snap?.scene?.id]);
  useEffect(()=>{if(!nativeApp&&import.meta.env.PROD&&window.isSecureContext&&'serviceWorker' in navigator)void navigator.serviceWorker.register('/sw.js').catch(()=>{});},[]);
  useEffect(()=>{if(!nativeApp)return;let disposed=false,back: {remove:()=>Promise<void>}|undefined,state:{remove:()=>Promise<void>}|undefined;void NativeApp.addListener('backButton',()=>{if(area==='dice'){const inner=new Event(BACK_EVENT,{cancelable:true});diceFrame.current?.contentWindow?.dispatchEvent(inner);if(inner.defaultPrevented)return;}const event=new Event(BACK_EVENT,{cancelable:true});window.dispatchEvent(event);if(!event.defaultPrevented){if(area==='dice')void NativeApp.exitApp();else setArea('dice');}}).then(handle=>{if(disposed)void handle.remove();else back=handle;});void NativeApp.addListener('appStateChange',event=>{if(event.isActive)resumeCheck.current?.resume();else resumeCheck.current?.suspend();}).then(handle=>{if(disposed)void handle.remove();else state=handle;});return()=>{disposed=true;void back?.remove();void state?.remove();};},[area]);
  function send(action:unknown){if(ws.current?.readyState===WebSocket.OPEN)ws.current.send(JSON.stringify(action));else setError('Conexão perdida. Reconectando…');}
  function showDiceArea(){if(area==='grid'||area==='gm'||area==='sheet'||area==='reference')lastTableArea.current=area;setDiceLoaded(true);setArea('dice');}
  function navigateDice(screen:DiceScreen){setModuleMenuOpen(false);diceScreenRef.current=screen;setDiceScreen(screen);showDiceArea();diceFrame.current?.contentWindow?.postMessage({source:'caroba-rpg',type:'navigate',screen},location.origin);}
  function referenceRequest(path:string,options:RequestInit={}):Promise<Response>{const headers=new Headers(options.headers);if(masterKey)headers.set('Authorization',`Bearer ${masterKey}`);else{const activeCode=snap?.room.code||code,token=playerToken(activeCode);if(activeCode&&token){headers.set('X-Caroba-Room',activeCode);headers.set('X-Caroba-Session',token);}}return serverFetch(path,{...options,headers});}
  const loadMapImage=useCallback(async(source:string)=>{const activeCode=snap?.room.code??code,sessionToken=playerToken(activeCode),headers=new Headers();if(masterKey)headers.set('Authorization',`Bearer ${masterKey}`);else{headers.set('X-Caroba-Room',activeCode);headers.set('X-Caroba-Session',sessionToken??'');}const response=await (nativeApp&&source.startsWith('/presets/maps/')?fetch(source):serverFetch(source,{headers}));if(!response.ok)throw Error('Imagem indisponível');return response.blob();},[masterKey,snap?.room.code,code]);
  function deliverSheetRoll(){if(!diceReady.current||!pendingSheetRoll.current||!diceFrame.current?.contentWindow)return;diceFrame.current.contentWindow.postMessage({source:'caroba-rpg',type:'sheetRoll',...pendingSheetRoll.current},location.origin);pendingSheetRoll.current=null;}
  function deliverGridRolls(){if(!diceReady.current||!diceFrame.current?.contentWindow)return;for(const sides of pendingGridRolls.current.splice(0))diceFrame.current.contentWindow.postMessage({source:'caroba-rpg',type:'gridQuickRoll',expression:`1d${sides}`},location.origin);}
  function updateDiceContext(){diceFrame.current?.contentWindow?.postMessage({source:'caroba-rpg',type:'session',connected:connected&&!!snap,roomCode:snap?.room.code??null},location.origin);deliverSheetRoll();}
  function rollFromSheet(expression:string,label:string,scope:'local'|'table'|'gm'){pendingSheetRoll.current={expression,label,scope};showDiceArea();if(diceFrame.current?.contentWindow)deliverSheetRoll();}
  useEffect(()=>{updateDiceContext();},[connected,snap?.room.code,diceLoaded]);
  useEffect(()=>{
    const receive=(event:MessageEvent)=>{
      if(event.origin!==location.origin||event.source!==diceFrame.current?.contentWindow||event.data?.source!=='caroba-dice')return;
      if(event.data.type==='rollRequest'&&typeof event.data.requestId==='string'){
        const {requestId,scope,terms,label}=event.data;
        const socket=ws.current;
        try{
          if(!snap||!connected||socket?.readyState!==WebSocket.OPEN)throw Error('Sala desconectada. Aguarde a reconexão ou selecione Só eu.');
          socket.send(JSON.stringify({type:'shareRoll',requestId,scope,terms,...(typeof label==='string'?{label}:{})}));
        }catch(error){
          event.source?.postMessage({source:'caroba-rpg',type:'rollRejected',requestId,message:error instanceof Error?error.message:'Falha ao enviar rolagem.'},{targetOrigin:location.origin});
        }
      }
      if(event.data.type==='gridRollResult'&&typeof event.data.result?.expression==='string'&&Array.isArray(event.data.result.rolls)&&typeof event.data.result.total==='number'){
        setQuickRollResult(event.data.result);clearTimeout(quickRollTimer.current);quickRollTimer.current=window.setTimeout(()=>setQuickRollResult(null),2600);
      }
      if(event.data.type==='openModuleMenu')setModuleMenuOpen(true);
      if(event.data.type==='back')setArea(lastTableArea.current);
      if(event.data.type==='navigation'&&diceReady.current&&['dice','history','favorites'].includes(event.data.screen)){diceScreenRef.current=event.data.screen;setDiceScreen(event.data.screen);}
      if(event.data.type==='ready'){diceReady.current=true;updateDiceContext();deliverGridRolls();diceFrame.current?.contentWindow?.postMessage({source:'caroba-rpg',type:'navigate',screen:diceScreenRef.current},location.origin);}
    };
    window.addEventListener('message',receive);return()=>window.removeEventListener('message',receive);
  },[snap,connected]);
  useEffect(()=>()=>clearTimeout(quickRollTimer.current),[]);
  function navigateModule(id:Area){setModuleMenuOpen(false);if(id==='dice'){navigateDice('dice');return;}if(id==='sheet')setSheetLoaded(true);if(id==='reference')setReferenceLoaded(true);setArea(id);}
  function quickGridRoll(sides:number){if(diceReady.current)deliverGridRolls();else pendingGridRolls.current.push(sides);if(diceReady.current)diceFrame.current?.contentWindow?.postMessage({source:'caroba-rpg',type:'gridQuickRoll',expression:`1d${sides}`},location.origin);}
  async function openDisplay(){
    if(!snap)return;
    const popup=window.open('about:blank','_blank');if(popup)popup.opener=null;
    if(!await saveDisplay()){popup?.close();return;}
    if(displayAccess){if(popup)popup.location.href=displayAccess.url;return;}
    try{
      const access=await api<{url:string;qr:string}>(`/api/rooms/${snap.room.code}/display-access?ip=${encodeURIComponent(ip||'localhost')}`,{method:'POST'});
      setDisplayAccess(access);if(popup)popup.location.href=access.url;
    }catch(cause){popup?.close();setError(String(cause));}
  }
  async function saveDisplay():Promise<boolean>{
    if(!snap)return false;
    const selection=displayMode==='reference'?{mode:'reference' as const,referenceFileId:displayFileId,page:displayPage.trim()?Number(displayPage):null,showLastRoll:displayLastRoll}:{mode:displayMode,showLastRoll:displayLastRoll};
    setDisplaySaving(true);try{await api(`/api/rooms/${snap.room.code}/display`,{method:'PUT',body:JSON.stringify(selection)});return true;}catch(cause){setError(String(cause));return false;}finally{setDisplaySaving(false);}
  }
  async function loadMaster(){try{const data=await api<{campaigns:Campaign[];rooms:Room[]}>('/api/campaigns');setCampaigns(data.campaigns);setRooms(data.rooms);setCatalogLoaded(true);setGmMessage('');}catch(e){setGmMessage(nativeApp?'Servidor do PC indisponível.':String(e));}}
  async function ensureSheetCampaign():Promise<string>{if(snap)return snap.room.campaignId;if(campaigns[0])return campaigns[0].id;const campaign=await api<Campaign>('/api/campaigns',{method:'POST',body:JSON.stringify({name:'Minha campanha'})});await loadMaster();return campaign.id;}
  useEffect(()=>{let active=true;void (async()=>{
    if(invitedRoom){setGmReady(true);return;}
    let candidate=savedGmCredential();
    if(candidate)try{
      const response=await serverFetch('/api/campaigns',{headers:{Authorization:`Bearer ${candidate}`}});
      if(response.ok){if(active){setMasterKey(candidate);setGmVerified(true);}}
      else if(response.status===401||response.status===403){forgetGmCredential();if(active){setMasterKey('');setGmVerified(false);}}
    }catch{}
    if(active)setGmReady(true);
  })();return()=>{active=false;};},[]);
  useEffect(()=>{if(isMaster&&gmReady)void loadMaster();},[isMaster,gmReady]);
  useEffect(()=>{if(!isMaster||!gmReady)return;void api<{code:string}>('/api/gm-pair').then(data=>setGmPairCode(data.code)).catch(()=>{});},[isMaster,gmReady]);
  function refreshGmPair(){void api<{code:string}>('/api/gm-pair?renew=1').then(data=>setGmPairCode(data.code)).catch(cause=>setGmMessage(String(cause)));}
  useEffect(()=>{
    if(!isMaster||!snap||(nativeApp&&!lanReady))return;
    let current=true;
    setNetworkProblem('');
    void api<{ips:string[];interfaces?:InviteAddress[]}>('/api/info').then(data=>{
      if(!current)return;
      const usable=[...new Set(data.ips.filter(address=>!address.startsWith('127.')&&!address.startsWith('169.254.')&&address!=='0.0.0.0'))];
      setAddresses(usable.map(ip=>({ip,name:data.interfaces?.find(address=>address.ip===ip)?.name??''})));
      setIp(previous=>usable.includes(previous)?previous:usable[0]??'');
      if(!usable.length)setNetworkProblem('Conecte o PC ao mesmo Wi-Fi dos jogadores e atualize a rede.');
    }).catch(()=>{
      if(!current)return;
      setAddresses([]);setIp('');
      setNetworkProblem('Não foi possível consultar os endereços do PC. Atualize a rede para tentar novamente.');
    });
    return()=>{current=false;};
  },[isMaster,snap?.room.code,lanReady,networkRevision]);
  useEffect(()=>{
    if(!isMaster||!snap||area!=='gm')return;
    void Promise.all([
      api<RoomDisplaySettings>(`/api/rooms/${snap.room.code}/display`),
      api<ReferenceCatalog>(`/api/references?campaignId=${encodeURIComponent(snap.room.campaignId)}`)
    ]).then(([settings,catalog])=>{
      setDisplayMode(settings.mode);setDisplayFileId(settings.referenceFileId||'');setDisplayPage(settings.page===null?'':String(settings.page));setDisplayLastRoll(settings.showLastRoll);
      setDisplayFiles(catalog.files.filter(file=>file.visibility==='all'));
    }).catch(cause=>setError(String(cause)));
  },[isMaster,snap?.room.code,area,referenceVersion]);
  useEffect(()=>{setDisplayAccess(null);},[snap?.room.code]);
  const qrKey=snap&&ip?`${snap.room.code}:${ip}:${networkRevision}`:'';
  useEffect(()=>{
    setQrProblem('');
    if(!isMaster||!snap||!qrKey)return;
    let current=true;
    void api<{url:string;qr:string}>(`/api/qr?code=${encodeURIComponent(snap.room.code)}&ip=${encodeURIComponent(ip)}`)
      .then(invite=>{if(current)setQr({key:qrKey,invite});})
      .catch(cause=>{if(current)setQrProblem(cause instanceof Error?cause.message:'Não foi possível gerar o convite.');});
    return()=>{current=false;};
  },[isMaster,qrKey]);
  function connect(nextCode:string,token?:string,hostKey=isMaster?masterKey:''){
    resumeCheck.current?.suspend();
    desiredCode.current=nextCode;ws.current?.close();clearTimeout(reconnect.current);if(snap&&snap.room.code!==nextCode){setSnap(null);setQuickName('');setQuickOwner('');}setCode(nextCode);setConnected(false);setConnectedPlayers([]);
    const socket=localSessionSocket(serverOrigin());ws.current=socket;
    socket.onopen=()=>socket.send(JSON.stringify({type:'auth',code:nextCode,...(hostKey&&!token?{masterKey:hostKey}:{sessionToken:token||playerToken(nextCode)})}));
    socket.onmessage=e=>{if(ws.current!==socket)return;const msg=JSON.parse(e.data) as ServerEvent;if(msg.type==='snapshot'){resumeCheck.current?.receivedSnapshot();reconnectAttempts.current=0;setSnap(msg.data);setSheetLoaded(true);setSelected(current=>current&&msg.data.tokens.some(token=>token.id===current)?current:msg.data.me.role==='player'?msg.data.tokens.find(token=>token.ownerId===msg.data.me.playerId)?.id||null:null);setConnected(true);setJoining(false);setError('');
        if(msg.data.me.role==='master'){
          localStorage.setItem(gmResumeKey(),msg.data.room.id);
          setLastGmRoom(msg.data.room.id);
        }
      }
      else if(msg.type==='error'){
        setError(msg.message);setJoining(false);
        if(msg.message==='Sessão inválida'&&(!hostKey||token)){
          forgetPlayerToken(nextCode);
          desiredCode.current=null;
          socket.close();
        }else if(msg.message==='Sala inexistente'){
          desiredCode.current=null;
          setSnap(null);setConnected(false);
          socket.close();
          if(hostKey&&!token){history.replaceState(null,'','/mestre');void loadMaster();}
        }else if(msg.code==='CONFLICT')send({type:'snapshot'});
      }
      else if(msg.type==='rollRejected'){
        diceFrame.current?.contentWindow?.postMessage({...msg,source:'caroba-rpg'},location.origin);
      }
      else if(msg.type==='rollShared'){
        setLog(v=>[`${msg.roll.by} rolou ${msg.roll.result.expression} → ${msg.roll.result.total}`,...v].slice(0,8));
        diceFrame.current?.contentWindow?.postMessage({source:'caroba-rpg',type:'rollResult',requestId:msg.requestId,roll:msg.roll},location.origin);
      }
      else if(msg.type==='ping')setPing({x:msg.x,y:msg.y,at:Date.now()});
      else if(msg.type==='presence')setConnectedPlayers(msg.players);
      else if(msg.type==='gridModeChanged')setLog(v=>[msg.mode==='combat'?'Modo de combate ativado':'Modo livre ativado',...v].slice(0,8));
      else if(msg.type==='referenceChanged')setReferenceVersion(value=>value+1);
      else if(msg.type==='roomClosed'){desiredCode.current=null;if(nativeApp)localStorage.removeItem('caroba-last-room');setSnap(null);setCode('');setConnected(false);setConnectedPlayers([]);setInviteOpen(false);setArea(isMaster?'gm':'grid');history.replaceState(null,'',isMaster?'/mestre':'/');setError('A sessão foi encerrada pelo mestre.');}
    };
    socket.onclose=()=>{if(ws.current!==socket)return;setConnected(false);if(desiredCode.current===nextCode&&document.visibilityState!=='hidden'){const delay=Math.min(30_000,1000*2**Math.min(reconnectAttempts.current++,5));reconnect.current=window.setTimeout(()=>{if(document.visibilityState!=='hidden')connect(nextCode,token,hostKey);},delay);}};
    socket.onerror=()=>{setJoining(false);if(nativeApp&&isMaster)setGmMessage('Servidor do PC indisponível.');else setError('Falha de conexão');};
  }
  connectRef.current=connect;
  useEffect(()=>{const check=watchSessionResume({socket:()=>desiredCode.current?ws.current:null,reconnect:()=>{if(desiredCode.current)connectRef.current(desiredCode.current);}});resumeCheck.current=check;return()=>{check.dispose();resumeCheck.current=null;desiredCode.current=null;clearTimeout(reconnect.current);ws.current?.close();};},[]);
  useEffect(()=>{
    if(attemptedResume.current||!gmReady||nativeApp&&!lanReady)return;
    if(joinFromServerLink){
      attemptedResume.current=true;
      history.replaceState(null,'','/');
      void loadRooms(isMaster?masterKey:'');
    }else if(roomCode){
      const token=playerToken(roomCode);
      if(isMaster||token){
        attemptedResume.current=true;
        connect(roomCode,isMaster?undefined:token??undefined);
      }
    }
  },[isMaster,gmReady,lanReady]);
  async function join(nextCode=invitedRoom??code,playerName=name){
    if(joining||!playerName.trim())return;
    setJoining(true);
    setError('');
    try{
      const cleanCode=nextCode.trim().toUpperCase(),cleanName=playerName.trim();
      const result=await api<{sessionToken:string;room:Room}>('/api/join',{method:'POST',body:JSON.stringify({
        code:cleanCode,name:cleanName,priorToken:playerToken(cleanCode)
      })});
      rememberPlayer(result.room.code,cleanName,result.sessionToken);
      if(nativeApp)localStorage.setItem('caroba-last-room',result.room.code);
      history.replaceState(null,'',`/sala/${result.room.code}`);
      connect(result.room.code,result.sessionToken);
      setArea('grid');
    }catch(error){
      setError(error instanceof Error?error.message:String(error));setJoining(false);
    }
  }
  function enterListedRoom(room:OpenRoom,hostKey=isMaster?masterKey:''){
    setPickedRoom(room);
    setCode(room.code);
    if(hostKey){
      history.replaceState(null,'',`/mestre?room=${room.code}`);
      connect(room.code,undefined,hostKey);
      setArea('grid');
      return;
    }
    const knownName=savedRoomPlayerName(room.code)||savedPlayerName();
    setName(knownName);
    if(knownName)void join(room.code,knownName);
  }
  async function loadRooms(hostKey=isMaster?masterKey:''){
    setLanBusy(true);
    setError('');setOpenRooms(null);setPickedRoom(null);setRoomListMessage('');setOfferManualEntry(false);
    try{
      const response=await serverFetch('/api/open-rooms',{signal:AbortSignal.timeout(3000)});
      if(response.status===404){
        setOfferManualEntry(true);
        setRoomListMessage('Este PC precisa ser atualizado para entrar sem código.');
        return;
      }
      if(!response.ok)throw Error('Não foi possível consultar as salas deste PC.');
      const {rooms}=await response.json() as {rooms:OpenRoom[]};
      setOpenRooms(rooms);
      if(rooms.length===1)enterListedRoom(rooms[0],hostKey);
      if(!rooms.length)setRoomListMessage('Nenhuma sala aberta. Crie uma sala no PC e atualize a lista.');
    }catch(cause){
      setRoomListMessage(cause instanceof Error?cause.message:'Não foi possível consultar as salas deste PC.');
    }finally{setLanBusy(false);}
  }
  async function configureLan(nextInput=lanInput,joinAfterConnect=false){
    if(!nativeApp){
      if(nextInput&&nextInput!==location.origin){
        const url=new URL('/',nextInput);
        if(joinAfterConnect)url.searchParams.set('conectar','1');
        location.assign(url);
      }else if(joinAfterConnect)await loadRooms();
      return;
    }
    const previous=savedLanAddress();
    setLanBusy(true);setLanMessage('');
    try{
      const origin=normalizeLanAddress(nextInput);
      const response=await fetch(origin+'/api/info',{signal:AbortSignal.timeout(3000)});
      if(!response.ok)throw Error('Servidor indisponível.');
      const info=await response.json() as {app?:string};
      if(info.app!=='caroba-rpg')throw Error('Este endereço não é um servidor Caroba.');
      const saved=localStorage.getItem(`caroba-gm-key:${origin}`)||'';
      let hostKey='';
      if(saved){
        const check=await fetch(origin+'/api/campaigns',{headers:{Authorization:'Bearer '+saved},signal:AbortSignal.timeout(3000)});
        if(check.ok)hostKey=saved;
        else if(check.status===401||check.status===403)localStorage.removeItem(`caroba-gm-key:${origin}`);
      }
      if(joinAfterConnect||previous!==origin)attemptedResume.current=true;
      saveLanAddress(origin);
      if(previous!==origin){
        desiredCode.current=null;ws.current?.close();setSnap(null);setConnected(false);
        setCode('');setCampaigns([]);setRooms([]);setCatalogLoaded(false);
        localStorage.removeItem('caroba-last-room');
      }
      localStorage.setItem('caroba-master-key',hostKey);
      setMasterKey(hostKey);setGmVerified(!!hostKey);
      setLanInput(origin);setLanReady(true);setGmMessage('');setLanMessage('Servidor encontrado.');
      if(joinAfterConnect)await loadRooms(hostKey);
    }catch(cause){
      setLanReady(false);
      const message=cause instanceof Error&&cause.message==='Este endereço não é um servidor Caroba.'?cause.message:'Servidor do PC indisponível.';
      setLanMessage(message);setGmMessage(message);
    }finally{setLanBusy(false);}
  }
  async function pairGm(){if(nativeApp&&!lanReady||!gmPairInput.trim())return;setGmPairBusy(true);setGmMessage('');try{const response=await serverFetch('/api/gm-pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:gmPairInput})});const data=await response.json() as {masterKey?:string;error?:string};if(!response.ok||!data.masterKey)throw Error(data.error||'Código inválido.');const check=await serverFetch('/api/campaigns',{headers:{Authorization:`Bearer ${data.masterKey}`}});if(!check.ok)throw Error('Autorização GM inválida.');rememberGmCredential(data.masterKey);setMasterKey(data.masterKey);setGmVerified(true);setGmPairInput('');}catch(cause){setGmMessage(cause instanceof TypeError?'Servidor do PC indisponível.':cause instanceof Error?cause.message:'Não foi possível conectar.');}finally{setGmPairBusy(false);}}
  function enterGridRoom(){if(!/^\d{4}$/.test(code))return;if(isMaster){history.replaceState(null,'',`/mestre?room=${code}`);connect(code);setArea('grid');}else void join();}
  async function createCampaign(){const n=prompt('Nome da campanha');if(!n?.trim())return;try{await api('/api/campaigns',{method:'POST',body:JSON.stringify({name:n.trim()})});await loadMaster();}catch(e){setGmMessage(nativeApp&&e instanceof TypeError?'Servidor do PC indisponível.':String(e));}}
  async function createRoom(campaignId?:string){if(openingRoom)return;setOpeningRoom(true);try{let selected=campaignId;if(!selected){selected=campaigns[0]?.id||(await api<{campaigns:Campaign[]}>('/api/campaigns')).campaigns[0]?.id;if(!selected){const campaign=await api<Campaign>('/api/campaigns',{method:'POST',body:JSON.stringify({name:'Minha campanha'})});selected=campaign.id;}}const room=await api<Room>('/api/rooms',{method:'POST',body:JSON.stringify({campaignId:selected,name:'Mesa local'})});openRoom(room);void loadMaster();}catch(e){setGmMessage(nativeApp&&e instanceof TypeError?'Servidor do PC indisponível.':String(e));}finally{setOpeningRoom(false);}}
  function openRoom(r:Room){history.replaceState(null,'',`/mestre?room=${r.code}`);connect(r.code);setArea('gm');setTool('pan');setShowRoomPanel(false);setConfirmEnd(false);}
  async function removeEndedRoom(campaignId:string,roomId?:string){const item=roomId?rooms.find(room=>room.id===roomId):null;const label=item?`a sala encerrada ${item.code.slice(0,4)}`:'todas as salas encerradas desta campanha';if(!confirm(`Excluir ${label}? Esta ação não pode ser desfeita.`))return;try{await api(`/api/campaigns/${campaignId}/ended-rooms${roomId?`/${roomId}`:''}`,{method:'DELETE'});await loadMaster();}catch(cause){setError(String(cause));}}
  async function endRoom(alreadyConfirmed=false){if(!snap||(!alreadyConfirmed&&!confirm(`Encerrar a sala ${snap.room.code}? Os jogadores serão desconectados.`)))return;try{await api(`/api/rooms/${snap.room.code}/end`,{method:'POST'});desiredCode.current=null;ws.current?.close();setSnap(null);setConnected(false);setConnectedPlayers([]);setShowRoomPanel(false);setInviteOpen(false);setArea('gm');history.replaceState(null,'','/mestre');await loadMaster();}catch(e){setGmMessage(nativeApp&&e instanceof TypeError?'Servidor do PC indisponível.':String(e));}finally{setConfirmEnd(false);}}
  useEffect(()=>{if(error)console.error('[Caroba]',error);},[error]);
  async function upload(file:File):Promise<string>{const response=await serverFetch('/api/upload',{method:'POST',headers:{Authorization:`Bearer ${masterKey}`,'Content-Type':file.type},body:file});const data=await response.json();if(!response.ok)throw Error(data.error);return data.url;}
  async function importMap(file:File){if(!snap)return;if(snap.scene.size==='image'&&!confirm('Se o novo mapa reduzir os limites, os elementos serão reposicionados para dentro. Continuar?'))return;try{const image=await upload(file);send({type:'setMap',image,imageX:snap.map.imageX,imageY:snap.map.imageY,imageScale:snap.map.imageScale,reposition:snap.scene.size==='image',fitToScene:true});}catch(e){setError(String(e));}}
  async function importTokenImage(file:File,t:Token){try{const image=await upload(file);send({type:'updateToken',tokenId:t.id,patch:{image}});}catch(e){setError(String(e));}}
  async function addOwnVisual(){if(!selectedToken||!visualFile||!visualName.trim()||!snap)return;setVisualBusy(true);try{const response=await referenceRequest(`/api/token-visual-upload?tokenId=${encodeURIComponent(selectedToken.id)}`,{method:'POST',headers:{'Content-Type':visualFile.type},body:visualFile});const data=await response.json() as {url?:string;error?:string};if(!response.ok||!data.url)throw Error(data.error||'Falha ao enviar imagem.');send({type:'addTokenForm',tokenId:selectedToken.id,name:visualName.trim(),image:data.url,color:selectedToken.color});setVisualFile(null);setVisualName('');}catch(cause){setError(String(cause));}finally{setVisualBusy(false);}}
  function createQuickToken(){const label=quickName.trim();if(!snap||!label)return;const position=nextOpenCell(snap.tokens);send({type:'createToken',name:label,x:position.x,y:position.y,color:'#c27a65',size:1,ownerId:quickOwner||null});setQuickName('');}
  async function createQuickTokens(){const label=quickName.trim();if(!snap||!isMaster||!label)return;try{const image=quickImage?await upload(quickImage):null;const center=gridViewportCenter.current;const position=center?{x:Math.floor(center.x),y:Math.floor(center.y)}:nextOpenCell(snap.tokens);send({type:'createTokens',name:label,quantity:quickQuantity,x:position.x,y:position.y,color:'#c27a65',size:quickSize,ownerId:quickOwner||null,image,hidden:quickHidden});setQuickName('');setQuickQuantity(1);setQuickSize(1);setQuickHidden(false);setQuickImage(null);setQuickTokenOpen(false);setGridToolMenuOpen(false);}catch(cause){setError(String(cause));}}
  function chooseMapTool(next:Tool){setTool(next);setGridToolMenuOpen(false);setGmPanelOpen(false);setSelectedIds([]);}
  const room=snap?.room;
  const activeRooms=rooms.filter(item=>item.active);
  const resumeRoom=activeRooms.find(item=>item.id===lastGmRoom)??activeRooms[0];
  const campaignName=(campaignId:string)=>campaigns.find(campaign=>campaign.id===campaignId)?.name??'Campanha';
  function openInvite(){
    setModuleMenuOpen(false);
    refreshNetwork(version=>version+1);
    setInviteOpen(true);
  }
  const inviteProps=room&&isMaster?{
    code:room.code,addresses,address:ip,invitation:qr?.key===qrKey?qr.invite:null,
    problem:networkProblem||qrProblem,players:connectedPlayers,onAddress:setIp,
    onRefresh:()=>refreshNetwork(version=>version+1)
  }:null;
  if(invitedRoom&&!snap)return <main className="invited-player">
    <form onSubmit={event=>{event.preventDefault();void join();}}>
      <span className="invite-brand">CAROBA RPG</span>
      <h1>Entrar na sala {invitedRoom}</h1>
      {joining?<p role="status">Conectando à sala…</p>:<>
        <label>Seu nome<input autoComplete="nickname" value={name} onChange={event=>setName(event.target.value)} placeholder="Como vão chamar você?" maxLength={40}/></label>
        <button type="submit" disabled={!name.trim()}>Entrar na sala</button>
      </>}
      {error&&<p role="alert">{error}</p>}
    </form>
  </main>;
  return <div className="app">
    {sheetLoaded&&<React.Suspense fallback={null}><SheetApp active={area==='sheet'} isMaster={isMaster} campaignId={snap?.room.campaignId||campaigns[0]?.id||null} cacheKey={code&&(isMaster||playerToken(code))?`${code}:${isMaster?'gm':playerToken(code)}`:null} snap={snap} connected={connected} send={send} api={api} ensureCampaign={ensureSheetCampaign} onRoll={rollFromSheet} focusSheetId={focusSheetId} onFocusHandled={()=>setFocusSheetId(null)}/></React.Suspense>}
    {referenceLoaded&&<React.Suspense fallback={null}><ReferenceApp active={area==='reference'} isMaster={isMaster} campaignId={snap?.room.campaignId||campaigns[0]?.id||null} connected={connected} roomCode={snap?.room.code||null} changeVersion={referenceVersion} request={referenceRequest} ensureCampaign={ensureSheetCampaign} source={referenceSource} onSourceChange={setReferenceSource}/></React.Suspense>}
    {diceLoaded&&<iframe ref={diceFrame} className={`dice-embedded ${area==='dice'?'active':''}`} title="Caroba Dice" src={nativeApp?'/dice/index.html':'/dice/'} onLoad={updateDiceContext}/>}
    {area==='gm'&&isMaster&&!snap&&<main className="gm-area"><h1>GM</h1>{gmPairCode&&<details className="gm-pair-controls"><summary>Autorizar outro dispositivo GM</summary><p className="gm-pair-code"><strong>{gmPairCode}</strong><small>Código válido por 10 minutos.</small><button onClick={refreshGmPair}>Novo código</button></p></details>}<section className="gm-server-inline"><button onClick={()=>setGmServerOpen(value=>!value)}>Servidores</button>{gmServerOpen&&<LanServerPicker value={lanInput} onChange={value=>{setLanInput(value);setLanReady(false);setLanMessage('');}} onConnect={origin=>void configureLan(origin)} busy={lanBusy} message={lanMessage} connected={!nativeApp||lanReady}/>}</section>{gmMessage&&<p role="status">{gmMessage}</p>}
      {catalogLoaded?<section className="campaign gm-room-start">
        <h2>Mesa presencial</h2>
        {resumeRoom&&<button className="open-local" disabled={openingRoom} onClick={()=>openRoom(resumeRoom)}>
          <strong>Continuar sala</strong><span>{campaignName(resumeRoom.campaignId)} · {resumeRoom.name} · {resumeRoom.code}</span>
        </button>}
        <button className={resumeRoom?'gm-secondary':'open-local'} disabled={openingRoom} onClick={()=>void createRoom(resumeRoom?.campaignId)}>
          {openingRoom?'Criando sala…':'Criar sala'}
        </button>
      </section>:gmMessage?<button onClick={()=>void loadMaster()}>Tentar carregar salas novamente</button>:<p role="status">Carregando salas…</p>}
      {catalogLoaded&&<>
        <h2>Campanhas salvas</h2>
        {campaigns.length===0?<p>Sua primeira campanha será criada com a sala.</p>:campaigns.map(c=><section className="campaign" key={c.id}>
          <strong>{c.name}</strong>
          <button disabled={openingRoom} onClick={()=>void createRoom(c.id)}>Criar sala nesta campanha</button>
          {activeRooms.filter(r=>r.campaignId===c.id&&r.id!==resumeRoom?.id).map(r=><button className="room" key={r.id} disabled={openingRoom} onClick={()=>openRoom(r)}>
            Continuar {r.name} <span>{r.code}</span>
          </button>)}
          {rooms.filter(r=>r.campaignId===c.id&&!r.active).map(r=><div className="ended-room" key={r.id}><span>Sala encerrada {r.code.slice(0,4)}</span><details><summary aria-label={`Opções da sala encerrada ${r.code.slice(0,4)}`}>⋮</summary><button onClick={()=>void removeEndedRoom(c.id,r.id)}>Excluir sala</button></details></div>)}{rooms.some(r=>r.campaignId===c.id&&!r.active)&&<button className="gm-secondary" onClick={()=>void removeEndedRoom(c.id)}>Limpar salas antigas</button>}
        </section>)}
        <button className="gm-secondary" onClick={createCampaign}>Nova campanha</button>
        <section className="gm-reference-link"><h2>Referência da campanha</h2><button onClick={()=>{setReferenceSource('campaign');setReferenceLoaded(true);setArea('reference');}}>Gerenciar materiais</button></section>
      </>}
    </main>}
    {area==='gm'&&isMaster&&snap&&<main className="gm-area gm-session-hub"><h1>GM · Sessão</h1>{gmPairCode&&<details className="gm-pair-controls"><summary>Autorizar outro dispositivo GM</summary><p className="gm-pair-code"><strong>{gmPairCode}</strong><small>Código válido por 10 minutos.</small><button onClick={refreshGmPair}>Novo código</button></p></details>}<section className="gm-server-inline"><button onClick={()=>setGmServerOpen(value=>!value)}>Servidores</button>{gmServerOpen&&<LanServerPicker value={lanInput} onChange={value=>{setLanInput(value);setLanReady(false);setLanMessage('');}} onConnect={origin=>void configureLan(origin)} busy={lanBusy} message={lanMessage} connected={!nativeApp||lanReady}/>}</section>{gmMessage&&<p role="status">{gmMessage}</p>}<section className="campaign gm-room-invite">
      <h2>{snap.room.name} · Sala {snap.room.code}</h2>
      <p>{campaignName(snap.room.campaignId)} · {connected?'Conectada':'Reconectando…'}</p>
      <h3>Convidar jogadores</h3>
      {inviteProps&&<RoomInvite {...inviteProps}/>}
      <button className="open-local" onClick={()=>setArea('grid')}>Abrir Grid</button>
    </section><section className="campaign display-manager"><h2>Tela da Mesa</h2><button onClick={()=>void openDisplay()}>Abrir Tela da Mesa</button><label>Mostrar<select value={displayMode} onChange={event=>setDisplayMode(event.target.value as RoomDisplaySettings['mode'])}><option value="grid">Grid atual</option><option value="reference">Material da Referência</option><option value="neutral">Tela neutra / campanha</option></select></label>{displayMode==='reference'&&<><label>Material<select value={displayFileId} onChange={event=>setDisplayFileId(event.target.value)}><option value="">Escolha um material</option>{displayFiles.map(file=><option key={file.id} value={file.id}>{file.name}</option>)}</select></label>{displayFiles.find(file=>file.id===displayFileId)?.mimeType==='application/pdf'&&<label>Página (opcional)<input type="number" min="1" max="10000" inputMode="numeric" value={displayPage} onChange={event=>setDisplayPage(event.target.value)}/></label>}</>}<label className="display-roll-toggle"><input type="checkbox" checked={displayLastRoll} onChange={event=>setDisplayLastRoll(event.target.checked)}/> Mostrar última rolagem pública</label><button onClick={()=>void saveDisplay()} disabled={displaySaving||(displayMode==='reference'&&!displayFileId)}>{displaySaving?'Salvando…':'Atualizar Tela da Mesa'}</button>{displayAccess&&<div className="display-access"><img src={displayAccess.qr} alt="QR Code da Tela da Mesa"/><a href={displayAccess.url} target="_blank" rel="noreferrer">Abrir link da Tela da Mesa</a></div>}</section><section className="campaign"><h2>Referência da campanha</h2><button onClick={()=>{setReferenceSource('campaign');setReferenceLoaded(true);setArea('reference');}}>Gerenciar materiais</button></section><section className="campaign"><h2>Histórico de salas</h2>{rooms.filter(item=>item.campaignId===snap.room.campaignId&&!item.active).map(item=><div className="ended-room" key={item.id}><span>Sala encerrada {item.code.slice(0,4)}</span><details><summary aria-label={`Opções da sala encerrada ${item.code.slice(0,4)}`}>⋮</summary><button onClick={()=>void removeEndedRoom(snap.room.campaignId,item.id)}>Excluir sala</button></details></div>)}{rooms.some(item=>item.campaignId===snap.room.campaignId&&!item.active)?<button onClick={()=>void removeEndedRoom(snap.room.campaignId)}>Limpar salas antigas</button>:<p>Nenhuma sala encerrada.</p>}</section><section className="campaign"><h2>Encerrar sessão</h2>{!confirmEnd?<button className="danger" onClick={()=>setConfirmEnd(true)}>Encerrar sessão</button>:<div className="gm-session-confirm"><p>Encerrar esta sessão?</p><button onClick={()=>setConfirmEnd(false)}>Cancelar</button><button className="danger" onClick={()=>void endRoom(true)}>Encerrar</button></div>}</section></main>}
    {area==='gm'&&invitedRoom&&<main className="gm-area"><h1>GM</h1><p><a href="/mestre">Abrir painel do mestre</a></p></main>}
    {area==='gm'&&!isMaster&&!invitedRoom&&<main className="gm-area gm-mobile-pair"><h1>GM</h1><p>Autorize este dispositivo uma vez para gerenciar campanhas.</p><LanServerPicker value={lanInput} onChange={value=>{setLanInput(value);setLanReady(false);setLanMessage('');}} onConnect={origin=>void configureLan(origin)} busy={lanBusy} message={lanMessage} connected={!nativeApp||lanReady}/>{(!nativeApp||lanReady)&&<section className="campaign"><h2>Autorizar este dispositivo</h2><p>Informe o código mostrado na área GM de um dispositivo autorizado ou na inicialização do servidor. É necessário apenas uma vez por servidor.</p><label>Código de pareamento<input value={gmPairInput} maxLength={8} autoCapitalize="characters" onChange={event=>setGmPairInput(event.target.value.toUpperCase())}/></label><button disabled={gmPairBusy||!gmPairInput.trim()} onClick={()=>void pairGm()}>{gmPairBusy?'Conectando…':'Acessar campanhas'}</button></section>}{gmMessage&&<p role="status">{gmMessage}</p>}{lanMessage&&<p role="status">{lanMessage}</p>}</main>}
    <div className={`grid-stage ${area==='grid'?'active':''} ${isMaster?'gm-grid-stage':''} ${['area','fog','erase'].includes(tool)?'drawing-tool':''}`}>
    {area==='grid'&&!snap&&<div className="join">
      <h1>Entrar em uma mesa</h1>
      <LanServerPicker value={lanInput} onChange={value=>{
        setLanInput(value);setLanReady(false);setLanMessage('');
        setOpenRooms(null);setPickedRoom(null);setRoomListMessage('');setOfferManualEntry(false);
      }} onConnect={origin=>void configureLan(origin,true)} busy={lanBusy||joining} message={lanMessage} connected={!nativeApp||lanReady}/>
      {lanBusy&&<p role="status">Procurando salas…</p>}
      {roomListMessage&&<p role="status">{roomListMessage}</p>}
      {joining&&<p role="status">Entrando na sala…</p>}
      {!joining&&pickedRoom&&!isMaster&&<form className="quick-room-entry" onSubmit={event=>{
        event.preventDefault();void join(pickedRoom.code);
      }}>
        <h2>{pickedRoom.name}</h2>
        <label>Seu nome<input autoComplete="nickname" value={name} onChange={event=>setName(event.target.value)} maxLength={40}/></label>
        <button type="submit" disabled={!name.trim()||lanBusy}>Entrar</button>
      </form>}
      {!joining&&openRooms&&openRooms.length>1&&<section className="quick-room-entry">
        <h2>Escolha a sala</h2>
        {openRooms.map(room=><button key={room.code} disabled={lanBusy} onClick={()=>enterListedRoom(room)}>
          {room.name}{openRooms.some(other=>other.code!==room.code&&other.name===room.name)&&` · Sala ${room.code}`}
        </button>)}
      </section>}
      {!joining&&!lanBusy&&!pickedRoom&&(!nativeApp||lanReady)&&<button onClick={()=>void loadRooms()}>{openRooms||roomListMessage?'Atualizar salas':'Ver salas abertas'}</button>}
      {!pickedRoom&&!joining&&!lanBusy&&(!nativeApp||lanReady)&&<details open={offerManualEntry||undefined}>
        <summary>Entrar com código</summary>
        <form className="quick-room-entry" onSubmit={event=>{event.preventDefault();enterGridRoom();}}>
          <label>Código da sala<input aria-label="Código de quatro dígitos" value={code} onChange={event=>setCode(event.target.value.replace(/\D/g,'').slice(0,4))} placeholder="0000" inputMode="numeric" maxLength={4}/></label>
          {!isMaster&&<label>Seu nome<input autoComplete="nickname" value={name} onChange={event=>setName(event.target.value)} maxLength={40}/></label>}
          <button disabled={!/^\d{4}$/.test(code)||!isMaster&&!name.trim()}>Entrar</button>
        </form>
      </details>}
      {isMaster&&<button onClick={()=>setArea('gm')}>Abrir ou gerenciar salas no GM</button>}
    </div>}
    {snap&&<>
      <header className="topbar"><button className="room-summary" onClick={()=>setShowRoomPanel(!showRoomPanel)}>Sala {session.code} <small>• {connectedPlayers.length} jogador{connectedPlayers.length===1?'':'es'}</small></button><span className={session.connected?'online':'offline'}>{session.connected?'●':'○'}</span><button className={`grid-lines-toggle ${showGridLines?'active':''}`} aria-label={showGridLines?'Ocultar linhas do grid':'Mostrar linhas do grid'} aria-pressed={showGridLines} title={showGridLines?'Ocultar linhas do grid':'Mostrar linhas do grid'} onClick={()=>setShowGridLines(value=>!value)}>▦</button><ModeControl area={area} isMaster={isMaster} mode={session.mode||'free'} onChange={mode=>send({type:'setGridMode',mode})}/></header>
      <Grid snap={snap} loadMapImage={loadMapImage} loadTokenImage={loadMapImage} selected={selected} selectedIds={isMaster?selectedIds:[]} onSelect={setSelected} onSelectMany={isMaster?setSelectedIds:undefined} onTokenTap={id=>{setFormPickerOpen(false);if(!isMaster&&snap.tokens.some(token=>token.id===id&&token.ownerId===snap.me.playerId))setVisualsOpen(true);}} onViewportCenter={point=>{gridViewportCenter.current=point;}} send={send} tool={isMaster?tool:'pan'} color={color} fog={fog} areaEffect={areaEffect} areaShape={areaShape} eraseLayer={eraseLayer} onText={(x,y)=>{const text=prompt('Texto no mapa');if(text?.trim())send({type:'addText',x,y,text:text.trim()});}} onMapMove={(dx,dy)=>send({type:'setMap',...snap.map,imageX:snap.map.imageX+dx,imageY:snap.map.imageY+dy})} ping={ping} active={area==='grid'} showGridLines={showGridLines}/>
      {isMaster&&selectedToken&&selectedIds.length<2&&!showRoomPanel&&!gmPanelOpen&&!tokenEditOpen&&<div className="gm-selected-token"><strong>{selectedToken.name}</strong><button onClick={()=>setTokenEditOpen(true)}>Editar</button><button onClick={()=>send({type:'updateToken',tokenId:selectedToken.id,patch:{hidden:!selectedToken.hidden}})}>{selectedToken.hidden?'Revelar':'Ocultar'}</button></div>}
      {isMaster&&tokenEditOpen&&selectedToken&&<aside className="token-editor-sheet"><button className="token-editor-close" onClick={()=>setTokenEditOpen(false)}>Fechar</button><TokenEditor key={selectedToken.id} token={selectedToken} abilities={snap.characters.find(c=>c.tokenId===selectedToken.id)?.abilities||[]} players={snap.players} send={send} upload={importTokenImage} uploadAsset={upload}/></aside>}
      {(area==='grid'||area==='gm')&&<div className="grid-quick-rolls" aria-label="Rolagens rápidas"><span className="quick-roll-label">Rolar</span>{[20,12,10,8,6,4].map(sides=><button key={sides} onClick={()=>quickGridRoll(sides)} aria-label={`Rolar d${sides}`}>d{sides}</button>)}<button className="quick-roll-more" onClick={showDiceArea} aria-label="Abrir Dice">+</button></div>}
      {quickRollResult&&<output className="grid-quick-result" aria-live="polite"><strong>{quickRollResult.expression} → {quickRollResult.total}</strong><span>{quickRollResult.rolls.join(', ')}</span></output>}
      {showRoomPanel&&<aside className="room-panel"><div className="panel-heading"><h2>Sala {room?.code}</h2><button aria-label="Fechar painel da sala" onClick={()=>setShowRoomPanel(false)}>×</button></div>{inviteProps&&<button onClick={openInvite}>Convidar jogadores</button>}<h3>Jogadores conectados</h3>{connectedPlayers.length?connectedPlayers.map(p=><div key={p.id}>{p.name}</div>):<p>Ninguém entrou ainda.</p>}{isMaster&&<button className="danger" onClick={()=>void endRoom()}>Encerrar sala</button>}</aside>}
      {isMaster&&gmPanelOpen&&!showRoomPanel&&<aside className="master-panel gm-control-panel"><button className="gm-panel-close" onClick={()=>setGmPanelOpen(false)}>Fechar</button><h2>Personagens e tokens</h2><p>Arraste qualquer token no mapa para movê-lo.</p><h3>Jogadores</h3><div className="gm-player-list">{snap.players.map(player=><span key={player.id}>{player.name}{connectedPlayers.some(connected=>connected.id===player.id)?' · online':''}</span>)}</div><form className="quick-token-form" onSubmit={e=>{e.preventDefault();createQuickToken();}}><h3>Novo token</h3><label>Nome<input value={quickName} maxLength={60} onChange={e=>setQuickName(e.target.value)} placeholder="Ex.: Goblin"/></label><label>Dono<select value={quickOwner} onChange={e=>setQuickOwner(e.target.value)}><option value="">Mestre</option>{snap.players.map(player=><option key={player.id} value={player.id}>{player.name}</option>)}</select></label><button type="submit" disabled={!quickName.trim()||!connected}>+ Criar token</button></form><h3>Tokens no mapa</h3><div className="gm-token-list">{snap.tokens.map(token=><button key={token.id} className={selected===token.id?'active':''} onClick={()=>setSelected(token.id)}><span className="token-swatch" style={{background:token.color}}/>{token.name}<small>{snap.players.find(player=>player.id===token.ownerId)?.name||'Mestre'}</small></button>)}</div>{selectedToken&&<><TokenEditor key={selectedToken.id} token={selectedToken} abilities={snap.characters.find(c=>c.tokenId===selectedToken.id)?.abilities||[]} players={snap.players} send={send} upload={importTokenImage} uploadAsset={upload}/>{snap.sheets.some(sheet=>sheet.tokenId===selectedToken.id)&&<button onClick={()=>{setFocusSheetId(snap.sheets.find(sheet=>sheet.tokenId===selectedToken.id)!.id);setSheetLoaded(true);setArea('sheet');}}>Abrir ficha vinculada</button>}</>}</aside>}
      {isMaster&&<>
        {['area','fog','erase'].includes(tool)&&<div className="gm-draw-options" aria-label="Opções da ferramenta">{tool==='area'&&<select aria-label="Efeito visual" value={areaEffect} onChange={event=>setAreaEffect(event.target.value as AreaEffect)}><option value="fire">Criar: fogo</option><option value="water">Criar: água</option><option value="mist">Criar: névoa</option><option value="difficult">Criar: difícil</option></select>}{tool==='fog'&&<select aria-label="Visibilidade" value={fog} onChange={event=>setFog(event.target.value as typeof fog)}><option value="hidden">Fog: esconder</option><option value="partial">Fog: parcial</option><option value="visible">Fog: revelar</option></select>}{tool==='erase'&&<select aria-label="Camada da borracha" value={eraseLayer} onChange={event=>setEraseLayer(event.target.value as typeof eraseLayer)}><option value="terrain">Apagar: terreno</option><option value="fog">Apagar: fog</option></select>}<button className={areaShape==='circle'?'active':''} aria-label="Forma circular" onClick={()=>setAreaShape('circle')}>○</button><button className={areaShape==='rect'?'active':''} aria-label="Forma retangular" onClick={()=>setAreaShape('rect')}>□</button></div>}
        <div className="gm-map-toolbar" aria-label="Ferramentas do mestre"><button className={tool==='pan'?'active':''} onClick={()=>chooseMapTool('pan')}>Mover</button><button className={tool==='select'?'active':''} onClick={()=>chooseMapTool('select')}>Selecionar</button><button aria-expanded={gridToolMenuOpen} onClick={()=>setGridToolMenuOpen(value=>!value)}>Ferramentas</button><button aria-expanded={scenesOpen} onClick={()=>{setGridToolMenuOpen(false);setGmPanelOpen(false);setScenesOpen(value=>!value);}}>Cenas</button></div>
        {selectedIds.length>1&&<div className="gm-selection-actions"><button onClick={()=>{setSelectedIds([]);setSelected(null);}}>Limpar seleção ({selectedIds.length})</button><button className="danger" onClick={()=>{if(confirm(`Excluir ${selectedIds.length} tokens selecionados?`)){send({type:'deleteTokens',tokenIds:selectedIds});setSelectedIds([]);setSelected(null);}}}>Excluir selecionados</button></div>}
        {gridToolMenuOpen&&<><button className="gm-tool-shade" aria-label="Fechar ferramentas" onClick={()=>setGridToolMenuOpen(false)}/><section className="gm-tool-sheet" aria-label="Ferramentas do Grid"><h2>Ferramentas</h2><div><button onClick={()=>chooseMapTool('area')}>Terreno/Efeito</button><button onClick={()=>chooseMapTool('fog')}>Fog/Visibilidade</button><button onClick={()=>chooseMapTool('erase')}>Borracha</button><button onClick={()=>{setGridToolMenuOpen(false);setQuickTokenOpen(true);}}>+ Token rápido</button><button onClick={()=>chooseMapTool('wall')}>Parede</button><button onClick={()=>chooseMapTool('eraseWall')}>Apagar parede</button><button onClick={()=>chooseMapTool('text')}>Texto</button><button onClick={()=>chooseMapTool('map')}>Mover imagem</button><label className="gm-map-file">{snap.map.image?'Trocar mapa':'Importar mapa'}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={event=>{const file=event.target.files?.[0];if(file)void importMap(file);event.target.value='';setGridToolMenuOpen(false);}}/></label>{snap.map.image&&<button onClick={()=>{send({type:'setMap',image:null,imageX:0,imageY:0,imageScale:1});setGridToolMenuOpen(false);}}>Remover imagem</button>}<button onClick={()=>{setGridToolMenuOpen(false);setGmPanelOpen(true);}}>Gerenciar tokens</button></div>{snap.map.image&&<label>Escala do mapa<input type="range" min="0.1" max="4" step="0.05" value={snap.map.imageScale} onChange={event=>send({type:'setMap',...snap.map,imageScale:Number(event.target.value)})}/></label>}<button className="danger" onClick={()=>{if(confirm('Apagar todos os elementos deste mapa?')){send({type:'clearMap'});setGridToolMenuOpen(false);}}}>Limpar mapa</button></section></>}
        {quickTokenOpen&&<><button className="gm-tool-shade" aria-label="Cancelar token rápido" onClick={()=>setQuickTokenOpen(false)}/><form className="gm-tool-sheet quick-token-sheet" onSubmit={event=>{event.preventDefault();void createQuickTokens();}}><h2>Token rápido</h2><label>Nome<input autoFocus value={quickName} maxLength={60} onChange={event=>setQuickName(event.target.value)} placeholder="Goblin"/></label><div className="quick-token-row"><label>Quantidade<input type="number" inputMode="numeric" min="1" max="30" value={quickQuantity} onChange={event=>setQuickQuantity(Math.min(30,Math.max(1,Number(event.target.value)||1)))}/></label><label>Tamanho<select value={quickSize} onChange={event=>setQuickSize(Number(event.target.value))}><option value="1">1×</option><option value="2">2×</option><option value="3">3×</option><option value="4">4×</option></select></label></div><label>Visual<input type="file" accept="image/png,image/jpeg,image/webp" onChange={event=>setQuickImage(event.target.files?.[0]??null)}/><small>{quickImage?'Imagem selecionada':'Genérico'}</small></label><label className="quick-token-check"><input type="checkbox" checked={quickHidden} onChange={event=>setQuickHidden(event.target.checked)}/> Oculto dos jogadores</label><div className="quick-token-actions"><button type="button" onClick={()=>setQuickTokenOpen(false)}>Cancelar</button><button disabled={!quickName.trim()||!connected}>Criar</button></div></form></>}
        {scenesOpen&&<ScenePanel snapshot={snap} send={send} onMapFile={file=>void importMap(file)} onClose={()=>setScenesOpen(false)}/>}
      </>}
      {!isMaster&&<div className="player-bar"><span className="player-hp">HP {selectedToken?.hp??'—'}/{selectedToken?.maxHp??'—'}</span><button aria-expanded={visualsOpen} onClick={()=>{setVisualsOpen(value=>!value);setConditionsOpen(false);}}>Visuais</button><button aria-expanded={conditionsOpen} onClick={()=>{setConditionsOpen(value=>!value);setVisualsOpen(false);}}>Condições{(selectedToken?.conditions??[]).some(item=>item.active)?' ·':''}</button>{visualsOpen&&<div className="sheet player-visuals" role="dialog" aria-label="Visuais do token"><div className="visuals-heading"><strong>Visuais{selectedToken?` · ${selectedToken.name}`:''}</strong><button aria-label="Fechar visuais" onClick={()=>setVisualsOpen(false)}>×</button></div>{snap.tokens.filter(token=>token.ownerId===snap.me.playerId).length>1&&<select aria-label="Seu token" value={selectedToken?.id??''} onChange={event=>setSelected(event.target.value)}>{snap.tokens.filter(token=>token.ownerId===snap.me.playerId).map(token=><option key={token.id} value={token.id}>{token.name}</option>)}</select>}{selectedToken?<><button className={`visual-option ${!selectedToken.activeFormId?'active':''}`} onClick={()=>{send({type:'switchTokenForm',tokenId:selectedToken.id,formId:null});setVisualsOpen(false);}}>{selectedToken.image?<TokenThumbnail source={selectedToken.image} load={loadMapImage}/>:<span className="visual-swatch" style={{background:selectedToken.color}}/>}<span>Normal</span>{!selectedToken.activeFormId&&<b>✓</b>}</button>{(selectedToken.forms??[]).map(form=><button key={form.id} className={`visual-option ${selectedToken.activeFormId===form.id?'active':''}`} onClick={()=>{send({type:'switchTokenForm',tokenId:selectedToken.id,formId:form.id});setVisualsOpen(false);}}>{form.image?<TokenThumbnail source={form.image} load={loadMapImage}/>:<span className="visual-swatch" style={{background:form.color}}/>}<span>{form.name}</span>{selectedToken.activeFormId===form.id&&<b>✓</b>}</button>)}<details className="visual-add"><summary>+ Adicionar visual</summary><label>Nome<input value={visualName} maxLength={60} placeholder="Ex.: Transformado" onChange={event=>setVisualName(event.target.value)}/></label><label>Imagem<input type="file" accept="image/png,image/jpeg,image/webp" onChange={event=>setVisualFile(event.target.files?.[0]??null)}/></label><button disabled={visualBusy||!visualName.trim()||!visualFile||!connected} onClick={()=>void addOwnVisual()}>{visualBusy?'Salvando…':'Salvar visual'}</button></details><label className="visual-size">Tamanho <select value={selectedToken.size} onChange={event=>send({type:'setOwnTokenSize',tokenId:selectedToken.id,size:Number(event.target.value)})}>{[1,2,3,4].map(size=><option key={size} value={size}>{size}×</option>)}</select></label></>:<p>Seu token aparecerá aqui ao entrar na sala.</p>}</div>}{conditionsOpen&&<div className="sheet player-conditions" role="dialog" aria-label="Condições do token"><div className="visuals-heading"><strong>Condições{selectedToken?` · ${selectedToken.name}`:''}</strong><button aria-label="Fechar condições" onClick={()=>setConditionsOpen(false)}>×</button></div>{selectedToken?<>{(selectedToken.conditions??[]).map(condition=><div className="condition-row" key={condition.id}><button aria-label={`Alternar ${condition.name}`} onClick={()=>send({type:'setTokenConditionActive',tokenId:selectedToken.id,conditionId:condition.id,active:!condition.active})}>{condition.active?'✓':'○'}</button><span>{condition.name}{condition.note&&<small>{condition.note}</small>}</span><button aria-label={`Remover ${condition.name}`} onClick={()=>send({type:'removeTokenCondition',tokenId:selectedToken.id,conditionId:condition.id})}>×</button></div>)}<form onSubmit={event=>{event.preventDefault();if(!conditionName.trim())return;send({type:'addTokenCondition',tokenId:selectedToken.id,name:conditionName.trim(),note:conditionNote.trim()});setConditionName('');setConditionNote('');}}><label>Nova condição<input value={conditionName} maxLength={60} onChange={event=>setConditionName(event.target.value)} placeholder="Ex.: Envenenado"/></label><label>Nota opcional<input value={conditionNote} maxLength={200} onChange={event=>setConditionNote(event.target.value)}/></label><button disabled={!connected||!conditionName.trim()}>+ Adicionar condição</button></form></>:<p>Seu token aparecerá aqui ao entrar na sala.</p>}</div>}</div>}      {isMaster&&selectedToken&&ownForms.length>0&&<div className={`token-form-control ${isMaster?'master-form-control':''}`}><button aria-expanded={formPickerOpen} onClick={()=>setFormPickerOpen(value=>!value)}>Trocar forma</button>{formPickerOpen&&<div className="token-form-choices"><strong>Forma atual: {ownForms.find(form=>form.id===selectedToken.activeFormId)?.name||'Principal'}</strong><button className={!selectedToken.activeFormId?'active':''} onClick={()=>{send({type:'switchTokenForm',tokenId:selectedToken.id,formId:null});setFormPickerOpen(false);}}>Principal</button>{ownForms.map(form=><button key={form.id} className={selectedToken.activeFormId===form.id?'active':''} onClick={()=>{send({type:'switchTokenForm',tokenId:selectedToken.id,formId:form.id});setFormPickerOpen(false);}}>{form.name}</button>)}</div>}</div>}
      {snap.sessionRolls.length>0&&<details className="session-rolls"><summary>Rolagens da sessão ({snap.sessionRolls.length})</summary><div>{snap.sessionRolls.map(roll=><p key={roll.id}><small>{new Date(roll.createdAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})} · {roll.scope==='gm'?'Só GM':'Mesa'}</small><br/>{roll.by} rolou {roll.result.expression} → <strong>{roll.result.total}</strong><br/><small>{roll.result.rolls.join(', ')}</small></p>)}</div></details>}      {log.length>0&&<div className="roll-log">{log.slice(0,3).map((l,i)=><div key={i}>{l}</div>)}</div>}
    </>}
    </div>
    {moduleMenuOpen&&<><button className="module-menu-shade" aria-label="Fechar menu de módulos" onClick={()=>setModuleMenuOpen(false)}/><nav className="module-menu" aria-label="Módulos do Caroba RPG"><strong>CAROBA RPG</strong>{inviteProps&&<button onClick={openInvite}>Convidar jogadores</button>}{([['sheet','Ficha'],['reference','Referência'],['grid','Grid'],['gm','GM']] as [Area,string][]).map(([id,label])=><button key={id} className={area===id?'active':''} onClick={()=>navigateModule(id)}>{label}</button>)}</nav></>}
    {inviteOpen&&inviteProps&&<RoomInviteDialog {...inviteProps} onClose={()=>setInviteOpen(false)}/>}
    <nav className="global-bottom-nav" aria-label="Navegação principal"><button className={area==='dice'&&diceScreen==='dice'?'active':''} aria-current={area==='dice'&&diceScreen==='dice'?'page':undefined} onClick={()=>navigateDice('dice')}><span className="nav-icon" aria-hidden="true">◇</span><span>Dados</span></button><button className={area==='dice'&&diceScreen==='history'?'active':''} aria-current={area==='dice'&&diceScreen==='history'?'page':undefined} onClick={()=>navigateDice('history')}><span className="nav-icon" aria-hidden="true">▤</span><span>Histórico</span></button><button className={area==='dice'&&diceScreen==='favorites'?'active':''} aria-current={area==='dice'&&diceScreen==='favorites'?'page':undefined} onClick={()=>navigateDice('favorites')}><span className="nav-icon" aria-hidden="true">✦</span><span>Arsenal</span></button><button className={area!=='dice'?'active':''} aria-current={area!=='dice'?'page':undefined} aria-expanded={moduleMenuOpen} onClick={()=>setModuleMenuOpen(value=>!value)}><span className="nav-icon" aria-hidden="true">▦</span><span>RPG</span></button></nav>
    {error&&<div className="error" role="alert" onClick={()=>setError('')}>{friendlyError(error)} ×</div>}
  </div>;
}
function friendlyError(raw:string):string{
  const text=raw.replace(/^Error:\s*/,'');
  if(/^\s*\[\s*[\r\n{]/.test(text))return 'Ação rejeitada pelo servidor. Atualize a página e tente novamente.';
  if(/sala[^.]{0,60}encerrada|encerrada pelo mestre/i.test(text))return text.length<120?text:'A sessão foi encerrada pelo mestre.';
  if(/conex|network|fetch|falha de rede|desconect|reconect|offline/i.test(text))return 'Conexão perdida.';
  if(/404|não encontrad|inexistente|sem sala/i.test(text))return 'Sala não encontrada.';
  if(/abrir|criar|room|mestre|join|entrar|código|autoriz|permiss/i.test(text))return 'Não foi possível abrir a sala.';
  const first=text.split('\n')[0];
  return first.length>160?first.slice(0,157)+'…':first;
}
function nextOpenCell(tokens:Token[]){
  for(let index=0;index<10_000;index++){
    const x=2+(index%8)*2,y=2+Math.floor(index/8)*2;
    if(!tokens.some(token=>x<token.x+token.size&&x+1>token.x&&y<token.y+token.size&&y+1>token.y))return {x,y};
  }
  return {x:2,y:2};
}
function ConditionEditor({token,send}:{token:Token;send:(action:unknown)=>void}){
  const [name,setName]=useState(''),[note,setNote]=useState('');
  return <section className="token-conditions-editor"><h4>Condições</h4>{(token.conditions??[]).map(condition=><div className="condition-row" key={condition.id}><button onClick={()=>send({type:'setTokenConditionActive',tokenId:token.id,conditionId:condition.id,active:!condition.active})}>{condition.active?'✓':'○'}</button><span>{condition.name}{condition.note&&<small>{condition.note}</small>}</span><button onClick={()=>send({type:'removeTokenCondition',tokenId:token.id,conditionId:condition.id})}>×</button></div>)}<form onSubmit={event=>{event.preventDefault();if(!name.trim())return;send({type:'addTokenCondition',tokenId:token.id,name:name.trim(),note:note.trim()});setName('');setNote('');}}><label>Nova condição<input value={name} maxLength={60} onChange={event=>setName(event.target.value)}/></label><label>Nota opcional<input value={note} maxLength={200} onChange={event=>setNote(event.target.value)}/></label><button disabled={!name.trim()}>+ Adicionar</button></form></section>;
}
function TokenThumbnail({source,load}:{source:string;load:(source:string)=>Promise<Blob>}){
  const [url,setUrl]=useState<string>();
  useEffect(()=>{
    let cancelled=false,objectUrl:string|undefined;
    setUrl(undefined);
    void load(source).then(blob=>{if(cancelled)return;objectUrl=URL.createObjectURL(blob);setUrl(objectUrl);}).catch(()=>{});
    return()=>{cancelled=true;if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[source,load]);
  return url?<img src={url} alt=""/>:<span className="visual-swatch"/>;
}
function TokenEditor({token,abilities,players,send,upload,uploadAsset}:{token:Token;abilities:string[];players:Snapshot['players'];send:(a:unknown)=>void;upload:(f:File,t:Token)=>void;uploadAsset:(f:File)=>Promise<string>}){
  const patch=(value:Partial<Token>)=>send({type:'updateToken',tokenId:token.id,patch:value});
  const [formName,setFormName]=useState(''),[formImage,setFormImage]=useState<File|null>(null),[formColor,setFormColor]=useState(token.color),[formError,setFormError]=useState('');
  async function addForm(){if(!formName.trim())return;try{const image=formImage?await uploadAsset(formImage):null;send({type:'addTokenForm',tokenId:token.id,name:formName.trim(),image,color:formColor});setFormName('');setFormImage(null);setFormError('');}catch(cause){setFormError(String(cause));}}
  async function replaceFormImage(form:NonNullable<Token['forms']>[number],file:File){try{const image=await uploadAsset(file);send({type:'updateTokenForm',tokenId:token.id,formId:form.id,name:form.name,image,color:form.color});setFormError('');}catch(cause){setFormError(String(cause));}}
  return <section className="editor"><h3>{token.name}</h3><label>Nome<input defaultValue={token.name} onBlur={e=>{if(e.target.value.trim()&&e.target.value!==token.name)patch({name:e.target.value});}}/></label><div className="two"><label>HP<input type="number" defaultValue={token.hp} onBlur={e=>patch({hp:Number(e.target.value)})}/></label><label>HP máx.<input type="number" defaultValue={token.maxHp} onBlur={e=>patch({maxHp:Number(e.target.value)})}/></label></div><div className="two"><label>Mana<input type="number" defaultValue={token.mana} onBlur={e=>patch({mana:Number(e.target.value)})}/></label><label>Tamanho<input type="number" min="1" max="4" defaultValue={token.size} onBlur={e=>patch({size:Number(e.target.value)})}/></label></div><label>Status<input defaultValue={token.status} onBlur={e=>patch({status:e.target.value})}/></label><label>Dono<select value={token.ownerId||''} onChange={e=>patch({ownerId:e.target.value||null})}><option value="">Mestre</option>{players.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Habilidades (uma por linha)<textarea key={abilities.join('|')} defaultValue={abilities.join('\n')} onBlur={e=>send({type:'setAbilities',tokenId:token.id,abilities:e.target.value.split('\n').map(x=>x.trim()).filter(Boolean)})}/></label><label>Cor<input type="color" value={token.color} onChange={e=>patch({color:e.target.value})}/></label><label className="file-button">Imagem do token<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0];if(f)upload(f,token);}}/></label><div className="two"><button onClick={()=>patch({hidden:!token.hidden})}>{token.hidden?'Revelar':'Esconder'}</button><button onClick={()=>send({type:'duplicateToken',tokenId:token.id})}>Duplicar</button></div><ConditionEditor token={token} send={send}/><section className="token-forms-editor"><h4>Formas visuais</h4><small>A forma principal usa o visual do token. Formas extras mudam apenas a aparência.</small>{(token.forms??[]).map(form=><div className="token-form-row" key={form.id}><strong>{form.name}{token.activeFormId===form.id?' · ativa':''}</strong><div><button onClick={()=>send({type:'switchTokenForm',tokenId:token.id,formId:form.id})}>Usar</button><button onClick={()=>{const name=prompt('Nome da forma',form.name)?.trim();if(name)send({type:'updateTokenForm',tokenId:token.id,formId:form.id,name,image:form.image,color:form.color});}}>Nome</button><label className="file-button">Imagem<input type="file" accept="image/png,image/jpeg,image/webp" onChange={event=>{const file=event.target.files?.[0];if(file)void replaceFormImage(form,file);event.target.value='';}}/></label><button onClick={()=>send({type:'updateTokenForm',tokenId:token.id,formId:form.id,name:form.name,image:null,color:form.color})}>Genérico</button><input aria-label={`Cor de ${form.name}`} type="color" value={form.color} onChange={event=>send({type:'updateTokenForm',tokenId:token.id,formId:form.id,name:form.name,image:form.image,color:event.target.value})}/><button onClick={()=>send({type:'removeTokenForm',tokenId:token.id,formId:form.id})}>Remover</button></div></div>)}<label>Nova forma<input value={formName} maxLength={60} onChange={event=>setFormName(event.target.value)} placeholder="Ex.: Forma Bestial"/></label><label>Imagem opcional<input type="file" accept="image/png,image/jpeg,image/webp" onChange={event=>setFormImage(event.target.files?.[0]??null)}/></label><label>Cor<input type="color" value={formColor} onChange={event=>setFormColor(event.target.value)}/></label><button disabled={!formName.trim()} onClick={()=>void addForm()}>+ Adicionar forma</button>{formError&&<small role="alert">{formError}</small>}</section><button className="danger" onClick={()=>send({type:'deleteToken',tokenId:token.id})}>Remover token</button></section>;
}
const displayRoute=location.pathname.match(/^\/display\/(\d{4})\/?$/);
const scaleRoute=import.meta.env.DEV&&location.pathname==='/__dev/scale';
const ScalePreview=import.meta.env.DEV?React.lazy(()=>import('./ScalePreview').then(module=>({default:module.ScalePreview}))):null;
createRoot(document.getElementById('root')!).render(displayRoute?<DisplayApp roomCode={displayRoute[1]}/>:scaleRoute&&ScalePreview?<React.Suspense fallback={<p>Preparando dados de teste…</p>}><ScalePreview/></React.Suspense>:<App/>);


