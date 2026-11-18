// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect,it,vi } from 'vitest';
import { BACK_EVENT,useBackAction } from './useBackAction';

it('Voltar fecha o painel prioritário, salva por blur e ignora módulos inativos',async()=>{
  (globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  const rootElement=document.createElement('div');document.body.append(rootElement);const root=createRoot(rootElement);
  const panel=vi.fn(),sheet=vi.fn(),saved=vi.fn();
  function Test({panelOpen,active}:{panelOpen:boolean;active:boolean}){useBackAction(active,sheet);useBackAction(panelOpen,panel,true);return <input onBlur={saved}/>;}
  await act(async()=>root.render(<Test panelOpen active/>));
  rootElement.querySelector('input')!.focus();
  const back=new Event(BACK_EVENT,{cancelable:true});await act(async()=>{window.dispatchEvent(back);});
  expect(panel).toHaveBeenCalledTimes(1);expect(sheet).not.toHaveBeenCalled();expect(saved).toHaveBeenCalledTimes(1);expect(back.defaultPrevented).toBe(true);
  await act(async()=>root.render(<Test panelOpen={false} active={false}/>));
  const inactive=new Event(BACK_EVENT,{cancelable:true});window.dispatchEvent(inactive);expect(inactive.defaultPrevented).toBe(false);
  await act(async()=>root.unmount());rootElement.remove();
});
