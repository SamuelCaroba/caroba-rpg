// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach,expect,it,vi } from 'vitest';
import type { Snapshot } from '@caroba/shared';
import { Grid } from './Grid';

const snapshot:Snapshot={room:{id:'r',campaignId:'c',code:'1234',name:'Mesa',revision:0,mode:'free',active:true},scene:{id:'s',roomId:'r',name:'Cena inicial',position:0,size:'infinite'},me:{role:'master',playerId:null,name:'GM'},players:[],characters:[],tokens:[],walls:[],terrain:[],effects:[],fog:[],texts:[],map:{image:null,imageX:0,imageY:0,imageScale:1},sessionRolls:[],sheets:[]};
afterEach(()=>{vi.unstubAllGlobals();document.body.innerHTML='';});

it('desenho de área só envia a ação ao soltar o ponteiro; cancelamento descarta preview',async()=>{
  (globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  vi.stubGlobal('ResizeObserver',class{observe(){} disconnect(){}});
  vi.stubGlobal('requestAnimationFrame',()=>1);
  vi.stubGlobal('cancelAnimationFrame',()=>{});
  HTMLCanvasElement.prototype.setPointerCapture=vi.fn();
  const host=document.createElement('div');document.body.append(host);const root=createRoot(host),send=vi.fn();
  await act(async()=>root.render(<Grid snap={snapshot} selected={null} onSelect={()=>{}} send={send} tool="area" color="#333333" fog="hidden" areaEffect="fire" areaShape="circle" onText={()=>{}} onMapMove={()=>{}} ping={null} active/>));
  const canvas=host.querySelector('canvas')!;
  const pointer=(type:string,x:number,y:number)=>{const event=new MouseEvent(type,{bubbles:true,clientX:x,clientY:y});Object.defineProperty(event,'pointerId',{value:1});canvas.dispatchEvent(event);};
  await act(async()=>{pointer('pointerdown',64,64);pointer('pointermove',192,64);});
  expect(send).not.toHaveBeenCalled();
  await act(async()=>pointer('pointercancel',192,64));
  expect(send).not.toHaveBeenCalled();
  await act(async()=>{pointer('pointerdown',64,64);pointer('pointermove',192,64);pointer('pointerup',192,64);});
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0]).toMatchObject({type:'addGridArea',effect:'fire',geometry:{shape:'circle',x:1,y:1,radius:2}});
  await act(async()=>root.unmount());
});

it('jogador não inicia seleção múltipla mesmo se receber a ferramenta Selecionar',async()=>{
  (globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  vi.stubGlobal('ResizeObserver',class{observe(){} disconnect(){}});
  vi.stubGlobal('requestAnimationFrame',()=>1);
  HTMLCanvasElement.prototype.setPointerCapture=vi.fn();
  const host=document.createElement('div');document.body.append(host);const root=createRoot(host),send=vi.fn(),onSelectMany=vi.fn();
  const playerSnapshot:Snapshot={...snapshot,me:{role:'player',playerId:'p',name:'Jogador'}};
  await act(async()=>root.render(<Grid snap={playerSnapshot} selected={null} onSelect={()=>{}} onSelectMany={onSelectMany} send={send} tool="select" color="#333333" fog="hidden" onText={()=>{}} onMapMove={()=>{}} ping={null} active/>));
  const canvas=host.querySelector('canvas')!;
  const pointer=(type:string,x:number,y:number)=>{const event=new MouseEvent(type,{bubbles:true,clientX:x,clientY:y});Object.defineProperty(event,'pointerId',{value:1});canvas.dispatchEvent(event);};
  await act(async()=>{pointer('pointerdown',64,64);pointer('pointermove',192,192);pointer('pointerup',192,192);});
  expect(onSelectMany).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
  await act(async()=>root.unmount());
});

it('toque no próprio token abre ação contextual; arrasto não abre o menu',async()=>{
  (globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  vi.stubGlobal('ResizeObserver',class{observe(){} disconnect(){}});
  vi.stubGlobal('requestAnimationFrame',()=>1);
  HTMLCanvasElement.prototype.setPointerCapture=vi.fn();
  const host=document.createElement('div');document.body.append(host);const root=createRoot(host),send=vi.fn(),onTokenTap=vi.fn();
  const ownToken={id:'own',roomId:'r',name:'Samuel',image:null,color:'#555555',size:1,hp:10,maxHp:10,mana:0,status:'',ownerId:'p',x:1,y:1,hidden:false,version:0};
  const playerSnapshot:Snapshot={...snapshot,me:{role:'player',playerId:'p',name:'Samuel'},tokens:[ownToken]};
  await act(async()=>root.render(<Grid snap={playerSnapshot} selected="own" onSelect={()=>{}} onTokenTap={onTokenTap} send={send} tool="pan" color="#333333" fog="hidden" onText={()=>{}} onMapMove={()=>{}} ping={null} active/>));
  const canvas=host.querySelector('canvas')!;
  const pointer=(type:string,x:number,y:number)=>{const event=new MouseEvent(type,{bubbles:true,clientX:x,clientY:y});Object.defineProperty(event,'pointerId',{value:1});canvas.dispatchEvent(event);};
  await act(async()=>{pointer('pointerdown',96,96);pointer('pointerup',96,96);});
  expect(onTokenTap).toHaveBeenCalledWith('own',{x:96,y:128});
  await act(async()=>{pointer('pointerdown',96,96);pointer('pointermove',150,150);pointer('pointerup',150,150);});
  expect(onTokenTap).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith(expect.objectContaining({type:'moveToken',tokenId:'own'}));
  await act(async()=>root.unmount());
});

it('Canvas em idle não mantém um loop RAF e desconecta observador ao desmontar',async()=>{
  (globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  const disconnect=vi.fn(),frames=new Map<number,FrameRequestCallback>();let serial=0;
  vi.stubGlobal('ResizeObserver',class{observe(){} disconnect=disconnect;});
  const request=vi.fn((fn:FrameRequestCallback)=>{frames.set(++serial,fn);return serial;});
  vi.stubGlobal('requestAnimationFrame',request);vi.stubGlobal('cancelAnimationFrame',(id:number)=>frames.delete(id));
  vi.stubGlobal('devicePixelRatio',1);
  const context=new Proxy({},{get:()=>()=>{}});
  const getContext=vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(context as CanvasRenderingContext2D);
  const rect=vi.spyOn(HTMLCanvasElement.prototype,'getBoundingClientRect').mockReturnValue({left:0,top:0,width:320,height:600} as DOMRect);
  const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
  const props={snap:snapshot,selected:null,onSelect:()=>{},send:()=>{},tool:'pan' as const,color:'#333333',fog:'hidden' as const,onText:()=>{},onMapMove:()=>{},ping:null,active:true};
  await act(async()=>root.render(<Grid {...props}/>));
  for(const [id,fn] of [...frames]){frames.delete(id);fn(0);}
  expect(request).toHaveBeenCalledTimes(1);expect(frames.size).toBe(0);
  await act(async()=>root.render(<Grid {...props} active={false}/>));
  expect(frames.size).toBe(0);
  await act(async()=>root.unmount());expect(disconnect).toHaveBeenCalledOnce();
  getContext.mockRestore();rect.mockRestore();
});
