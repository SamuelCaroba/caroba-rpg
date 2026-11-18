// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { Snapshot } from '@caroba/shared';
import { ScenePanel } from './ScenePanel';

const roomId=crypto.randomUUID(),first=crypto.randomUUID(),second=crypto.randomUUID(),ana=crypto.randomUUID(),beto=crypto.randomUUID();
const snapshot:Snapshot={room:{id:roomId,campaignId:crypto.randomUUID(),code:'1234',name:'Mesa',revision:0,mode:'free',active:true},scene:{id:first,roomId,name:'Cidade',position:0,size:'infinite'},scenes:[{id:first,roomId,name:'Cidade',position:0,size:'infinite'},{id:second,roomId,name:'Floresta',position:1,size:'medium'}],me:{role:'master',playerId:null,name:'GM'},players:[{id:ana,roomId,name:'Ana',sceneId:first},{id:beto,roomId,name:'Beto',sceneId:first}],characters:[],tokens:[],walls:[],terrain:[],effects:[],fog:[],texts:[],map:{image:null,imageX:0,imageY:0,imageScale:1},sessionRolls:[],sheets:[]};

afterEach(()=>{document.body.innerHTML='';});
it('abre outra cena para preparar sem enviar jogadores e permite enviar apenas os escolhidos',async()=>{
  (globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  const host=document.createElement('div');document.body.append(host);const root=createRoot(host),send=vi.fn(),close=vi.fn();
  await act(async()=>root.render(<ScenePanel snapshot={snapshot} send={send} onMapFile={()=>{}} onClose={close}/>));
  const forest=Array.from(host.querySelectorAll('.scene-open')).find(button=>button.textContent?.includes('Floresta')) as HTMLButtonElement;
  await act(async()=>forest.click());
  expect(send).toHaveBeenCalledWith({type:'openScene',sceneId:second});
  expect(send).not.toHaveBeenCalledWith(expect.objectContaining({type:'sendPlayersToScene'}));
  send.mockClear();
  await act(async()=>{(Array.from(host.querySelectorAll('.scene-row')).find(row=>row.textContent?.includes('Floresta'))!.querySelector('button:not(.scene-open)') as HTMLButtonElement).click();});
  const checkboxes=host.querySelectorAll<HTMLInputElement>('.scene-recipients input');
  await act(async()=>checkboxes[0].click());
  const selected=Array.from(host.querySelectorAll('button')).find(button=>button.textContent==='Enviar selecionados') as HTMLButtonElement;
  await act(async()=>selected.click());
  expect(send).toHaveBeenCalledWith({type:'sendPlayersToScene',sceneId:second,playerIds:[ana]});
  expect(send).not.toHaveBeenCalledWith(expect.objectContaining({playerIds:'all'}));
  await act(async()=>root.unmount());
});

it('separa lista, configurações e criação com preset escolhido explicitamente',async()=>{
  (globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  const oldFetch=globalThis.fetch;
  globalThis.fetch=vi.fn(async()=>({json:async()=>({presets:[{name:'01_floresta_acampamento.png',label:'Floresta',url:'/presets/maps/01_floresta_acampamento.png',available:true}]})})) as unknown as typeof fetch;
  const host=document.createElement('div');document.body.append(host);const root=createRoot(host),send=vi.fn();
  await act(async()=>root.render(<ScenePanel snapshot={snapshot} send={send} onMapFile={()=>{}} onClose={()=>{}}/>));
  expect(host.textContent).toContain('Configurações da cena atual');
  expect(host.querySelector('.scene-editor')).toBeNull();
  await act(async()=>{(Array.from(host.querySelectorAll('button')).find(button=>button.textContent==='+ Nova cena') as HTMLButtonElement).click();});
  const input=host.querySelector<HTMLInputElement>('.scene-editor input')!;
  await act(async()=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!;setter.call(input,'Bosque');input.dispatchEvent(new Event('input',{bubbles:true}));});
  const create=Array.from(host.querySelectorAll('button')).find(button=>button.textContent==='Criar')!;
  await act(async()=>create.dispatchEvent(new MouseEvent('click',{bubbles:true})));
  expect(send).toHaveBeenCalledWith({type:'createScene',name:'Bosque',size:'medium',customWidth:24,customHeight:18,backgroundColor:'#14212b'});
  send.mockClear();
  const preset=Array.from(host.querySelectorAll<HTMLButtonElement>('.scene-presets>button')).find(button=>button.textContent?.includes('Floresta'))!;
  await act(async()=>preset.click());expect(send).not.toHaveBeenCalled();
  await act(async()=>create.dispatchEvent(new MouseEvent('click',{bubbles:true})));
  expect(send).toHaveBeenCalledWith(expect.objectContaining({type:'createScene',name:'Bosque',preset:'01_floresta_acampamento.png'}));
  await act(async()=>{(Array.from(host.querySelectorAll('button')).find(button=>button.textContent==='Excluir rascunho') as HTMLButtonElement).click();});
  expect(host.textContent).toContain('Configurações da cena atual');
  await act(async()=>{(Array.from(host.querySelectorAll('button')).find(button=>button.textContent==='Configurações da cena atual') as HTMLButtonElement).click();});
  expect(host.textContent).toContain('Salvar configurações');
  expect(host.textContent).toContain('Excluir cena atual');
  await act(async()=>root.unmount());globalThis.fetch=oldFetch;
});
