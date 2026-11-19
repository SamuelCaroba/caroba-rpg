// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach,expect,it,vi } from 'vitest';
import type { Snapshot } from '@caroba/shared';
import { Grid } from './Grid';

const snapshot:Snapshot={room:{id:'r',campaignId:'c',code:'1234',name:'Mesa',revision:0,mode:'free',active:true},scene:{id:'s',roomId:'r',name:'Cena inicial',position:0,size:'infinite'},me:{role:'master',playerId:null,name:'GM'},players:[],characters:[],tokens:[],walls:[],terrain:[],effects:[],fog:[],texts:[],map:{image:null,imageX:0,imageY:0,imageScale:1},sessionRolls:[],sheets:[]};
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();document.body.innerHTML='';});

async function interactiveGrid(overrides:Partial<React.ComponentProps<typeof Grid>>={},frames?:FrameRequestCallback[]){
  (globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  vi.stubGlobal('ResizeObserver',class{observe(){} disconnect(){}});
  vi.stubGlobal('requestAnimationFrame',(fn:FrameRequestCallback)=>{frames?.push(fn);return 1;});
  vi.stubGlobal('cancelAnimationFrame',()=>{});
  HTMLCanvasElement.prototype.setPointerCapture=vi.fn();
  const host=document.createElement('div');document.body.append(host);
  const root=createRoot(host),send=vi.fn();
  await act(async()=>root.render(<Grid snap={snapshot} selected={null} onSelect={()=>{}} send={send} tool="pan" color="#333333" fog="hidden" onText={()=>{}} onMapMove={()=>{}} ping={null} active {...overrides}/>));
  const canvas=host.querySelector('canvas')!;
  const pointer=(type:string,id:number,x:number,y=32)=>{
    const event=new MouseEvent(type,{bubbles:true,clientX:x,clientY:y});
    Object.defineProperty(event,'pointerId',{value:id});canvas.dispatchEvent(event);
  };
  return {host,root,send,canvas,pointer};
}

it.each(['wall','eraseWall','terrain','text','area','map'] as const)('pinça cancela %s até todos os dedos saírem',async tool=>{
  const onText=vi.fn(),onMapMove=vi.fn();
  const {root,send,pointer}=await interactiveGrid({tool,onText,onMapMove});
  await act(async()=>{
    pointer('pointerdown',1,32);pointer('pointermove',1,64);
    pointer('pointerdown',2,128);pointer('pointermove',2,192);
    pointer('pointerup',2,192);pointer('pointermove',1,80);pointer('pointerup',1,80);
    pointer('pointerup',2,192);
  });
  expect(send).not.toHaveBeenCalled();expect(onText).not.toHaveBeenCalled();expect(onMapMove).not.toHaveBeenCalled();
  await act(async()=>root.unmount());
});

it('pincel preenche o caminho rápido e envia 501 casas únicas em lotes válidos',async()=>{
  vi.useFakeTimers();
  const {root,send,pointer}=await interactiveGrid({tool:'terrain'});
  await act(async()=>{pointer('pointerdown',1,32);pointer('pointermove',1,288);pointer('pointerup',1,32032);});
  expect(send).toHaveBeenCalledTimes(1);
  await act(async()=>{vi.runAllTimers();});
  const actions=send.mock.calls.map(call=>call[0]);
  expect(actions.map(action=>action.cells.length)).toEqual([250,250,1]);
  const cells=actions.flatMap(action=>action.cells);
  expect(cells).toEqual(Array.from({length:501},(_,x)=>({x,y:0})));
  await act(async()=>root.unmount());
});

it('cancelar o pincel descarta o traço inteiro',async()=>{
  const {root,send,pointer}=await interactiveGrid({tool:'terrain'});
  await act(async()=>{pointer('pointerdown',1,32);pointer('pointermove',1,288);pointer('pointercancel',1,288);pointer('pointerup',1,288);});
  expect(send).not.toHaveBeenCalled();
  await act(async()=>root.unmount());
});

it('falha de download oferece nova tentativa e só termina ao decodificar a imagem',async()=>{
  const images:Array<{onload:(()=>void)|null;onerror:(()=>void)|null;src:string}>=[];
  vi.stubGlobal('Image',class{onload=null;onerror=null;src='';constructor(){images.push(this);}});
  const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL;
  URL.createObjectURL=vi.fn(()=>'blob:mapa');URL.revokeObjectURL=vi.fn();
  const load=vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValue(new Blob(['mapa']));
  const {host,root}=await interactiveGrid({snap:{...snapshot,map:{...snapshot.map,image:'/presets/maps/test.png'}},loadMapImage:load});
  expect(host.textContent).toContain('Não foi possível carregar');
  await act(async()=>{host.querySelector<HTMLButtonElement>('.grid-map-status button')!.click();});
  expect(load).toHaveBeenCalledTimes(2);expect(host.textContent).toContain('Carregando mapa');
  await act(async()=>{images.at(-1)!.onload?.();});
  expect(host.querySelector('.grid-map-status')).toBeNull();
  await act(async()=>root.unmount());
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mapa');
  URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;
});

it('zoom distante desenha um número limitado de linhas e permite enquadrar de volta',async()=>{
  const frames:FrameRequestCallback[]=[];
  const lineTo=vi.fn();
  const getContext=vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(new Proxy({lineTo},{get:(target,key)=>key==='lineTo'?target.lineTo:()=>{}}) as unknown as CanvasRenderingContext2D);
  const rect=vi.spyOn(HTMLCanvasElement.prototype,'getBoundingClientRect').mockReturnValue({left:0,top:0,width:390,height:640} as DOMRect);
  const onViewportCenter=vi.fn();
  const {host,root,canvas}=await interactiveGrid({onViewportCenter},frames);
  vi.stubGlobal('devicePixelRatio',1);
  frames.shift()!(0);lineTo.mockClear();
  await act(async()=>{canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:100000,bubbles:true,cancelable:true}));});
  frames.shift()!(0);
  expect(lineTo.mock.calls.length).toBeGreaterThan(0);
  expect(lineTo.mock.calls.length).toBeLessThan(100);
  await act(async()=>{host.querySelector<HTMLButtonElement>('.grid-camera')!.click();});
  frames.shift()!(0);
  expect(onViewportCenter).toHaveBeenLastCalledWith({x:5,y:5});
  expect(host.textContent).toContain('Enquadrar cena');
  await act(async()=>root.unmount());getContext.mockRestore();rect.mockRestore();
});

it('Meu token centraliza o personagem do jogador sem enviar movimento',async()=>{
  const frames:FrameRequestCallback[]=[],onViewportCenter=vi.fn();
  const getContext=vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(new Proxy({},{get:()=>()=>{}}) as CanvasRenderingContext2D);
  const rect=vi.spyOn(HTMLCanvasElement.prototype,'getBoundingClientRect').mockReturnValue({left:0,top:0,width:390,height:640} as DOMRect);
  vi.stubGlobal('devicePixelRatio',1);
  const token={id:'own',roomId:'r',name:'Samuel',image:null,color:'#555555',size:1,hp:10,maxHp:10,mana:0,status:'',ownerId:'p',x:100,y:200,hidden:false,version:0};
  const {host,root,send}=await interactiveGrid({snap:{...snapshot,me:{role:'player',playerId:'p',name:'Samuel'},tokens:[token]},onViewportCenter},frames);
  frames.shift()!(0);
  await act(async()=>{host.querySelector<HTMLButtonElement>('.grid-camera')!.click();});
  frames.shift()!(0);
  expect(host.textContent).toContain('Meu token');
  expect(onViewportCenter).toHaveBeenLastCalledWith({x:100.5,y:200.5});
  expect(send).not.toHaveBeenCalled();
  await act(async()=>root.unmount());getContext.mockRestore();rect.mockRestore();
});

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
