// @vitest-environment jsdom
import React, { act } from 'react';
import { webcrypto } from 'node:crypto';
import { indexedDB as fakeIndexedDB } from 'fake-indexeddb';
import { DiceLibrary } from '@caroba/dice-core';
import { afterEach, expect, it, vi } from 'vitest';
import { IndexedDbDiceRepository } from './storage';

afterEach(()=>{document.body.innerHTML='';vi.unstubAllGlobals();vi.resetModules();});

it('salva o Arsenal por IP local sem randomUUID e exibe conflito de outra instância',async()=>{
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
  const repository=new IndexedDbDiceRepository(fakeIndexedDB);
  const other=await DiceLibrary.create(repository);
  const favorite=other.getState().favorites[0];
  expect(favorite).toMatchObject({name:'Ataque LAN',expression:'1d20'});

  const edit=host.querySelector<HTMLButtonElement>('[aria-label="Editar Ataque LAN"]')!;
  await act(async()=>{edit.click();});
  other.editFavorite(favorite.id,'Ataque atualizado','1d6');
  await other.flush();
  const staleName=host.querySelector<HTMLInputElement>('input[placeholder="Ex.: Ataque"]')!;
  await act(async()=>{
    const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!;
    setter.call(staleName,'Ataque antigo');
    staleName.dispatchEvent(new Event('input',{bubbles:true}));
  });
  const staleSave=[...host.querySelectorAll('button')].find(button=>button.textContent?.trim()==='Salvar')!;
  await act(async()=>{
    staleSave.click();
    await repository.load();
  });
  await vi.waitFor(()=>{
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('A versão salva foi mantida');
    expect(host.textContent).toContain('Ataque atualizado');
  });
  expect((await repository.load())?.favorites[0]).toMatchObject({id:favorite.id,name:'Ataque atualizado',expression:'1d6'});
});
