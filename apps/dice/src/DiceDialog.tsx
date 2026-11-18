import { useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';

const controls='button, input, select, textarea, a[href], [tabindex]';

export function DiceDialog({title, result=false, onClose, children}:{
  title:string; result?:boolean; onClose:()=>void; children:ReactNode;
}){
  const panel=useRef<HTMLElement>(null);
  const titleId=useId();

  useLayoutEffect(()=>{
    const previous=document.activeElement;
    return ()=>{
      if(previous instanceof HTMLElement && previous.isConnected)previous.focus({preventScroll:true});
    };
  },[]);

  useLayoutEffect(()=>{
    const node=panel.current!;
    (node.querySelector<HTMLElement>('[data-initial-focus]')??node).focus({preventScroll:true});
  },[title]);

  function keepTabInside(event:KeyboardEvent<HTMLElement>){
    if(event.key!=='Tab')return;
    const tabbable=[...event.currentTarget.querySelectorAll<HTMLElement>(controls)]
      .filter(element=>element.tabIndex>=0&&!element.matches(':disabled')&&!element.closest('[hidden]'));
    const index=tabbable.indexOf(document.activeElement as HTMLElement);
    if(index<0 || (event.shiftKey?index===0:index===tabbable.length-1)){
      event.preventDefault();
      (tabbable[event.shiftKey?tabbable.length-1:0]??event.currentTarget).focus();
    }
  }

  return <div className={result?'overlay result-overlay':'overlay'} onPointerDown={event=>{
    if(event.target===event.currentTarget)onClose();
  }}>
    <section ref={panel} className={result?'result-dialog':'dialog'} role="dialog" aria-modal="true"
      aria-label={result?title:undefined} aria-labelledby={result?undefined:titleId} tabIndex={-1} onKeyDown={keepTabInside}>
      {!result&&<div className="dialog-head"><h2 id={titleId}>{title}</h2><button aria-label="Fechar" onClick={onClose}>×</button></div>}
      {children}
    </section>
  </div>;
}
