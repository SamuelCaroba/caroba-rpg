import { useEffect, useRef } from 'react';

// A future native Back listener can dispatch this cancelable event and check defaultPrevented.
export const BACK_EVENT='caroba:back';
export function useBackAction(enabled:boolean,back:()=>void,capture=false){
  const current=useRef(back);current.current=back;
  useEffect(()=>{
    if(!enabled)return;
    const handle=(event:Event)=>{
      if(event.defaultPrevented||event instanceof KeyboardEvent&&event.key!=='Escape')return;
      event.preventDefault();event.stopImmediatePropagation();
      if(document.activeElement instanceof HTMLElement)document.activeElement.blur();
      current.current();
    };
    window.addEventListener('keydown',handle,capture);
    window.addEventListener(BACK_EVENT,handle,capture);
    return()=>{window.removeEventListener('keydown',handle,capture);window.removeEventListener(BACK_EVENT,handle,capture);};
  },[enabled,capture]);
}
