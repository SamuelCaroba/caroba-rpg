// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DieDefinition, PresetDie } from '@caroba/dice-core';
import { DieCard } from './DieCard';

(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(HTMLElement.prototype,'setPointerCapture',{configurable:true,value:()=>{}});
const definition:DieDefinition={id:'definition',sides:20,name:'d20',color:'#667788',visual:'facet',icon:'none'};
const first:PresetDie={id:'first',definitionId:'definition'},second:PresetDie={id:'second',definitionId:'definition'};
function pointer(node:Element,type:string,x:number,y:number){const event=new Event(type,{bubbles:true,cancelable:true});Object.assign(event,{pointerId:1,pointerType:'touch',clientX:x,clientY:y,button:0});act(()=>{node.dispatchEvent(event);});}
afterEach(()=>{vi.useRealTimers();document.body.innerHTML='';});

describe('gestos diretos nos dados',()=>{
  it('separa toque, pressão parada e arrasto, sem rolar ao mover',()=>{
    vi.useFakeTimers();const onRoll=vi.fn(),onOptions=vi.fn(),onMove=vi.fn(),onDropHint=vi.fn();
    const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
    act(()=>root.render(<><DieCard item={first} definition={definition} index={0} reorder={false} dropIndex={null} onRoll={onRoll} onOptions={onOptions} onMove={onMove} onDropHint={onDropHint}/><DieCard item={second} definition={definition} index={1} reorder={false} dropIndex={null} onRoll={onRoll} onOptions={onOptions} onMove={onMove} onDropHint={onDropHint}/></>));
    const cards=host.querySelectorAll('[data-die-index]');
    vi.spyOn(cards[0],'getBoundingClientRect').mockReturnValue({left:0,top:0,width:100,height:100} as DOMRect);
    vi.spyOn(cards[1],'getBoundingClientRect').mockReturnValue({left:100,top:0,width:100,height:100} as DOMRect);
    pointer(cards[0],'pointerdown',10,10);pointer(cards[0],'pointerup',10,10);
    expect(onRoll).toHaveBeenCalledOnce();expect(onOptions).not.toHaveBeenCalled();
    pointer(cards[0],'pointerdown',10,10);act(()=>vi.advanceTimersByTime(220));pointer(cards[0],'pointermove',10,60);pointer(cards[0],'pointerup',10,60);
    expect(cards[0].classList.contains('dragging')).toBe(false);
    expect(onRoll).toHaveBeenCalledOnce();expect(onOptions).not.toHaveBeenCalled();expect(onMove).not.toHaveBeenCalled();
    pointer(cards[0],'pointerdown',10,10);act(()=>vi.advanceTimersByTime(430));pointer(cards[0],'pointerup',11,11);
    expect(onOptions).toHaveBeenCalledOnce();expect(onMove).not.toHaveBeenCalled();
    pointer(cards[0],'pointerdown',10,10);act(()=>vi.advanceTimersByTime(430));pointer(cards[0],'pointermove',145,50);
    expect(cards[0].classList.contains('dragging')).toBe(true);
    pointer(cards[0],'pointerup',145,50);
    expect(onMove).toHaveBeenCalledWith('first',1);
    expect(onRoll).toHaveBeenCalledTimes(1);expect(onOptions).toHaveBeenCalledTimes(1);
    act(()=>root.unmount());
  });
});
