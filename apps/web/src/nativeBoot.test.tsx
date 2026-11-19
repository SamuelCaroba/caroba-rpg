// @vitest-environment jsdom
import { act } from 'react';
import { expect, it, vi } from 'vitest';

vi.mock('@capacitor/core',()=>({Capacitor:{isNativePlatform:()=>true}}));
vi.mock('@capacitor/app',()=>({App:{addListener:async()=>({remove:async()=>{}}),exitApp:async()=>{}}}));
vi.mock('./Grid',()=>({Grid:()=>null}));

it('abre Dados localmente sem servidor e mantém uma única navegação ao trocar de área',async()=>{
  (globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  history.replaceState(null,'','/');
  localStorage.clear();
  localStorage.setItem('caroba-last-room','2895');
  const request=vi.fn(async(_url:string,_options?:RequestInit):Promise<Response>=>{throw Error('Servidor indisponível');});
  vi.stubGlobal('fetch',request);
  document.body.innerHTML='<div id="root"></div>';
  await act(async()=>{await import('./main');});
  const diceFrame=document.querySelector('iframe.dice-embedded') as HTMLIFrameElement;
  expect(diceFrame?.getAttribute('src')).toBe('/dice/index.html');
  expect(diceFrame.classList.contains('active')).toBe(true);
  expect(document.querySelector('.join')).toBeNull();
  const nav=document.querySelector('nav.global-bottom-nav') as HTMLElement;
  expect(document.querySelectorAll('nav.global-bottom-nav')).toHaveLength(1);
  const buttons=Array.from(nav.querySelectorAll('button'));
  for(const label of ['Dados','Histórico','Arsenal','RPG','Dados','Dados','Histórico','Dados']){
    await act(async()=>{buttons.find(button=>button.textContent?.includes(label))?.click();});
    expect(document.querySelectorAll('nav.global-bottom-nav')).toHaveLength(1);
    expect(document.querySelector('iframe.dice-embedded')).toBe(diceFrame);
  }
  await act(async()=>{buttons.find(button=>button.textContent?.includes('RPG'))?.click();});
  expect(document.querySelector('nav.module-menu')).toBeTruthy();
  expect(document.querySelectorAll('nav.global-bottom-nav')).toHaveLength(1);
  expect(request).not.toHaveBeenCalled();
  await act(async()=>{(Array.from(document.querySelectorAll('nav.module-menu button')).find(button=>button.textContent==='GM') as HTMLButtonElement).click();});
  expect(document.querySelector('.gm-mobile-pair')).toBeTruthy();
  const fill=async(input:HTMLInputElement,value:string)=>{await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));});};
  await fill(document.querySelector('.gm-mobile-pair input') as HTMLInputElement,'192.168.1.100:4174');
  const button=(label:string)=>Array.from(document.querySelectorAll('.gm-mobile-pair button')).find(item=>item.textContent===label) as HTMLButtonElement;
  await act(async()=>{button('Salvar servidor').click();});
  expect(document.querySelector('.gm-mobile-pair')?.textContent).toContain('Servidor do PC indisponível.');
  request.mockImplementation(async(url:string)=>{
    const path=String(url);
    if(path.endsWith('/api/info'))return {ok:true,json:async()=>({app:'caroba-rpg',ips:['192.168.1.100']})} as Response;
    if(path.endsWith('/api/gm-pair'))return {ok:true,json:async()=>({masterKey:'chave-pareada'})} as Response;
    if(path.endsWith('/api/campaigns'))return {ok:true,json:async()=>({campaigns:[{id:'campanha',name:'RPG A Ilha',createdAt:1}],rooms:[]})} as Response;
    throw Error(`Chamada inesperada: ${path}`);
  });
  await act(async()=>{button('Salvar servidor').click();});
  await fill(document.querySelector('.gm-mobile-pair input[maxlength="8"]') as HTMLInputElement,'ABCD1234');
  await act(async()=>{button('Acessar campanhas').click();});
  expect(document.querySelector('.gm-area')?.textContent).toContain('RPG A Ilha');
  expect(document.querySelector('.gm-area')?.textContent).toContain('Criar sala nesta campanha');
  expect(document.querySelectorAll('nav.global-bottom-nav')).toHaveLength(1);
  vi.unstubAllGlobals();
});
