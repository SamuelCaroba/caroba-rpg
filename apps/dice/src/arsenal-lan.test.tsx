// @vitest-environment jsdom
import React, { act } from 'react';
import { webcrypto } from 'node:crypto';
import { indexedDB as fakeIndexedDB } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import { IndexedDbDiceRepository } from './storage';

afterEach(()=>{document.body.innerHTML='';vi.unstubAllGlobals();vi.resetModules();});

it('cria e persiste item do Arsenal quando randomUUID não existe no acesso por IP local',async()=>{
  (globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  vi.stubGlobal('crypto',{getRandomValues:webcrypto.getRandomValues.bind(webcrypto)});
  vi.stubGlobal('indexedDB',fakeIndexedDB);
  const host=document.createElement('div');host.id='root';document.body.append(host);
  await act(async()=>{await import('./main');});
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,100));});
  const arsenal=[...host.querySelectorAll('nav.bottom-nav button')].find(button=>button.textContent?.includes('Arsenal')) as HTMLButtonElement;
  await act(async()=>{arsenal.click();});
  const add=[...host.querySelectorAll('button')].find(button=>button.textContent?.trim()==='+ Salvar rolagem') as HTMLButtonElement;
  await act(async()=>{add.click();});
  expect(host.textContent).toContain('Novo item do arsenal');
  expect(host.textContent).not.toContain('Arsenal indisponível');
  const name=host.querySelector('input[placeholder="Ex.: Ataque"]') as HTMLInputElement;
  await act(async()=>{const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!;setter.call(name,'Ataque LAN');name.dispatchEvent(new Event('input',{bubbles:true}));});
  const save=[...host.querySelectorAll('button')].find(button=>button.textContent?.trim()==='Salvar') as HTMLButtonElement;
  await act(async()=>{save.click();});
  expect(host.textContent).toContain('Ataque LAN');
  const stored=await new IndexedDbDiceRepository(fakeIndexedDB).load();
  expect(stored?.favorites.some(item=>item.name==='Ataque LAN'&&item.expression==='1d20')).toBe(true);
});
