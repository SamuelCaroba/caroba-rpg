// @vitest-environment jsdom
import { act } from 'react';
import { indexedDB as fakeIndexedDB } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import type { Snapshot } from '@caroba/shared';

vi.mock('./Grid',()=>({Grid:()=>null}));

describe('navegação com sala conectada',()=>{
  it('barra global troca Dice, Ficha, Referência, Grid e GM sem remontar a sessão',async()=>{
    (globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
    history.replaceState(null,'','/sala/1234');
    localStorage.setItem('caroba-session-1234','sessao-teste');
    const sockets:MockSocket[]=[];
    class MockSocket {
      static OPEN=1;
      readyState=1;
      onopen:(()=>void)|null=null;
      onmessage:((event:MessageEvent)=>void)|null=null;
      onclose:(()=>void)|null=null;
      onerror:(()=>void)|null=null;
      close=vi.fn();
      send=vi.fn();
      constructor(_url:string){sockets.push(this);}
    }
    vi.stubGlobal('WebSocket',MockSocket);
    vi.stubGlobal('indexedDB',fakeIndexedDB);
    vi.stubGlobal('fetch',vi.fn(async(url:string)=>url==='/api/gm-session'?{ok:false}: {
      ok:true,json:async()=>url.startsWith('/api/references')?{files:[],quickSlots:[]}:{ips:['127.0.0.1']}
    }));
    document.body.innerHTML='<div id="root"></div>';
    await act(async()=>{await import('./main');});
    expect(sockets).toHaveLength(1);
    expect(document.querySelector('.invited-player [role="status"]')?.textContent).toBe('Conectando à sala…');
    expect(document.querySelector('.lan-server-picker')).toBeNull();
    const snapshot:Snapshot={
      room:{id:'r',campaignId:'c',code:'1234',name:'Mesa',revision:0,mode:'free',active:true},
      scene:{id:'s',roomId:'r',name:'Cena inicial',position:0,size:'infinite'},
      me:{role:'player',playerId:'p',name:'Jogador'},
      players:[],characters:[],tokens:[],walls:[],terrain:[],effects:[],fog:[],texts:[],
      map:{image:null,imageX:0,imageY:0,imageScale:1},sessionRolls:[],sheets:[]
    };
    await act(async()=>{sockets[0].onmessage?.(new MessageEvent('message',{data:JSON.stringify({type:'snapshot',data:snapshot})}));});
    const bar=()=>document.querySelector('.global-bottom-nav') as HTMLElement;
    expect([...bar().querySelectorAll('button')].map(button=>button.lastElementChild?.textContent)).toEqual(['Dados','Histórico','Arsenal','RPG']);
    const clickBar=async(label:string)=>{const button=[...bar().querySelectorAll('button')].find(node=>node.lastElementChild?.textContent===label) as HTMLButtonElement;expect(button).toBeTruthy();await act(async()=>{button.click();});};
    const clickModule=async(label:string)=>{await clickBar('RPG');const button=[...document.querySelectorAll('.module-menu button')].find(node=>node.textContent===label) as HTMLButtonElement;expect(button).toBeTruthy();await act(async()=>{button.click();});expect(bar()).toBeTruthy();expect(bar().querySelector('button.active')?.textContent).toBe('▦RPG');};
    await clickBar('Dados');
    const frame=document.querySelector('iframe.dice-embedded') as HTMLIFrameElement;
    expect(frame).toBeTruthy();
    await clickBar('Histórico');expect(bar().querySelector('button.active')?.textContent).toBe('▤Histórico');
    await clickBar('Arsenal');expect(bar().querySelector('button.active')?.textContent).toBe('✦Arsenal');
    await clickModule('Ficha');
    // First opening now loads this local module asynchronously.
    for(let attempt=0;attempt<100&&!document.querySelector('.sheet-app');attempt++)await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20));});
    const sheet=document.querySelector('.sheet-app');expect(sheet).toBeTruthy();
    await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20));});
    await clickModule('Referência');
    for(let attempt=0;attempt<100&&!document.querySelector('.reference-app');attempt++)await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20));});
    const reference=document.querySelector('.reference-app');expect(reference).toBeTruthy();
    await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20));});
    await clickModule('GM');await clickModule('Grid');
    await clickBar('Dados');await clickModule('Ficha');
    expect(document.querySelector('.sheet-app')).toBe(sheet);
    expect(document.querySelector('.reference-app')).toBe(reference);
    expect(document.querySelector('iframe.dice-embedded')).toBe(frame);
    expect(sockets).toHaveLength(1);
    expect(sockets[0].close).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
