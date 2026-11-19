// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

const origin='http://192.168.1.6:4174';
vi.mock('@capacitor/core',async original=>{
  const actual=await original<typeof import('@capacitor/core')>();
  return {...actual,Capacitor:{...actual.Capacitor,isNativePlatform:()=>true}};
});
vi.mock('@capacitor/app',()=>({App:{addListener:async()=>({remove:async()=>{}})}}));
vi.mock('./serverDiscovery',()=>({discoverServers:async()=>[{id:'pc',name:'Meu PC',origin}]}));
vi.mock('./Grid',()=>({Grid:()=>null}));

afterEach(()=>{vi.unstubAllGlobals();localStorage.clear();document.body.innerHTML='';});

it('no Android, conecta à única sala com um toque e pede somente o nome novo',async()=>{
  (globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  document.body.innerHTML='<div id="root"></div>';
  const socketSend=vi.fn();
  let socket: {onopen?:()=>void}|undefined;
  vi.stubGlobal('WebSocket',class {
    constructor(){socket=this;}
    onopen?:()=>void;
    send=socketSend;
    close(){}
  });
  const request=vi.fn(async(url:string,input?:RequestInit)=>{
    if(url===origin+'/api/info')return Response.json({app:'caroba-rpg'});
    if(url===origin+'/api/open-rooms')return Response.json({rooms:[{code:'1234',name:'Mesa da sexta'}]});
    if(url===origin+'/api/join'){
      expect(JSON.parse(String(input?.body))).toEqual({code:'1234',name:'Ana',priorToken:null});
      return Response.json({sessionToken:'sessao-teste',room:{code:'1234'}});
    }
    throw Error(url);
  });
  vi.stubGlobal('fetch',request);
  await act(async()=>{await import('./main');});
  async function click(text:string){
    const button=[...document.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent?.trim()===text);
    expect(button).toBeTruthy();
    await act(async()=>{button!.click();});
  }
  await click('▦RPG');
  await click('Grid');
  await click('Buscar servidores');
  await act(async()=>{document.querySelector<HTMLButtonElement>('.lan-server-result')!.click();});
  expect(document.querySelector('.quick-room-entry h2')?.textContent).toBe('Mesa da sexta');
  expect(document.querySelector('input[aria-label="Código de quatro dígitos"]')).toBeNull();
  expect(socket).toBeUndefined();
  const field=document.querySelector<HTMLInputElement>('.quick-room-entry input')!;
  await act(async()=>{
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(field,'Ana');
    field.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await click('Entrar');
  socket?.onopen?.();
  expect(socketSend).toHaveBeenCalledWith(JSON.stringify({type:'auth',code:'1234',sessionToken:'sessao-teste'}));
  expect(localStorage.getItem(`caroba-player-name:${origin}`)).toBe('Ana');
});
