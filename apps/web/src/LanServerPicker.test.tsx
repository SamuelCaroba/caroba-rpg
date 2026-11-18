// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
const {discover}=vi.hoisted(()=>({discover:vi.fn()}));
vi.mock('./serverDiscovery',()=>({discoverServers:discover}));
vi.mock('./serverAddress',()=>({nativeApp:true}));
import { LanServerPicker } from './LanServerPicker';
let root:Root;
afterEach(async()=>{if(root)await act(async()=>root.unmount());vi.clearAllMocks();});
async function mount(){
  (globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  document.body.innerHTML='<div id="test"></div>';root=createRoot(document.querySelector('#test')!);
  const connect=vi.fn();await act(async()=>root.render(<LanServerPicker value="" onChange={()=>{}} onConnect={connect} busy={false} message="" connected={false}/>));return connect;
}
it('só busca por ação explícita e permite escolher um PC com um toque',async()=>{
  discover.mockResolvedValue([{id:'pc1',name:'PC da mesa',origin:'http://192.168.1.7:4174'}]);
  const connect=await mount();expect(discover).not.toHaveBeenCalled();
  await act(async()=>{(Array.from(document.querySelectorAll('button')).find(button=>button.textContent==='Buscar servidores')!).click();});
  expect(document.querySelector('.lan-server-result')?.textContent).toContain('PC da mesa');
  await act(async()=>{(document.querySelector('.lan-server-result') as HTMLButtonElement).click();});
  expect(connect).toHaveBeenCalledWith('http://192.168.1.7:4174');
});
it('lista vazia orienta a abrir o PC e mantém endereço manual',async()=>{
  discover.mockResolvedValue([]);await mount();
  await act(async()=>{(Array.from(document.querySelectorAll('button')).find(button=>button.textContent==='Buscar servidores')!).click();});
  expect(document.body.textContent).toContain('mesma rede Wi-Fi');
  expect(document.querySelector('details summary')?.textContent).toBe('Usar endereço manual');
});
