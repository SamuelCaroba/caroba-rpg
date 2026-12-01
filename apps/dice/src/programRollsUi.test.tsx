// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { webcrypto } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initialDiceState, type DiceState } from '@caroba/dice-core';

const {roots,store}=vi.hoisted(()=>({
  roots:[] as ReturnType<typeof createRoot>[],
  store:{state:null as DiceState|null}
}));
vi.mock('react-dom/client',async importOriginal=>{
  const client=await importOriginal<typeof import('react-dom/client')>();
  return {...client,createRoot(...args:Parameters<typeof createRoot>){
    const root=client.createRoot(...args);
    roots.push(root);
    return root;
  }};
});
vi.mock('./storage',()=>({IndexedDbDiceRepository:class{
  async load(){return store.state?structuredClone(store.state):null;}
  async update(apply:(current:DiceState|null)=>DiceState){
    store.state=structuredClone(apply(store.state));
    return structuredClone(store.state);
  }
  async loadImage(){return null;}
  async saveImage(){}
  async deleteImage(){}
}}));

describe('resultados programados na interface',()=>{
  afterEach(async()=>{
    await act(async()=>{for(const root of roots.splice(0))root.unmount();});
    document.body.innerHTML='';vi.unstubAllGlobals();vi.resetModules();vi.clearAllMocks();
  });
  async function boot(){
    (globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
    vi.stubGlobal('crypto',webcrypto);
    store.state=initialDiceState();
    const host=document.createElement('div');host.id='root';document.body.append(host);
    await act(async()=>{await import('./main');});
    await act(async()=>{await new Promise(resolve=>setTimeout(resolve,80));});
    return host;
  }
  const button=async(host:HTMLElement,label:string,contains=false)=>{
    const found=[...host.querySelectorAll('button')].find(item=>contains?(item.textContent||'').includes(label):(item.textContent||'').trim()===label) as HTMLButtonElement|undefined;
    expect(found).toBeTruthy();
    await act(async()=>{found!.click();});
  };
  const type=async(input:HTMLInputElement,value:string)=>{
    await act(async()=>{
      const descriptor=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input),'value')!;
      descriptor.set!.call(input,value);
      input.dispatchEvent(new Event('input',{bubbles:true}));
    });
  };
  const roll=async(card:HTMLElement)=>{
    await act(async()=>{card.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));});
  };
  const closeResult=async(host:HTMLElement)=>{
    await act(async()=>{host.querySelector('.result-overlay')!.dispatchEvent(new Event('pointerdown',{bubbles:true}));});
  };
  const card=(host:HTMLElement,sides:number)=>host.querySelector(`[role="button"][aria-label^="d${sides}, dado de ${sides} lados"]`) as HTMLDivElement;

  it('programa 1, 1, 2 num d6 e entrega a sequência ao rolar',async()=>{
    const host=await boot();
    await act(async()=>{host.querySelector<HTMLButtonElement>('[aria-label="Abrir menu"]')!.click();});
    await button(host,'Programar resultados');
    const pick=[...host.querySelectorAll('.preset-list button')].find(item=>(item.textContent||'').includes('d6')) as HTMLButtonElement;
    expect(pick).toBeTruthy();
    await act(async()=>{pick.click();});
    expect(host.querySelector('[role="dialog"]')?.textContent).toContain('Resultados na ordem');
    await type(host.querySelector<HTMLInputElement>('input[placeholder="1, 1, 2"]')!,'1, 1, 2');
    await button(host,'Salvar programação');
    expect(card(host,6).querySelector('.die-programmed')?.textContent).toBe('1, 1, 2');

    await roll(card(host,6));
    expect(host.querySelector('[role="dialog"]')?.textContent).toContain('1d6');
    expect(host.querySelector('.result-total')?.textContent).toBe('1');
    await closeResult(host);
    expect(card(host,6).querySelector('.die-programmed')?.textContent).toBe('1, 2');

    await roll(card(host,6));
    expect(host.querySelector('.result-total')?.textContent).toBe('1');
    await closeResult(host);
    expect(card(host,6).querySelector('.die-programmed')?.textContent).toBe('2');

    await roll(card(host,6));
    expect(host.querySelector('.result-total')?.textContent).toBe('2');
    await closeResult(host);
    expect(card(host,6).querySelector('.die-programmed')).toBeNull();
    expect(store.state?.history).toHaveLength(3);
    expect(store.state?.history.map(entry=>entry.rolls[0])).toEqual([2,1,1]);
  });

  it('recusa resultado fora do dado e permite limpar a fila',async()=>{
    const host=await boot();
    const openOptions=async()=>{
      await act(async()=>{card(host,4).dispatchEvent(new KeyboardEvent('keydown',{key:'ContextMenu',bubbles:true}));});
    };
    await openOptions();
    await button(host,'Programar resultados');
    await type(host.querySelector<HTMLInputElement>('input[placeholder="1, 1, 2"]')!,'5');
    await button(host,'Salvar programação');
    expect(host.querySelector('.dice-dialog-error')?.textContent).toContain('1 a 4');
    await type(host.querySelector<HTMLInputElement>('input[placeholder="1, 1, 2"]')!,'4, 3');
    await button(host,'Salvar programação');
    expect(card(host,4).querySelector('.die-programmed')?.textContent).toBe('4, 3');
    await openOptions();
    await button(host,'Programar resultados',true);
    await button(host,'Limpar fila');
    expect(card(host,4).querySelector('.die-programmed')).toBeNull();
  });
});
