// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { webcrypto } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArsenalBoundary } from './ArsenalBoundary';

describe('arsenal sem armazenamento local',()=>{
  afterEach(()=>{document.body.innerHTML='';vi.unstubAllGlobals();vi.resetModules();});
  async function boot(){
    (globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
    vi.stubGlobal('indexedDB',undefined);vi.stubGlobal('crypto',webcrypto);
    const host=document.createElement('div');host.id='root';document.body.append(host);
    await act(async()=>{await import('./main');});
    await act(async()=>{await new Promise(resolve=>setTimeout(resolve,100));});
    return host;
  }
  const click=async(host:HTMLElement,label:string)=>{const button=[...host.querySelectorAll('button')].find(item=>(item.textContent||'').trim()===label) as HTMLElement|undefined;expect(button).toBeTruthy();await act(async()=>{button!.click();});};
  const clickNav=async(host:HTMLElement,label:string)=>{const button=[...host.querySelectorAll('nav.bottom-nav button')].find(item=>(item.textContent||'').includes(label)) as HTMLElement|undefined;expect(button).toBeTruthy();await act(async()=>{button!.click();});};
  it('abre Dados e Arsenal sem tela cinza, com aviso discreto',async()=>{
    const host=await boot();
    expect(host.textContent).toContain('CAROBA DICE');
    expect(host.textContent).toContain('Dados');
    expect(host.querySelector('.error-toast')?.textContent).toContain('Armazenamento local indisponível');
    await clickNav(host,'Arsenal');
    expect(host.textContent).toContain('Salve uma rolagem para acessá-la com um toque.');
    expect(host.querySelector('.storage-warning')).toBeTruthy();
  });
  it('mantém a rolagem comum local e sem seletor de destino nas três abas',async()=>{
    const host=await boot();
    expect(host.textContent).not.toContain('Destino da rolagem');
    const die=host.querySelector('[role="button"][aria-label^="d20, dado de 20 lados"]') as HTMLDivElement;
    expect(die).toBeTruthy();
    await act(async()=>{die.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));});
    expect(host.querySelector('[role="dialog"]')?.textContent).toContain('1d20');
    const backdrop=host.querySelector('.result-overlay') as HTMLDivElement;
    await act(async()=>{backdrop.dispatchEvent(new Event('pointerdown',{bubbles:true}));});
    await clickNav(host,'Histórico');
    expect(host.textContent).toContain('1d20');
    expect(host.textContent).not.toContain('Destino da rolagem');
    await clickNav(host,'Arsenal');
    expect(host.textContent).not.toContain('Destino da rolagem');
  });
  it('cria item do Arsenal em memória sem sala nem servidor',async()=>{
    const host=await boot();
    await clickNav(host,'Arsenal');
    await click(host,'+ Salvar rolagem');
    expect(host.textContent).toContain('Novo item do arsenal');
    const name=host.querySelector('input[placeholder="Ex.: Ataque"]') as HTMLInputElement;
    await act(async()=>{const descriptor=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(name),'value')!;descriptor.set!.call(name,'Soco');name.dispatchEvent(new Event('input',{bubbles:true}));});
    await click(host,'Salvar');
    await act(async()=>{await new Promise(resolve=>setTimeout(resolve,50));});
    expect(host.textContent).toContain('Soco');
  });
});

describe('limite do Arsenal',()=>{
  afterEach(()=>{document.body.innerHTML='';vi.unstubAllGlobals();});
  it('mostra fallback contido em vez de tela cinza',async()=>{
    (globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
    function Boom():never{throw Error('boom');}
    const onReset=vi.fn();
    const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
    await act(async()=>{root.render(<ArsenalBoundary onReset={onReset}><Boom/></ArsenalBoundary>);});
    expect(host.textContent).toContain('Arsenal indisponível');
    expect(host.textContent).toContain('Dados');
    const back=[...host.querySelectorAll('button')].find(item=>(item.textContent||'').includes('Voltar ao Arsenal'))!;
    await act(async()=>{back.click();});
    expect(onReset).toHaveBeenCalled();
    await act(async()=>{root.unmount();});
  });
});
