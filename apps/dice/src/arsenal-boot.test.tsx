// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { webcrypto } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArsenalBoundary } from './ArsenalBoundary';

const {roots}=vi.hoisted(()=>({roots:[] as ReturnType<typeof createRoot>[]}));
vi.mock('react-dom/client',async importOriginal=>{
  const client=await importOriginal<typeof import('react-dom/client')>();
  return {...client,createRoot(...args:Parameters<typeof createRoot>){
    const root=client.createRoot(...args);
    roots.push(root);
    return root;
  }};
});

describe('arsenal sem armazenamento local',()=>{
  afterEach(async()=>{
    await act(async()=>{for(const root of roots.splice(0))root.unmount();});
    document.body.innerHTML='';vi.unstubAllGlobals();vi.resetModules();
  });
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
    expect(host.querySelector('.dice-storage-notice')?.textContent).toContain('Armazenamento local indisponível');
    await clickNav(host,'Arsenal');
    expect(host.textContent).toContain('Salve uma rolagem para acessá-la com um toque.');
    expect(host.querySelector('.dice-storage-notice')).toBeTruthy();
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
  it('edita por toque, volta a rolar e fecha o resultado sem perder o foco',async()=>{
    const host=await boot();
    const menu=host.querySelector<HTMLButtonElement>('[aria-label="Abrir menu"]')!;
    await act(async()=>{menu.click();});
    await click(host,'Editar dados');
    const d20=host.querySelector<HTMLElement>('[aria-label^="d20, dado de 20 lados"]')!;
    d20.setPointerCapture=()=>{};
    const tap=async()=>act(async()=>{
      for(const type of ['pointerdown','pointerup']){
        const event=new Event(type,{bubbles:true});
        Object.assign(event,{pointerId:1,pointerType:'touch',clientX:10,clientY:10});
        d20.dispatchEvent(event);
      }
    });
    const key=async(value:string)=>act(async()=>{
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown',{key:value,bubbles:true,cancelable:true}));
    });
    await tap();
    expect(host.querySelector('[role="dialog"] h2')?.textContent).toBe('Editar dado');
    expect(host.querySelector('[role="dialog"] .dice-storage-notice')).toBeTruthy();
    const model=[...host.querySelectorAll<HTMLButtonElement>('.appearance-option')].find(button=>button.querySelector('span')?.textContent==='2D')!;
    await act(async()=>{model.click();});
    expect(model.getAttribute('aria-pressed')).toBe('true');
    await click(host,'Salvar dado');
    expect(document.activeElement).toBe(d20);
    expect(d20.querySelector('.die-2d')).toBeTruthy();
    await click(host,'Concluir');
    await tap();
    const panel=host.querySelector('.result-dialog');
    expect(panel).toBeTruthy();
    expect(panel?.querySelector('button')).toBeNull();
    expect(panel?.querySelector('.result-label')).toBeNull();
    expect(panel?.querySelector('.result-expression')?.textContent).toBe('1d20');
    expect(panel?.querySelector('.result-total')?.textContent).toMatch(/^\d+$/);
    expect(host.querySelector('.dice-storage-notice')).toBeNull();
    expect(document.activeElement).toBe(panel);
    await key('Tab');
    expect(document.activeElement).toBe(panel);
    await act(async()=>{panel!.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',shiftKey:true,bubbles:true,cancelable:true}));});
    expect(document.activeElement).toBe(panel);
    await key('Escape');
    expect(host.querySelector('.result-dialog')).toBeNull();
    expect(document.activeElement).toBe(d20);
    expect(host.querySelector('.dice-storage-notice')).toBeTruthy();
    await tap();
    await act(async()=>{host.querySelector('.result-overlay')!.dispatchEvent(new Event('pointerdown',{bubbles:true}));});
    expect(document.activeElement).toBe(d20);
    await tap();
    const back=new Event('caroba:back',{cancelable:true});
    await act(async()=>{window.dispatchEvent(back);});
    expect(back.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(d20);
    await clickNav(host,'Histórico');
    expect(host.querySelectorAll('.history-row')).toHaveLength(3);
  });
  it('oferece o editor depois de criar um dado',async()=>{
    const host=await boot();
    await act(async()=>{host.querySelector<HTMLButtonElement>('[aria-label="Abrir menu"]')!.click();});
    await click(host,'Adicionar dado');
    const sides=host.querySelector('input[type="number"]') as HTMLInputElement;
    await act(async()=>{
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(sides,'33');
      sides.dispatchEvent(new Event('input',{bubbles:true}));
    });
    await click(host,'Adicionar dado');
    expect(document.activeElement?.textContent).toBe('Personalizar');
    await click(host,'Personalizar');
    expect(host.querySelector('.option-subtitle')?.textContent).toBe('d33');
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
