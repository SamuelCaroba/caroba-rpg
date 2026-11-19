// @vitest-environment jsdom
import React, { act } from 'react';
import { webcrypto } from 'node:crypto';
import { indexedDB as fakeIndexedDB } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';

describe('arsenal com dados locais incompatíveis',()=>{
  afterEach(()=>{document.body.innerHTML='';vi.unstubAllGlobals();vi.resetModules();});
  it('ignora o conteúdo inválido sem apagar e mantém o Dice funcionando',async()=>{
    (globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
    vi.stubGlobal('indexedDB',fakeIndexedDB);vi.stubGlobal('crypto',webcrypto);
    await new Promise<void>((resolve,reject)=>{
      const open=fakeIndexedDB.open('caroba-dice',1);
      open.onupgradeneeded=()=>{open.result.createObjectStore('state');};
      open.onsuccess=()=>{
        const db=open.result,tx=db.transaction('state','readwrite');
        tx.objectStore('state').put({bogus:true},'main');
        tx.oncomplete=()=>{db.close();resolve();};
        tx.onerror=()=>reject(tx.error||Error('seed falhou'));
      };
      open.onerror=()=>reject(open.error||Error('seed falhou'));
    });
    const host=document.createElement('div');host.id='root';document.body.append(host);
    await act(async()=>{await import('./main');});
    await act(async()=>{await new Promise(resolve=>setTimeout(resolve,100));});
    expect(host.textContent).toContain('CAROBA DICE');
    expect(host.textContent).toContain('Dados');
    expect(host.querySelector('.dice-storage-notice')?.textContent).toContain('Armazenamento local indisponível');
    const arsenal=[...host.querySelectorAll('nav.bottom-nav button')].find(item=>(item.textContent||'').includes('Arsenal')) as HTMLElement;
    await act(async()=>{arsenal.click();});
    expect(host.textContent).toContain('Salve uma rolagem para acessá-la com um toque.');
    await new Promise<void>((resolve,reject)=>{
      const open=fakeIndexedDB.open('caroba-dice',2);
      open.onsuccess=()=>{
        const db=open.result,tx=db.transaction('state','readonly');
        const req=tx.objectStore('state').get('main');
        req.onsuccess=()=>{try{expect(req.result).toEqual({bogus:true});db.close();resolve();}catch(e){reject(e as Error);}};
        req.onerror=()=>reject(req.error||Error('leitura falhou'));
      };
      open.onerror=()=>reject(open.error||Error('leitura falhou'));
    });
  });
});
